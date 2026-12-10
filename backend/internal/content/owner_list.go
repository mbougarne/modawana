package content

import (
	"context"
	"slices"
	"strings"
)

type OwnerEntry struct {
	DraftRevisionID     string `json:"draft_revision_id"`
	PublishedRevisionID string `json:"published_revision_id"`
	Key                 string `json:"key"`
	Kind                string `json:"kind"`
	SourceLocale        string `json:"source_locale"`
	Locale              string `json:"locale"`
	Title               string `json:"title"`
	Slug                string `json:"slug"`
	Status              string `json:"status"`
	Version             int64  `json:"version"`
	// PageTemplate and BodyFormat let the Pages list show how a page is built.
	PageTemplate string `json:"page_template,omitempty"`
	BodyFormat   string `json:"body_format"`
	UpdatedAt    string `json:"updated_at"`
	// Translations lists every language version of the item with its state.
	Translations []OwnerTranslation `json:"translations"`
}

type OwnerTranslation struct {
	Locale string `json:"locale"`
	Status string `json:"status"`
}

type RecentDraft struct {
	Key       string `json:"key"`
	Kind      string `json:"kind"`
	Locale    string `json:"locale"`
	Title     string `json:"title"`
	UpdatedAt string `json:"updated_at"`
}

func (s *Service) RecentDrafts(ctx context.Context) ([]RecentDraft, error) {
	rows, err := s.DB.QueryContext(ctx, `
		SELECT i.key, i.kind, v.locale, r.title, r.created_at
		FROM content_versions v
		JOIN content_items i ON i.id = v.item_id
		JOIN revisions r ON r.id = v.draft_revision_id
		ORDER BY r.created_at DESC, v.id DESC
		LIMIT 8`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []RecentDraft{}
	for rows.Next() {
		var draft RecentDraft
		if err := rows.Scan(&draft.Key, &draft.Kind, &draft.Locale, &draft.Title, &draft.UpdatedAt); err != nil {
			return nil, err
		}
		items = append(items, draft)
	}
	return items, rows.Err()
}

func (s *Service) OwnerList(ctx context.Context, locale, kind, status, search, cursor string) ([]OwnerEntry, string, error) {
	out := []OwnerEntry{}
	if !localeOK(locale) || (kind != "" && !validKind(kind)) || (status != "" && status != "draft" && status != "published" && status != "changed") || !strOK(search, 200, true) || (cursor != "" && !keyPattern.MatchString(cursor)) {
		return nil, "", ErrInvalid
	}
	rows, e := s.DB.QueryContext(ctx, `SELECT i.key,i.kind,i.source_locale,v.locale,r.title,v.slug,CASE WHEN v.published_revision_id IS NULL THEN 'draft' WHEN v.published_revision_id=v.draft_revision_id THEN 'published' ELSE 'changed' END AS state,v.version,v.draft_revision_id,coalesce(v.published_revision_id,''),r.page_template,CASE WHEN r.markdown_path LIKE '%.blocks.md' THEN 'blocks' ELSE 'markdown' END,r.created_at,(SELECT group_concat(t.locale||':'||CASE WHEN t.published_revision_id IS NULL THEN 'draft' WHEN t.published_revision_id=t.draft_revision_id THEN 'published' ELSE 'changed' END,',') FROM content_versions t WHERE t.item_id=i.id) FROM content_items i JOIN content_versions v ON v.item_id=i.id JOIN revisions r ON r.id=v.draft_revision_id WHERE v.locale=? AND i.key>? AND (?='' OR i.kind=?) AND (?='' OR state=?) AND (instr(lower(r.title),lower(?))>0 OR instr(lower(i.key),lower(?))>0) ORDER BY i.key LIMIT 51`, locale, cursor, kind, kind, status, status, strings.TrimSpace(search), strings.TrimSpace(search))
	if e != nil {
		return nil, "", e
	}
	defer rows.Close()
	for rows.Next() {
		var item OwnerEntry
		var translations string
		if e = rows.Scan(&item.Key, &item.Kind, &item.SourceLocale, &item.Locale, &item.Title, &item.Slug, &item.Status, &item.Version, &item.DraftRevisionID, &item.PublishedRevisionID, &item.PageTemplate, &item.BodyFormat, &item.UpdatedAt, &translations); e != nil {
			return nil, "", e
		}
		item.Translations = []OwnerTranslation{}
		for _, pair := range strings.Split(translations, ",") {
			if locale, status, ok := strings.Cut(pair, ":"); ok {
				item.Translations = append(item.Translations, OwnerTranslation{locale, status})
			}
		}
		slices.SortFunc(item.Translations, func(a, b OwnerTranslation) int { return strings.Compare(a.Locale, b.Locale) })
		out = append(out, item)
	}
	next := ""
	if len(out) > 50 {
		out = out[:50]
		next = out[49].Key
	}
	return out, next, rows.Err()
}
