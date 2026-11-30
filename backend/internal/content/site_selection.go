package content

import (
	"context"
	"database/sql"
	"errors"
	"net/url"

	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

type SiteSelection struct {
	Key      string `json:"key"`
	Locale   string `json:"locale"`
	Revision string `json:"revision_id"`
	Version  int64  `json:"expected_version"`
}

type SiteRevision struct {
	SiteSelection
	Kind      string `json:"kind"`
	Title     string `json:"title"`
	Slug      string `json:"slug"`
	Source    string `json:"source_locale"`
	Published bool   `json:"published"`
}

func (s *Service) SiteRevisionIn(ctx context.Context, tx *sql.Tx, selected SiteSelection) (SiteRevision, error) {
	out := SiteRevision{SiteSelection: selected}
	if !keyPattern.MatchString(selected.Key) || !localeOK(selected.Locale) || !media.ID.MatchString(selected.Revision) || selected.Version < 1 {
		return out, ErrInvalid
	}
	v, err := loadVersion(ctx, tx, selected.Key, selected.Locale)
	if err != nil {
		return out, err
	}
	if v.Number != selected.Version || v.Draft != selected.Revision {
		return out, db.ErrVersionConflict
	}
	if v.Kind != "article" && v.Kind != "page" {
		return out, ErrInvalid
	}
	out.Kind, out.Source, out.Published = v.Kind, v.Source, v.Draft == v.Published
	err = tx.QueryRowContext(ctx, "SELECT title,slug FROM revisions WHERE id=? AND version_id=?", selected.Revision, v.ID).Scan(&out.Title, &out.Slug)
	if out.Slug == "" {
		out.Slug = v.Slug
	}
	return out, err
}

func (s *Service) PublishSiteRevisionIn(ctx context.Context, tx *sql.Tx, owner string, selected SiteRevision) error {
	if err := access.CheckMutation(ctx, tx, selected.Revision); err != nil {
		return err
	}
	v, err := s.SiteRevisionIn(ctx, tx, selected.SiteSelection)
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, ErrInvalid) {
		return db.ErrVersionConflict
	}
	if err != nil {
		return err
	}
	if v.Kind != selected.Kind || v.Slug != selected.Slug {
		return db.ErrVersionConflict
	}
	if v.Published {
		return nil
	}
	_, err = s.changePublicationIn(ctx, tx, owner, selected.Key, selected.Locale, "publish",
		Action{ExpectedVersion: &selected.Version, RevisionID: selected.Revision})
	return err
}

func (v SiteRevision) Path(site siteconfig.Site) string {
	if v.Kind == "article" {
		return "/" + v.Locale + "/articles/" + url.PathEscape(v.Slug)
	}
	if site.FrontPages[v.Locale] == v.Key {
		return "/" + v.Locale
	}
	return StandalonePagePath(v.Locale, v.Slug)
}

type siteSelections struct {
	site  siteconfig.Site
	items []SiteRevision
}
type siteSelectionsKey struct{}

func WithSiteSelections(ctx context.Context, site siteconfig.Site, items []SiteRevision) context.Context {
	return context.WithValue(ctx, siteSelectionsKey{}, siteSelections{site, items})
}

func (s *Service) PreviewSiteRevision(ctx context.Context, selected SiteRevision, site siteconfig.Site) (PageRoute, error) {
	tx, err := s.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return PageRoute{}, err
	}
	defer tx.Rollback()
	v, err := loadVersion(ctx, tx, selected.Key, selected.Locale)
	if err != nil {
		return PageRoute{}, err
	}
	if v.Kind != selected.Kind || (v.Kind != "article" && v.Kind != "page") {
		return PageRoute{}, sql.ErrNoRows
	}
	r, err := s.revision(ctx, tx, selected.Revision, v.ID)
	if err != nil {
		return PageRoute{}, err
	}
	out := PublicContent{Key: selected.Key, Kind: v.Kind, Locale: selected.Locale, Slug: selected.Slug,
		Title: r.Title, Summary: r.Summary, RevisionID: r.ID}
	s.projectRevision(&out, r)
	return PageRoute{Kind: v.Kind, Locale: selected.Locale, URL: selected.Path(site), Title: r.Title, Summary: r.Summary, Content: &out}, nil
}
