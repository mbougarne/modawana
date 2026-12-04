package theme

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"strings"
	"sync"
)

// The pre-redesign stylesheets are still served for variants pinned to those
// bytes. They use the same host templates as the current built-ins.
//
//go:embed styles/previous/folio.css
var previousFolioCSS string

//go:embed styles/previous/studio.css
var previousStudioCSS string

type baseRevision struct {
	appearance Appearance
	digest     string
	cssPath    string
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
	add := func(appearance Appearance, path string) {
		source := appearance.ForView("article").CSS + templates.String()
		if appearance.studioHome {
			source += "\x00" + studioHomeTemplate + "\x00" + string(featuredPosts)
		}
		hash := sha256.Sum256([]byte(source))
		result[appearance.ID] = append(result[appearance.ID], baseRevision{
			appearance: appearance, digest: hex.EncodeToString(hash[:]), cssPath: path,
		})
	}
	for _, id := range []string{Classic, Folio, Studio} {
		current, _ := Lookup(id)
		add(current, "styles/"+id+".css")
	}
	add(Appearance{ID: Folio, CSS: previousFolioCSS}, "styles/previous/folio.css")
	add(Appearance{ID: Studio, CSS: previousStudioCSS}, "styles/previous/studio.css")
	return result, nil
})
