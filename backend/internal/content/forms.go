package content

import (
	"context"
	"database/sql"
	"errors"
	"slices"

	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/storage"
)

func (s *Service) CheckPublishedForm(ctx context.Context, tx *sql.Tx, in forms.Submission) error {
	visible, err := siteconfig.LocaleVisibleIn(ctx, tx, in.Locale)
	if err != nil {
		return err
	}
	if !visible || !keyPattern.MatchString(in.Page) || !blockID.MatchString(in.Block) {
		return sql.ErrNoRows
	}
	var revision string
	var file storage.File
	err = tx.QueryRowContext(ctx, `SELECT r.id,r.markdown_path,r.sha256,r.byte_size FROM content_items i JOIN content_versions v
		ON v.item_id=i.id JOIN revisions r ON r.id=v.published_revision_id
		WHERE i.key=? AND i.kind='page' AND v.locale=?`, in.Page, in.Locale).Scan(&revision, &file.Key, &file.SHA256, &file.Size)
	if err != nil {
		return err
	}
	if revision != in.Revision {
		return db.ErrVersionConflict
	}
	if !file.HasPageBlocks() {
		return sql.ErrNoRows
	}
	raw, err := s.Files.Read(file)
	if err != nil {
		return err
	}
	_, refs, err := parsePageBlocks(raw, nil)
	if err != nil {
		return storage.ErrIntegrity
	}
	if refs.forms[in.Block] != in.Reference && !s.checkPluginForm(ctx, refs, in) {
		return sql.ErrNoRows
	}
	return nil
}

// AnalyticsFormPath is used only for the accepted submission's public route.
func (s *Service) AnalyticsFormPath(ctx context.Context, tx *sql.Tx, in forms.Submission) (string, error) {
	var unlisted bool
	if err := tx.QueryRowContext(ctx, `SELECT coalesce(json_extract(seo,'$.no_index'),0) FROM revisions WHERE id=?`, in.Revision).Scan(&unlisted); err != nil {
		return "", err
	}
	if unlisted {
		return "", sql.ErrNoRows
	}
	return s.PublicRevisionPath(ctx, tx, in.Page, in.Locale, in.Revision)
}

func validateFormPublication(ctx context.Context, tx *sql.Tx, refs blockReferences) error {
	for _, form := range allBlockForms(refs) {
		if _, err := forms.Visible(ctx, tx, form); err != nil {
			if errors.Is(err, sql.ErrNoRows) || errors.Is(err, forms.ErrInvalid) || errors.Is(err, forms.ErrWithdrawn) {
				return typeIssue("page_blocks", "form_stale")
			}
			return err
		}
	}
	return nil
}

func allBlockForms(refs blockReferences) []forms.Reference {
	all := make([]forms.Reference, 0, len(refs.forms)+len(refs.pluginForms))
	for _, form := range refs.forms {
		all = append(all, form)
	}
	for _, form := range refs.pluginForms {
		all = append(all, form)
	}
	return all
}

type FormPlacement struct {
	Key      string  `json:"key"`
	Locale   string  `json:"locale"`
	Title    string  `json:"title"`
	Versions []int64 `json:"versions"`
}

type FormPlacements struct {
	Items []FormPlacement `json:"items"`
	Next  string          `json:"next,omitempty"`
}

// PublishedFormPlacements scans a bounded number of current published page
// revisions, including hidden languages that can be made public again.
func (s *Service) PublishedFormPlacements(ctx context.Context, key, cursor string) (FormPlacements, error) {
	out := FormPlacements{Items: []FormPlacement{}}
	if cursor != "" && !media.ID.MatchString(cursor) {
		return out, ErrInvalid
	}
	const scanLimit = 50
	rows, err := s.DB.QueryContext(ctx, `SELECT v.id,i.key,v.locale,r.title,r.markdown_path,r.sha256,r.byte_size
		FROM content_versions v JOIN content_items i ON i.id=v.item_id
		JOIN revisions r ON r.id=v.published_revision_id AND r.version_id=v.id
		WHERE i.kind='page' AND v.id>? AND r.markdown_path LIKE '%.blocks.md'
		ORDER BY v.id LIMIT ?`, cursor, scanLimit+1)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for scanned := 0; rows.Next(); scanned++ {
		if scanned == scanLimit {
			out.Next = cursor
			break
		}
		var item FormPlacement
		var file storage.File
		if err := rows.Scan(&cursor, &item.Key, &item.Locale, &item.Title, &file.Key, &file.SHA256, &file.Size); err != nil {
			return out, err
		}
		raw, err := s.Files.Read(file)
		if err != nil {
			return out, err
		}
		_, refs, err := parsePageBlocks(raw, nil)
		if err != nil {
			return out, storage.ErrIntegrity
		}
		for _, form := range allBlockForms(refs) {
			if form.Key == key {
				item.Versions = append(item.Versions, form.Version)
			}
		}
		if len(item.Versions) > 0 {
			slices.Sort(item.Versions)
			item.Versions = slices.Compact(item.Versions)
			out.Items = append(out.Items, item)
		}
	}
	return out, rows.Err()
}
