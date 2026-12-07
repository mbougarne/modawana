package plugin

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"

	"github.com/mbougarne/modawana/backend/internal/extension"
)

// Approved declarations outlive approval records because immutable page
// revisions can still refer to them when the plugin is reinstalled.
func recordBlockSchemas(ctx context.Context, tx *sql.Tx, prior Install, m Manifest) error {
	var previous Manifest
	if prior.ID != "" {
		if err := json.Unmarshal(prior.Manifest, &previous); err != nil {
			return err
		}
	}
	for _, c := range m.Contributions {
		if c.Schema == nil {
			continue
		}
		for _, old := range previous.Contributions {
			if old.Key == c.Key && old.Kind == extension.BuilderBlock && old.Version == 1 {
				if err := keepBlockSchema(ctx, tx, m.Slug, old); err != nil {
					return err
				}
			}
		}
		if err := keepBlockSchema(ctx, tx, m.Slug, c); err != nil {
			return err
		}
	}
	return nil
}

func keepBlockSchema(ctx context.Context, tx *sql.Tx, slug string, c extension.Contribution) error {
	raw, err := json.Marshal(c)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO plugin_block_schemas(slug,block_key,block_version,declaration)
		VALUES(?,?,?,?) ON CONFLICT DO NOTHING`, slug, c.Key, c.Version, string(raw))
	if err != nil {
		return err
	}
	var saved string
	err = tx.QueryRowContext(ctx, `SELECT declaration FROM plugin_block_schemas
		WHERE slug=? AND block_key=? AND block_version=?`, slug, c.Key, c.Version).Scan(&saved)
	if err != nil {
		return err
	}
	if saved != string(raw) {
		return fmt.Errorf("%w: change the version of block %s to change its schema", ErrManifest, c.Key)
	}
	return nil
}

func retainedBlockSchemas(ctx context.Context, tx *sql.Tx, m Manifest) ([]extension.Contribution, error) {
	rows, err := tx.QueryContext(ctx, `SELECT declaration FROM plugin_block_schemas
		WHERE slug=? ORDER BY block_key,block_version`, m.Slug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	current := map[string]int{}
	for _, c := range m.Contributions {
		if c.Kind == extension.BuilderBlock {
			current[c.Key] = c.Version
		}
	}
	var retained []extension.Contribution
	for rows.Next() {
		var raw []byte
		var c extension.Contribution
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(raw, &c); err != nil {
			return nil, err
		}
		if current[c.Key] != c.Version {
			retained = append(retained, c)
		}
	}
	return retained, rows.Err()
}
