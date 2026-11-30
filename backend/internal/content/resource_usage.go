package content

import (
	"context"
	"database/sql"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/locale"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/resource"
)

type ResourceUse struct {
	Source    string `json:"source"`
	Key       string `json:"key,omitempty"`
	Locale    string `json:"locale,omitempty"`
	Revision  string `json:"revision_id"`
	Title     string `json:"title,omitempty"`
	Placement string `json:"placement"`
	Draft     bool   `json:"draft"`
	Live      bool   `json:"live"`
}

type ResourceUsage struct {
	Destinations map[string]resource.Destination `json:"destinations"`
	Items        []ResourceUse                   `json:"items"`
	Next         string                          `json:"next,omitempty"`
}

// ResourceUsageReport is for owner-only inspection. It includes private
// revision titles and must never be used for public routing or discovery.
func (s *Service) ResourceUsageReport(ctx context.Context, ref resource.Reference, cursor string) (ResourceUsage, error) {
	out := ResourceUsage{Items: []ResourceUse{}, Destinations: map[string]resource.Destination{}}
	revision, placement, found := strings.Cut(cursor, "|")
	if !ref.Valid() || (cursor != "" && (!found || !media.ID.MatchString(revision) || len(placement) > 256 || placement == "")) {
		return out, ErrInvalid
	}
	tx, err := s.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	for _, code := range locale.Codes() {
		dest, err := s.ResourceDestinationIn(ctx, tx, ref, code)
		if err != nil {
			return out, err
		}
		out.Destinations[code] = dest
	}
	const limit = 30
	rows, err := tx.QueryContext(ctx, `
		WITH uses(source,item,locale,revision,title,placement,draft,live) AS (
			SELECT 'page',i.key,v.locale,r.id,r.title,x.block_id,v.draft_revision_id=r.id,coalesce(v.published_revision_id=r.id,0)
			FROM revision_resource_links x JOIN revisions r ON r.id=x.revision_id
			JOIN content_versions v ON v.id=r.version_id JOIN content_items i ON i.id=v.item_id
			WHERE x.target_kind=? AND x.target_key=?
			UNION ALL
			SELECT 'menu','','',r.id,'',replace(j.path,'"',''),revisions.id IS NULL,coalesce(d.applied_revision_id=r.id,0)
			FROM config_revisions r JOIN config_documents d ON d.id=r.document_id AND d.kind='site'
			LEFT JOIN (SELECT DISTINCT revision_id AS id FROM config_audit) revisions ON revisions.id=r.id
			CROSS JOIN (SELECT 'header_menu' AS slot UNION ALL SELECT 'footer_menu') menus
			JOIN json_tree(r.snapshot_json,'$.'||menus.slot) j
			WHERE (j.key='resource' AND j.type='object'
				AND json_extract(r.snapshot_json,j.fullkey||'.kind')=?
				AND json_extract(r.snapshot_json,j.fullkey||'.key')=?)
				OR (j.key='page_key' AND j.type='text' AND ?='page' AND j.atom=?)
		)
		SELECT * FROM uses WHERE (revision,placement) > (?,?) ORDER BY revision,placement LIMIT ?`,
		ref.Kind, ref.Key, ref.Kind, ref.Key, ref.Kind, ref.Key, revision, placement, limit+1)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Items) == limit {
			item := out.Items[limit-1]
			out.Next = item.Revision + "|" + item.Placement
			break
		}
		var item ResourceUse
		if err := rows.Scan(&item.Source, &item.Key, &item.Locale, &item.Revision, &item.Title, &item.Placement, &item.Draft, &item.Live); err != nil {
			return out, err
		}
		out.Items = append(out.Items, item)
	}
	return out, rows.Err()
}
