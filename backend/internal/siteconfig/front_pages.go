package siteconfig

import (
	"context"
	"database/sql"
	"errors"
	"slices"

	"github.com/mbougarne/modawana/backend/internal/config"
)

// FrontPage resolves an applied selection only while its exact language has a
// published standalone page. Routing and canonical generation share it.
func FrontPage(ctx context.Context, q interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}, locale string) (key, slug string, err error) {
	if proposal, ok := visibleSite(ctx); ok {
		selection := proposal.Site.FrontPages[locale]
		if selection == "" {
			return "", "", nil
		}
		err = q.QueryRowContext(ctx, `SELECT i.key,v.slug FROM content_items i
			JOIN content_versions v ON v.item_id=i.id AND v.locale=?
			WHERE i.key=? AND i.kind='page' AND v.published_revision_id IS NOT NULL`, locale, selection).Scan(&key, &slug)
		if errors.Is(err, sql.ErrNoRows) {
			return "", "", nil
		}
		return key, slug, err
	}
	err = q.QueryRowContext(ctx, `SELECT i.key,v.slug FROM content_items i
		JOIN content_versions v ON v.item_id=i.id
		JOIN revisions rev ON rev.id=v.published_revision_id AND rev.version_id=v.id
		WHERE i.kind='page' AND v.locale=? AND i.key=(
			SELECT json_extract(r.snapshot_json,?) FROM config_documents d
			JOIN config_revisions r ON r.id=d.applied_revision_id WHERE d.kind='site'
		)`, locale, "$.front_pages."+locale).Scan(&key, &slug)
	if errors.Is(err, sql.ErrNoRows) {
		err = nil
	}
	return key, slug, err
}

func validateFrontPageReferences(ctx context.Context, q query, site Site, previous *Site) error {
	var issues []FieldIssue
	visible := site.visibleLocales()
	for _, locale := range config.SupportedLocales() {
		key := site.FrontPages[locale]
		// Existing choices can become unavailable after unpublishing or hiding a language.
		// Keep them in settings so unrelated edits and later republication still work.
		if key == "" || previous != nil && key == previous.FrontPages[locale] {
			continue
		}
		if previous != nil && !slices.Contains(visible, locale) {
			issues = append(issues, FieldIssue{"front_pages." + locale, "front_page_unavailable"})
			continue
		}
		var one int
		err := q.QueryRowContext(ctx, `SELECT 1 FROM content_items i JOIN content_versions v ON v.item_id=i.id
			WHERE i.kind='page' AND i.key=? AND v.locale=? AND (? OR v.published_revision_id IS NOT NULL)`,
			key, locale, previous == nil).Scan(&one)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			issues = append(issues, FieldIssue{"front_pages." + locale, "front_page_unavailable"})
		case err != nil:
			return err
		}
	}
	if len(issues) != 0 {
		return &ValidationError{Fields: issues}
	}
	return nil
}
