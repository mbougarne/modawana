package content

import (
	"context"
	"database/sql"

	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

// SectionContentIn uses the locale's published content and the same collection
// eligibility predicate as discovery. Draft articles are visible only in an
// owner-authorized site candidate.
func (s *Service) SectionContentIn(ctx context.Context, tx *sql.Tx, locale string) (siteconfig.Sections, error) {
	var out siteconfig.Sections
	err := tx.QueryRowContext(ctx, `SELECT
		EXISTS(SELECT 1 FROM content_versions v JOIN content_items i ON i.id=v.item_id
			WHERE v.locale=? AND v.published_revision_id IS NOT NULL AND i.kind='article'),
		EXISTS(SELECT 1 `+publicCollectionsWithContent+`),
		EXISTS(SELECT 1 `+publicCollectionsWithContent+`)`, locale, locale, "learning", locale, "docs").Scan(&out.Writing, &out.Learning, &out.Docs)
	if err != nil {
		return out, err
	}
	if proposal, ok := ctx.Value(siteSelectionsKey{}).(siteSelections); ok {
		for _, item := range proposal.items {
			if item.Locale == locale && item.Kind == "article" {
				out.Writing = true
				break
			}
		}
	}
	return out, nil
}

func (s *Service) HasPublicSitePublication(ctx context.Context, visible []string) (bool, error) {
	var out bool
	for _, locale := range visible {
		err := s.DB.QueryRowContext(ctx, `SELECT EXISTS(
			SELECT 1 FROM content_versions v JOIN content_items i ON i.id=v.item_id
			WHERE v.locale=? AND v.published_revision_id IS NOT NULL AND i.kind IN ('article','page','doc'))`, locale).Scan(&out)
		if err != nil || out {
			return out, err
		}
	}
	return false, nil
}
