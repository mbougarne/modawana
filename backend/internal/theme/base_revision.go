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

type baseRevision struct {
	appearance Appearance
	digest     string
	styles     []SourceFile
}

// Each theme's current base comes first. Use the original digest algorithm
// for every revision, including retained ones, so pins verify the actual CSS
// and templates used to render the page.
var builtinRevisions = sync.OnceValues(func() (map[string][]baseRevision, error) {
	entries, err := files.ReadDir("templates")
	if err != nil {
		return nil, err
	}
	var templates strings.Builder
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		content, err := files.ReadFile("templates/" + entry.Name())
		if err != nil {
			return nil, err
		}
		templates.WriteString("\x00" + entry.Name() + "\x00")
		templates.Write(content)
	}
	featuredPosts, err := files.ReadFile(studioHomeTemplate)
	if err != nil {
		return nil, err
	}
	result := map[string][]baseRevision{}
	add := func(appearance Appearance, styles ...SourceFile) {
		source := appearance.ForView("article").CSS + templates.String()
		if appearance.featuredHome {
			source += "\x00" + studioHomeTemplate + "\x00" + string(featuredPosts)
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
	return result, nil
})
