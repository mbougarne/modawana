package theme

import (
	"bytes"
	"html/template"
	"slices"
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
		for _, base := range bases[id] {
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
				wantCover := base.appearance.featuredHome && page.Home != nil
				if !strings.Contains(out.String(), "First post") || strings.Contains(out.String(), cover) != wantCover {
					t.Fatalf("incorrect post template for %s revision %s (home=%v)", id, base.digest, page.Home != nil)
				}
			}
		}
	}
}

// Pins made before the store template changed keep verifying and keep
// rendering product descriptions as the plain paragraph they were pinned with.
func TestRetainedRevisionsKeepTheirTemplates(t *testing.T) {
	bases, err := builtinRevisions()
	if err != nil {
		t.Fatal(err)
	}
	for id, digests := range map[string][]string{
		Classic: {"5946b1a6c154b48dbb4f0ca62895d3ac6506e522cb15b0d87455c778921c8fb1"},
		Folio: {"88bda6d2d87e609ddc9a7d92ce966dacd2e69c5e2d0cf1c2099cb9b8df65bc2f",
			"e7ae563a8679ad8c5f36c2e219f3c3a855cb6050ae8750d7ba0389f9baeb5ad7",
			"50a5eb19273fbd0648053b4622b3aac5cdaaf4193d04ae75875243038f66b5cc"},
		Studio: {"7432bd29d78939e2d1aee8e908aacde5b1c2bd0dcd9ee8d98174d7e2568536f9",
			"40bf2166713b93580b4e64bfc998afb5d13bd1d05a36181b43aa449838d1a13c",
			"dd3ac821542e1fa263a6edfa85af8a6582304ae55b8d2d82a80f79f47db32c0e"},
	} {
		for _, digest := range digests {
			retained, err := pinnedRevision(bases[id], digest)
			if err != nil || !retained.appearance.previousTemplates {
				t.Fatal("pinned revision no longer verifies", id, digest, err)
			}
		}
		current := bases[id][0]
		if current.appearance.previousTemplates || slices.Contains(digests, current.digest) {
			t.Fatal("current revision must use the current templates", id)
		}
		product := Page{Store: &StoreView{Product: &StoreProduct{Title: "Print", Description: "Signed print",
			DescriptionHTML: template.HTML("<p><strong>Signed</strong> print</p>")}}}
		var now, before bytes.Buffer
		if err := current.appearance.Render(&now, product); err != nil {
			t.Fatal(err)
		}
		retained, _ := pinnedRevision(bases[id], digests[0])
		if err := retained.appearance.Render(&before, product); err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(now.String(), "<strong>Signed</strong> print") ||
			strings.Contains(before.String(), "<strong>") || !strings.Contains(before.String(), "Signed print") {
			t.Fatal("store templates are not selected by revision", id)
		}
	}
}
