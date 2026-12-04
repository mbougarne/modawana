package theme

import (
	"bytes"
	"strings"
	"testing"
)

func TestOnlyCurrentStudioHomeRendersFeaturedCover(t *testing.T) {
	bases, err := builtinRevisions()
	if err != nil {
		t.Fatal(err)
	}
	const cover = "/media/test-cover"
	posts := []Year{{Posts: []Post{{Title: "First post", URL: "/en/articles/test", CoverURL: cover}}}}
	for _, base := range bases[Studio] {
		appearance := base.appearance
		appearance.variant = VariantDefinition{BaseID: Studio, BaseDigest: base.digest}
		appearance.ID = "variant-00000000000000000000000000000000"
		home := Page{Home: &Home{WritingTitle: "Writing", Posts: posts}}
		archive := Page{Discovery: &Discovery{Posts: posts}}
		for _, page := range []Page{home, archive} {
			var out bytes.Buffer
			if err := appearance.Render(&out, page); err != nil {
				t.Fatal(err)
			}
			wantCover := base.cssPath == "styles/studio.css" && page.Home != nil
			if !strings.Contains(out.String(), "First post") || strings.Contains(out.String(), cover) != wantCover {
				t.Fatalf("incorrect post template for %s (home=%v)", base.cssPath, page.Home != nil)
			}
		}
	}
}
