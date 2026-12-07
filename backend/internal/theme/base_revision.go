package theme

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"strings"
	"sync"
)

// Retain the stylesheets used by existing built-in theme pins.
//
//go:embed styles/previous/folio.css
var previousFolioCSS string

//go:embed styles/previous/studio.css
var previousStudioCSS string

// The stylesheets before page block styles, retained for pins made with them.
//
//go:embed styles/previous/folio-2026-12.css
var folioBeforeBlocksCSS string

//go:embed styles/previous/studio-2026-12.css
var studioBeforeBlocksCSS string

//go:embed styles/previous/harbor-2026-12.css
var harborBeforeBlocksCSS string

//go:embed styles/previous/mercer-2026-12.css
var mercerBeforeBlocksCSS string

type baseRevision struct {
	appearance Appearance
	digest     string
	styles     []SourceFile
}

// templateSource concatenates the top-level templates for the digest. With
// previous set, the retained store template stands in for the current one.
func templateSource(previous bool) (string, error) {
	entries, err := files.ReadDir("templates")
	if err != nil {
		return "", err
	}
	var templates strings.Builder
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		path := "templates/" + entry.Name()
		if previous && path == "templates/store.tmpl" {
			path = previousStoreTemplate
		}
		content, err := files.ReadFile(path)
		if err != nil {
			return "", err
		}
		templates.WriteString("\x00" + entry.Name() + "\x00")
		templates.Write(content)
	}
	return templates.String(), nil
}

// Each theme's current base comes first. Use the original digest algorithm
// for every revision, including retained ones, so pins verify the actual CSS
// and templates used to render the page. Revisions pinned before the store
// template changed keep verifying, and rendering, with the retained template.
var builtinRevisions = sync.OnceValues(func() (map[string][]baseRevision, error) {
	featuredPosts, err := files.ReadFile(studioHomeTemplate)
	if err != nil {
		return nil, err
	}
	result := map[string][]baseRevision{}
	for _, previous := range []bool{false, true} {
		templates, err := templateSource(previous)
		if err != nil {
			return nil, err
		}
		addRevisions(result, templates, string(featuredPosts), previous)
	}
	return result, nil
})

func addRevisions(result map[string][]baseRevision, templates, featuredPosts string, previous bool) {
	add := func(appearance Appearance, styles ...SourceFile) {
		appearance.previousTemplates = previous
		source := appearance.ForView("article").CSS + templates
		if appearance.featuredHome {
			source += "\x00" + studioHomeTemplate + "\x00" + featuredPosts
		}
		hash := sha256.Sum256([]byte(source))
		result[appearance.ID] = append(result[appearance.ID], baseRevision{
			appearance: appearance, digest: hex.EncodeToString(hash[:]), styles: styles,
		})
	}
	classic, _ := Lookup(Classic)
	folio, _ := Lookup(Folio)
	studio, _ := Lookup(Studio)
	folioBase := SourceFile{Path: "styles/folio.css", Content: folioCSS}
	studioBase := SourceFile{Path: "styles/studio.css", Content: studioCSS}
	add(classic, SourceFile{Path: "styles/classic.css", Content: classicCSS})
	add(folio, folioBase, SourceFile{Path: "styles/folio-editorial.css", Content: folioEditorialCSS})
	add(studio, studioBase, SourceFile{Path: "styles/studio-portfolio.css", Content: studioPortfolioCSS})
	add(Appearance{ID: Folio, CSS: folioCSS}, folioBase)
	add(Appearance{ID: Studio, CSS: studioCSS, featuredHome: true}, studioBase)
	add(Appearance{ID: Folio, CSS: previousFolioCSS}, SourceFile{Path: "styles/previous/folio.css", Content: previousFolioCSS})
	add(Appearance{ID: Studio, CSS: previousStudioCSS}, SourceFile{Path: "styles/previous/studio.css", Content: previousStudioCSS})
	// Pins made before page block styles keep verifying with those stylesheets.
	folioBefore := SourceFile{Path: "styles/previous/folio-2026-12.css", Content: folioBeforeBlocksCSS}
	studioBefore := SourceFile{Path: "styles/previous/studio-2026-12.css", Content: studioBeforeBlocksCSS}
	add(Appearance{ID: Folio, CSS: folioBeforeBlocksCSS + "\n" + folioEditorialCSS, featuredHome: true, compactHome: true},
		folioBefore, SourceFile{Path: "styles/folio-editorial.css", Content: folioEditorialCSS})
	add(Appearance{ID: Studio, CSS: studioBeforeBlocksCSS + "\n" + studioPortfolioCSS, featuredHome: true, compactHome: true},
		studioBefore, SourceFile{Path: "styles/studio-portfolio.css", Content: studioPortfolioCSS})
	add(Appearance{ID: Folio, CSS: folioBeforeBlocksCSS}, folioBefore)
	add(Appearance{ID: Studio, CSS: studioBeforeBlocksCSS, featuredHome: true}, studioBefore)
	// Harbor and Mercer were added after the store template changed, so they
	// have no revision on the retained templates.
	if !previous {
		harbor, _ := Lookup(Harbor)
		mercer, _ := Lookup(Mercer)
		add(harbor, SourceFile{Path: "styles/harbor.css", Content: harborCSS})
		add(mercer, SourceFile{Path: "styles/mercer.css", Content: mercerCSS})
		add(Appearance{ID: Harbor, CSS: harborBeforeBlocksCSS, featuredHome: true, compactHome: true},
			SourceFile{Path: "styles/previous/harbor-2026-12.css", Content: harborBeforeBlocksCSS})
		add(Appearance{ID: Mercer, CSS: mercerBeforeBlocksCSS, featuredHome: true, compactHome: true},
			SourceFile{Path: "styles/previous/mercer-2026-12.css", Content: mercerBeforeBlocksCSS})
	}
}
