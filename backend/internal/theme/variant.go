package theme

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"sync"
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

var builtinBaseDigests = sync.OnceValues(func() (map[string]string, error) {
	entries, err := files.ReadDir("templates")
	if err != nil {
		return nil, err
	}
	var templates strings.Builder
	for _, entry := range entries {
		content, err := files.ReadFile("templates/" + entry.Name())
		if err != nil {
			return nil, err
		}
		templates.WriteString("\x00" + entry.Name() + "\x00")
		templates.Write(content)
	}
	result := map[string]string{}
	for _, id := range []string{Classic, Folio, Studio} {
		appearance, _ := Lookup(id)
		hash := sha256.Sum256([]byte(appearance.ForView("article").CSS + templates.String()))
		result[id] = hex.EncodeToString(hash[:])
	}
	return result, nil
})

func (s *Service) variantBase(ctx context.Context, q Query, id string) (Appearance, string, error) {
	if appearance, ok := Lookup(id); ok {
		digests, err := builtinBaseDigests()
		return appearance, digests[id], err
	}
	pack, err := s.ApprovedPack(ctx, q, id)
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, ErrPack) || errors.Is(err, ErrPackFiles) || errors.Is(err, ErrPackChanged) {
		return Appearance{}, "", ErrVariantBase
	}
	return pack.Appearance, pack.Checksum, err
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
	digests := map[string]string{}
	for i, variant := range result {
		digest, read := digests[variant.BaseID]
		if !read {
			_, digest, err = s.variantBase(ctx, q, variant.BaseID)
			if err != nil && !errors.Is(err, ErrVariantBase) {
				return nil, err
			}
			digests[variant.BaseID] = digest
		}
		result[i].Available = digest == variant.BaseDigest && variant.VariantDefinition.valid()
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
	_, digest, err := s.variantBase(ctx, tx, definition.BaseID)
	if err != nil {
		return Variant{}, err
	}
	if digest != definition.BaseDigest {
		return Variant{}, ErrVariantBase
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
	base, digest, err := s.variantBase(ctx, q, variant.BaseID)
	if errors.Is(err, ErrVariantBase) || (err == nil && (digest != variant.BaseDigest || !variant.VariantDefinition.valid())) {
		return "", fallback, false, nil
	}
	if err != nil {
		return "", Appearance{}, false, err
	}
	base.ID, base.variant = id, variant.VariantDefinition
	return id + ":" + variant.BaseDigest, base, true, nil
}
