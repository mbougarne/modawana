package theme

import (
	"bytes"
	"strings"
	"testing"
)

func TestHarborIsAPinnedBuiltinTheme(t *testing.T) {
	harbor, ok := Lookup(Harbor)
	if !ok || !strings.HasPrefix(harbor.CSS, "[data-public-theme='harbor']") || !harbor.UsesFeaturedHome() {
		t.Fatal("harbor is not a scoped built-in theme with a featured home")
	}
	gallery, err := (*Service)(nil).Gallery(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	ids := make([]string, 0, len(gallery))
	for _, entry := range gallery {
		ids = append(ids, entry.ID)
	}
	if strings.Join(ids, ",") != "classic,folio,studio,harbor,mercer" {
		t.Fatal("unexpected built-in gallery order", ids)
	}
	bases, err := builtinRevisions()
	if err != nil {
		t.Fatal(err)
	}
	if len(bases[Harbor]) != 1 || bases[Harbor][0].appearance.previousTemplates ||
		len(bases[Harbor][0].styles) != 1 || bases[Harbor][0].styles[0].Path != "styles/harbor.css" {
		t.Fatal("harbor must have exactly one current revision pinned to its stylesheet")
	}
	posts := []Year{{Posts: []Post{{Title: "First post", URL: "/en/articles/test", CoverURL: "/media/cover"}}}}
	var out bytes.Buffer
	if err := harbor.Render(&out, Page{Home: &Home{WritingTitle: "Writing", Posts: posts}}); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.String(), "studio-feature-cover") || !strings.Contains(out.String(), "First post") {
		t.Fatal("harbor home does not render the featured cover")
	}
}
