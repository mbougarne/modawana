package content

import (
	"context"
	"database/sql"
	"errors"

	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/resource"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

func (s *Service) ResourceDestination(ctx context.Context, ref resource.Reference, locale string) (resource.Destination, error) {
	tx, err := s.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return resource.Destination{}, err
	}
	defer tx.Rollback()
	return s.ResourceDestinationIn(ctx, tx, ref, locale)
}

func (s *Service) ResourceDestinationIn(ctx context.Context, tx *sql.Tx, ref resource.Reference, locale string) (resource.Destination, error) {
	if !ref.Valid() || !localeOK(locale) {
		return resource.Destination{}, ErrInvalid
	}
	chosen, err := s.resourceLocale(ctx, tx, ref, locale)
	if err != nil || chosen.URL != "" || ref.Fallback == "" || ref.Fallback == locale {
		return chosen, err
	}
	fallback, err := s.resourceLocale(ctx, tx, ref, ref.Fallback)
	if fallback.URL != "" {
		fallback.Reason = chosen.Reason
		return fallback, err
	}
	return chosen, err
}

func (s *Service) resourceLocale(ctx context.Context, tx *sql.Tx, ref resource.Reference, locale string) (resource.Destination, error) {
	visible, err := siteconfig.LocaleVisibleIn(ctx, tx, locale)
	if err != nil {
		return resource.Destination{}, err
	}
	if !visible {
		return resource.Destination{Reason: "language_hidden"}, nil
	}
	if proposal, ok := ctx.Value(siteSelectionsKey{}).(siteSelections); ok {
		for _, item := range proposal.items {
			if item.Key == ref.Key && item.Kind == ref.Kind && item.Locale == locale {
				return resource.Destination{Locale: locale, URL: item.Path(proposal.site), Title: item.Title}, nil
			}
		}
	}
	v, err := loadVersion(ctx, tx, ref.Key, locale)
	if errors.Is(err, sql.ErrNoRows) {
		return resource.Destination{Reason: "translation_unpublished"}, nil
	}
	if err != nil {
		return resource.Destination{}, err
	}
	if v.Kind != ref.Kind || v.Published == "" {
		return resource.Destination{Reason: "translation_unpublished"}, nil
	}
	decision, err := s.Access.ResolveIn(ctx, tx, access.Request{
		Principal: access.Principal{Audience: access.Anonymous}, Surface: access.Content, ResourceID: v.ID, Locale: locale,
	})
	if err != nil {
		return resource.Destination{}, err
	}
	if !decision.AllowsBody() || decision.RevisionID != v.Published {
		return resource.Destination{Reason: "destination_unavailable"}, nil
	}
	path, err := canonical(ctx, tx, ref.Key, locale, v.Kind, v.Slug)
	if err != nil {
		return resource.Destination{}, err
	}
	if path == "" {
		return resource.Destination{Reason: "destination_unavailable"}, nil
	}
	out := resource.Destination{Locale: locale, URL: path}
	err = tx.QueryRowContext(ctx, "SELECT title FROM revisions WHERE id=? AND version_id=?", v.Published, v.ID).Scan(&out.Title)
	return out, err
}
