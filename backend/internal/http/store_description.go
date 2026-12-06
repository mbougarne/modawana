package httpserver

import (
	"html/template"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/render"
	"golang.org/x/net/html"
)

// storeDescription renders a product description with the shared Markdown
// renderer and returns plain text for summaries, meta tags and search. A
// description the renderer rejects, such as one with raw HTML, stays plain text.
func storeDescription(markdown, locale string) (template.HTML, string) {
	out, err := render.Fragment(markdown, render.Options{Locale: locale})
	if err != nil {
		return "", strings.Join(strings.Fields(markdown), " ")
	}
	return out.HTML, fragmentText(string(out.HTML))
}

// storeSummary is the plain first paragraph of a description.
func storeSummary(markdown, locale string) string {
	first, _, _ := strings.Cut(strings.TrimSpace(markdown), "\n\n")
	_, text := storeDescription(first, locale)
	return text
}

func fragmentText(fragment string) string {
	tokens := html.NewTokenizer(strings.NewReader(fragment))
	var b strings.Builder
	for {
		switch tokens.Next() {
		case html.ErrorToken:
			return strings.Join(strings.Fields(b.String()), " ")
		case html.TextToken:
			b.Write(tokens.Text())
			b.WriteByte(' ')
		}
	}
}
