package theme

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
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
	Path  string `json:"path"`
	Key   string `json:"key"`
}

type Source struct {
	APIVersion   int           `json:"api_version,omitempty"`
	Digest       string        `json:"digest"`
	BaseDigest   string        `json:"base_digest"`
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
	if IsVariant(id) && s != nil {
		return s.inspectVariant(ctx, q, id, view)
	}
	return s.inspectBase(ctx, q, id, view, "")
}

func (s *Service) inspectBase(ctx context.Context, q Query, id, view, pin string) (Source, error) {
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
	var builtinStyles []SourceFile
	appearance, builtin := Lookup(id)
	if builtin {
		bases, err := builtinRevisions()
		if err != nil {
			return Source{}, err
		}
		base := bases[id][0]
		if pin != "" {
			base, err = pinnedRevision(bases[id], pin)
			if err != nil {
				return Source{}, ErrSourceNotFound
			}
		}
		appearance, out.BaseDigest, builtinStyles = base.appearance, base.digest, base.styles
	} else {
		pack, err := s.ApprovedPack(ctx, q, id)
		if errors.Is(err, sql.ErrNoRows) || errors.Is(err, ErrPack) || errors.Is(err, ErrPackFiles) || errors.Is(err, ErrPackChanged) {
			return Source{}, ErrSourceNotFound
		}
		if err != nil {
			return Source{}, err
		}
		appearance = pack.Appearance
		out.APIVersion, out.Digest = pack.APIVersion, pack.Checksum
		out.BaseDigest = pack.Checksum
		out.Files = append(out.Files, SourceFile{Path: "theme.json", Content: string(pack.Raw)})
		if pack.APIVersion == 2 {
			var m manifest
			if err := bundle.Decode(pack.Raw, &m); err != nil {
				return Source{}, err
			}
			if width := m.Tokens["content_width"]; width != "" {
				out.ContentWidth = &SourceToken{Value: width, Rule: tokenStyles["content_width"][width], Path: "theme.json", Key: "content_width"}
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
	if view == "home" && appearance.featuredHome {
		paths = append(paths, "templates/discovery.tmpl", studioHomeTemplate)
	}
	out.LayoutOrigin = appearance.layoutOrigin(view)
	appearance = appearance.ForView(view)
	out.Slots, out.BannerURL = layoutSlots(appearance.Layout), appearance.BannerURL
	if appearance.CSS != "" {
		if builtin {
			out.Files = append(out.Files, builtinStyles...)
		} else {
			out.Files = append(out.Files, SourceFile{Path: "scoped.css", Content: appearance.CSS})
		}
	}
	for _, path := range paths {
		read := path
		if appearance.previousTemplates && path == "templates/store.tmpl" {
			read = previousStoreTemplate
		}
		content, err := files.ReadFile(read)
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

func (s *Service) inspectVariant(ctx context.Context, q Query, id, view string) (Source, error) {
	_, appearance, found, err := s.variantArtifact(ctx, q, id)
	if err != nil {
		return Source{}, err
	}
	if !found {
		return Source{}, ErrSourceNotFound
	}
	base := appearance.variant
	source, err := s.inspectBase(ctx, q, base.BaseID, view, base.BaseDigest)
	if err != nil {
		return Source{}, err
	}
	if source.BaseDigest != base.BaseDigest {
		return Source{}, ErrSourceNotFound
	}
	definition, err := json.MarshalIndent(base, "", "  ")
	if err != nil {
		return Source{}, err
	}
	sum := sha256.Sum256(definition)
	source.Digest = hex.EncodeToString(sum[:])
	resolved := appearance.ForView(view)
	variantFiles := []SourceFile{{Path: "variant.json", Content: string(definition)}}
	if resolved.CSS != "" {
		variantFiles = append(variantFiles, SourceFile{Path: "variant.css", Content: resolved.CSS})
	}
	source.Files = append(variantFiles, source.Files...)
	if view == "article" && base.ArticleWidth != "" {
		source.ContentWidth = &SourceToken{Value: base.ArticleWidth, Rule: tokenStyles["content_width"][base.ArticleWidth], Path: "variant.json", Key: "article_width"}
	}
	return source, nil
}
