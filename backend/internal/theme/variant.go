package theme

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"unicode"

	"github.com/mbougarne/modawana/backend/internal/db"
)

var ErrVariant = errors.New("invalid theme variant")
var ErrVariantBase = errors.New("theme variant base unavailable or incompatible")

var variantID = regexp.MustCompile(`^variant-[a-f0-9]{32}$`)

type VariantDefinition struct {
	Format       int    `json:"format"`
	Name         string `json:"name"`
	BaseID       string `json:"base_id"`
	BaseDigest   string `json:"base_digest"`
	ArticleWidth string `json:"article_width,omitempty"`
	StoreCards   string `json:"store_cards,omitempty"`
}

type Variant struct {
	ID string `json:"id"`
	VariantDefinition
	Available bool `json:"available"`
}

func IsVariant(id string) bool { return variantID.MatchString(id) }

func (v VariantDefinition) valid() bool {
	_, builtin := Lookup(v.BaseID)
	return v.Format == 1 && v.Name != "" && len(v.Name) <= 120 && strings.TrimSpace(v.Name) == v.Name &&
		!strings.ContainsFunc(v.Name, unicode.IsControl) && (builtin || IsPack(v.BaseID)) &&
		packChecksum.MatchString(v.BaseDigest) && (v.ArticleWidth == "" || tokenStyles["content_width"][v.ArticleWidth] != "") &&
		(v.StoreCards == "" || v.StoreCards == "list") && (v.ArticleWidth != "" || v.StoreCards != "")
}

func (s *Service) variantBases(ctx context.Context, q Query, id string) ([]baseRevision, error) {
	if _, ok := Lookup(id); ok {
		bases, err := builtinRevisions()
		return bases[id], err
	}
	pack, err := s.ApprovedPack(ctx, q, id)
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, ErrPack) || errors.Is(err, ErrPackFiles) || errors.Is(err, ErrPackChanged) {
		return nil, ErrVariantBase
	}
	if err != nil {
		return nil, err
	}
	return []baseRevision{{appearance: pack.Appearance, digest: pack.Checksum}}, nil
}

func pinnedRevision(bases []baseRevision, digest string) (baseRevision, error) {
	for _, base := range bases {
		if base.digest == digest {
			return base, nil
		}
	}
	return baseRevision{}, ErrVariantBase
}

func (s *Service) pinnedBase(ctx context.Context, q Query, definition VariantDefinition) (baseRevision, error) {
	bases, err := s.variantBases(ctx, q, definition.BaseID)
	if err != nil {
		return baseRevision{}, err
	}
	return pinnedRevision(bases, definition.BaseDigest)
}

func decodeVariant(id, raw string) (Variant, error) {
	v := Variant{ID: id}
	err := json.Unmarshal([]byte(raw), &v.VariantDefinition)
	return v, err
}

func (s *Service) variant(ctx context.Context, q Query, id string) (Variant, error) {
	if !IsVariant(id) {
		return Variant{}, sql.ErrNoRows
	}
	var raw string
	if err := q.QueryRowContext(ctx, "SELECT definition FROM theme_variants WHERE id=?", id).Scan(&raw); err != nil {
		return Variant{}, err
	}
	return decodeVariant(id, raw)
}

func (s *Service) Variants(ctx context.Context, q Query) ([]Variant, error) {
	rows, err := q.QueryContext(ctx, "SELECT id,definition FROM theme_variants ORDER BY rowid DESC")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []Variant{}
	for rows.Next() {
		var id, raw string
		if err := rows.Scan(&id, &raw); err != nil {
			return nil, err
		}
		v, err := decodeVariant(id, raw)
		if err != nil {
			return nil, err
		}
		result = append(result, v)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Release the rows before verifying bases through the same SQLite handle.
	rows.Close()
	bases := map[string][]baseRevision{}
	for i, variant := range result {
		revisions, read := bases[variant.BaseID]
		if !read {
			revisions, err = s.variantBases(ctx, q, variant.BaseID)
			if err != nil && !errors.Is(err, ErrVariantBase) {
				return nil, err
			}
			bases[variant.BaseID] = revisions
		}
		_, err := pinnedRevision(revisions, variant.BaseDigest)
		result[i].Available = err == nil && variant.VariantDefinition.valid()
	}
	return result, nil
}

func (s *Service) CreateVariant(ctx context.Context, definition VariantDefinition) (Variant, error) {
	if !definition.valid() {
		return Variant{}, ErrVariant
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return Variant{}, err
	}
	defer tx.Rollback()
	if _, err := s.pinnedBase(ctx, tx, definition); err != nil {
		return Variant{}, err
	}
	id, err := db.NewID()
	if err != nil {
		return Variant{}, err
	}
	id = "variant-" + id
	encoded, err := json.Marshal(definition)
	if err != nil {
		return Variant{}, err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO theme_variants(id,definition) VALUES(?,?)", id, string(encoded)); err != nil {
		return Variant{}, err
	}
	if err := tx.Commit(); err != nil {
		return Variant{}, err
	}
	return Variant{ID: id, VariantDefinition: definition, Available: true}, nil
}

func (s *Service) ExportVariant(ctx context.Context, id string) (VariantDefinition, error) {
	variant, err := s.variant(ctx, s.DB, id)
	return variant.VariantDefinition, err
}

func (s *Service) variantArtifact(ctx context.Context, q Query, id string) (string, Appearance, bool, error) {
	fallback, _ := Lookup(Classic)
	variant, err := s.variant(ctx, q, id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", fallback, false, nil
	}
	if err != nil {
		return "", Appearance{}, false, err
	}
	base, err := s.pinnedBase(ctx, q, variant.VariantDefinition)
	if errors.Is(err, ErrVariantBase) || (err == nil && !variant.VariantDefinition.valid()) {
		return "", fallback, false, nil
	}
	if err != nil {
		return "", Appearance{}, false, err
	}
	appearance := base.appearance
	appearance.ID, appearance.variant = id, variant.VariantDefinition
	return id + ":" + variant.BaseDigest, appearance, true, nil
}
