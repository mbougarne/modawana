package theme

import (
	"bytes"
	"strings"
	"testing"
)

func TestFeaturedCoversUseTheExactPinnedHomeTemplate(t *testing.T) {
	bases, err := builtinRevisions()
	if err != nil {
		t.Fatal(err)
	}
	const cover = "/media/test-cover"
	posts := []Year{{Posts: []Post{{Title: "First post", URL: "/en/articles/test", CoverURL: cover}}}}
	for id, oldDigest := range map[string]string{
		Folio:  "e7ae563a8679ad8c5f36c2e219f3c3a855cb6050ae8750d7ba0389f9baeb5ad7",
		Studio: "40bf2166713b93580b4e64bfc998afb5d13bd1d05a36181b43aa449838d1a13c",
	} {
		previous, err := pinnedRevision(bases[id], oldDigest)
		if err != nil || len(previous.styles) != 1 || previous.styles[0].Path != "styles/"+id+".css" {
			t.Fatal("original stylesheet pin unavailable", id, err)
		}
		for index, base := range bases[id] {
			appearance := base.appearance
			appearance.variant = VariantDefinition{BaseID: id, BaseDigest: base.digest}
			appearance.ID = "variant-00000000000000000000000000000000"
			home := Page{Home: &Home{WritingTitle: "Writing", Posts: posts}}
			archive := Page{Discovery: &Discovery{Posts: posts}}
			for _, page := range []Page{home, archive} {
				var out bytes.Buffer
				if err := appearance.Render(&out, page); err != nil {
					t.Fatal(err)
				}
				wantCover := (index == 0 || (id == Studio && base.digest == oldDigest)) && page.Home != nil
				if !strings.Contains(out.String(), "First post") || strings.Contains(out.String(), cover) != wantCover {
					t.Fatalf("incorrect post template for %s revision %s (home=%v)", id, base.digest, page.Home != nil)
				}
			}
		}
	}
}
