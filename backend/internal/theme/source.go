package theme

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"maps"
	"slices"

	"github.com/mbougarne/modawana/backend/internal/bundle"
)

var ErrSourceNotFound = errors.New("theme source unavailable")

type SourceFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

type SourceAsset struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

type SourceToken struct {
	Value string `json:"value"`
	Rule  string `json:"rule"`
}

type Source struct {
	APIVersion   int           `json:"api_version,omitempty"`
	Digest       string        `json:"digest"`
	LayoutOrigin string        `json:"layout_origin"`
	Slots        []string      `json:"slots"`
	BannerURL    string        `json:"banner_url,omitempty"`
	ContentWidth *SourceToken  `json:"content_width,omitempty"`
	Assets       []SourceAsset `json:"assets,omitempty"`
	Files        []SourceFile  `json:"files"`
}

// InspectSource reads the template sources embedded in this binary and the
// exact approved pack bytes. The route kind selects only public templates.
func (s *Service) InspectSource(ctx context.Context, q Query, id, view string) (Source, error) {
	paths := []string{"templates/page.tmpl"}
	switch view {
	case "home":
		// A saved locale front page can replace the default profile home.
		paths = append(paths, "templates/profile.tmpl", "templates/article.tmpl")
	case "article", "page":
		paths = append(paths, "templates/article.tmpl")
	case "store", "product":
		paths = append(paths, "templates/store.tmpl")
	default:
		return Source{}, ErrSourceNotFound
	}
	var out Source
	appearance, builtin := Lookup(id)
	if !builtin {
		pack, err := s.ApprovedPack(ctx, q, id)
		if errors.Is(err, sql.ErrNoRows) || errors.Is(err, ErrPack) || errors.Is(err, ErrPackFiles) || errors.Is(err, ErrPackChanged) {
			return Source{}, ErrSourceNotFound
		}
		if err != nil {
			return Source{}, err
		}
		appearance = pack.Appearance
		out.APIVersion, out.Digest = pack.APIVersion, pack.Checksum
		out.Files = append(out.Files, SourceFile{Path: "theme.json", Content: string(pack.Raw)})
		if pack.APIVersion == 2 {
			var m manifest
			if err := bundle.Decode(pack.Raw, &m); err != nil {
				return Source{}, err
			}
			if width := m.Tokens["content_width"]; width != "" {
				out.ContentWidth = &SourceToken{Value: width, Rule: tokenStyles["content_width"][width]}
			}
		}
		assetNames := slices.Sorted(maps.Keys(pack.assets))
		if len(pack.BannerPNG) != 0 {
			assetNames = append(assetNames, "banner.png")
		}
		for _, name := range assetNames {
			out.Assets = append(out.Assets, SourceAsset{Name: name, URL: packAssetURL(id, pack.Checksum, name)})
		}
	}
	out.LayoutOrigin = appearance.layoutOrigin(view)
	appearance = appearance.ForView(view)
	out.Slots, out.BannerURL = layoutSlots(appearance.Layout), appearance.BannerURL
	if appearance.CSS != "" {
		path := "scoped.css"
		if builtin {
			path = "styles/" + id + ".css"
		}
		out.Files = append(out.Files, SourceFile{Path: path, Content: appearance.CSS})
	}
	for _, path := range paths {
		content, err := files.ReadFile(path)
		if err != nil {
			return Source{}, err
		}
		out.Files = append(out.Files, SourceFile{Path: path, Content: string(content)})
	}
	if builtin {
		digest := sha256.New()
		for _, source := range out.Files {
			_, _ = digest.Write([]byte(source.Path + "\x00" + source.Content + "\x00"))
		}
		out.Digest = hex.EncodeToString(digest.Sum(nil))
	}
	return out, nil
}
