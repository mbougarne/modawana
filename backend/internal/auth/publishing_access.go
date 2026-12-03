package auth

import (
	"context"
	"database/sql"

	locales "github.com/mbougarne/modawana/backend/internal/locale"
)

type PublishingCollection struct {
	Key    string `json:"key"`
	Title  string `json:"title"`
	Locale string `json:"locale,omitempty"`
}

type PublishingAccess struct {
	Scopes        []string               `json:"scopes"`
	Collections   []string               `json:"collections"`
	Destinations  []PublishingCollection `json:"collection_destinations"`
	AllowArticles bool                   `json:"allow_articles"`
}

type PublishingCredentialAccess struct {
	PublishingAccess
	Credential string `json:"credential"`
	Expires    string `json:"expires_at"`
}

// readPublishingAccess resolves active, explicitly granted collections only.
// The title comes from the requested language, English, or the first saved translation.
func readPublishingAccess(ctx context.Context, tx *sql.Tx, tokenID, locale string, articles bool) (PublishingAccess, error) {
	if !locales.Valid(locale) {
		locale = "en"
	}
	out := PublishingAccess{
		Scopes: []string{}, Collections: []string{}, Destinations: []PublishingCollection{}, AllowArticles: articles,
	}
	scopes, err := tx.QueryContext(ctx, "SELECT scope FROM api_token_scopes WHERE token_id=? ORDER BY scope", tokenID)
	if err != nil {
		return out, err
	}
	for scopes.Next() {
		var scope string
		if err := scopes.Scan(&scope); err != nil {
			scopes.Close()
			return out, err
		}
		out.Scopes = append(out.Scopes, scope)
	}
	err = scopes.Err()
	scopes.Close()
	if err != nil {
		return out, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT c.key,coalesce(l.title,c.key),coalesce(l.locale,'')
		FROM api_token_collections a JOIN collections c ON c.id=a.collection_id
		LEFT JOIN collection_locales l ON l.collection_id=c.id AND l.locale=(
			SELECT locale FROM collection_locales WHERE collection_id=c.id
			ORDER BY (locale=?) DESC,(locale='en') DESC,locale LIMIT 1
		)
		WHERE a.token_id=? AND c.removed=0 ORDER BY c.key`, locale, tokenID)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var item PublishingCollection
		if err := rows.Scan(&item.Key, &item.Title, &item.Locale); err != nil {
			return out, err
		}
		out.Destinations = append(out.Destinations, item)
		out.Collections = append(out.Collections, item.Key)
	}
	return out, rows.Err()
}

// CurrentPublishingAccess rechecks authority before returning destination metadata.
func (s *Service) CurrentPublishingAccess(ctx context.Context, token PublisherToken, locale string) (PublishingCredentialAccess, error) {
	var out PublishingCredentialAccess
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	if err := s.oauthCheck(ctx, tx, token); err != nil {
		return out, err
	}
	var articles bool
	err = tx.QueryRowContext(ctx, `SELECT allow_articles FROM api_tokens
		WHERE id=? AND owner_id=? AND revoked_at IS NULL AND expires_at>?`, token.ID, token.Owner, s.now()).Scan(&articles)
	if err == sql.ErrNoRows {
		return out, ErrForbidden
	}
	if err != nil {
		return out, err
	}
	access, err := readPublishingAccess(ctx, tx, token.ID, locale, articles)
	if err != nil {
		return out, err
	}
	out = PublishingCredentialAccess{PublishingAccess: access, Expires: token.Expires, Credential: "publisher_token"}
	if token.OAuthHash != "" {
		out.Credential = "oauth_grant"
	}
	return out, nil
}

func (s *Service) listPublishingTokens(ctx context.Context, owner, locale string) ([]PublisherToken, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	now := s.now()
	rows, err := tx.QueryContext(ctx, `SELECT t.id,t.label,t.expires_at,t.last_used_at,t.allow_articles,
		(SELECT count(*) FROM oauth_grants g JOIN oauth_clients c ON c.id=g.client_id
		 WHERE g.token_id=t.id AND g.revoked=0 AND g.auth_version=o.auth_version AND g.expires_at>? AND c.expires_at>?)
		FROM api_tokens t JOIN owner o ON o.id=t.owner_id
		WHERE t.owner_id=? AND t.revoked_at IS NULL AND t.expires_at>? ORDER BY t.created_at DESC LIMIT 50`, now, now, owner, now)
	if err != nil {
		return nil, err
	}
	out := []PublisherToken{}
	for rows.Next() {
		var item PublisherToken
		if err = rows.Scan(&item.ID, &item.Label, &item.Expires, &item.LastUsed, &item.AllowArticles, &item.Connections); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].PublishingAccess, err = readPublishingAccess(ctx, tx, out[i].ID, locale, out[i].AllowArticles)
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

type OAuthConnection struct {
	PublishingAccess
	ID           string `json:"id"`
	TokenID      string `json:"token_id"`
	Label        string `json:"label"`
	TokenExpires string `json:"token_expires_at"`
	Expires      string `json:"expires_at"`
	RedirectURI  string `json:"redirect_uri"`
}

func (s *Service) listOAuthConnections(ctx context.Context, owner, locale string) ([]OAuthConnection, error) {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	now := s.now()
	rows, err := tx.QueryContext(ctx, `SELECT g.id,t.id,t.label,t.expires_at,min(g.expires_at,t.expires_at,c.expires_at),
		c.redirect_uri,t.allow_articles FROM oauth_grants g JOIN api_tokens t ON t.id=g.token_id
		JOIN owner o ON o.id=t.owner_id JOIN oauth_clients c ON c.id=g.client_id
		WHERE t.owner_id=? AND g.revoked=0 AND g.expires_at>? AND g.auth_version=o.auth_version
		AND t.revoked_at IS NULL AND t.expires_at>? AND c.expires_at>? ORDER BY g.id LIMIT 50`, owner, now, now, now)
	if err != nil {
		return nil, err
	}
	out := []OAuthConnection{}
	for rows.Next() {
		var item OAuthConnection
		if err = rows.Scan(&item.ID, &item.TokenID, &item.Label, &item.TokenExpires, &item.Expires, &item.RedirectURI, &item.AllowArticles); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].PublishingAccess, err = readPublishingAccess(ctx, tx, out[i].TokenID, locale, out[i].AllowArticles)
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}
