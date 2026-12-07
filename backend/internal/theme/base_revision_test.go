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
		// The pin is served from the stylesheet it recorded: the current file, or
		// the copy kept when the theme gained page block styles.
		if err != nil || len(previous.styles) != 1 ||
			!slices.Contains([]string{"styles/" + id + ".css", "styles/previous/" + id + "-2026-12.css"}, previous.styles[0].Path) {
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

// Pins made before the themes styled page blocks keep verifying, rendering with
// the stylesheet each one recorded.
func TestPinsBeforeBlockStylesKeepVerifying(t *testing.T) {
	bases, err := builtinRevisions()
	if err != nil {
		t.Fatal(err)
	}
	for id, digests := range map[string][]string{
		Folio: {"ea1f71dd4fa879df7e51bd1023639ed574d77de4bc4fce14b7698512f3c9ee97",
			"b406f9f8b2712a3f5ef9f3deac16e96c47b00ea12afa00002e2c32d93d560c55",
			"ae959eac7e698b594cbc2867461306b341bb42e060f8895f8054201a635f975b",
			"88bda6d2d87e609ddc9a7d92ce966dacd2e69c5e2d0cf1c2099cb9b8df65bc2f",
			"e7ae563a8679ad8c5f36c2e219f3c3a855cb6050ae8750d7ba0389f9baeb5ad7",
			"50a5eb19273fbd0648053b4622b3aac5cdaaf4193d04ae75875243038f66b5cc"},
		Studio: {"9e33d4d4f4af8dbaf76e72de9b7d8f52b928d4169eee355470cd172af489eda0",
			"214f18dbac369af8a9c0f48050f37f2059d6f60dd3de64e993318780f3be9ddb",
			"fd18893c67f18ec84092541ba95e68508ddaa9d8bd26554158b074e88035751e",
			"7432bd29d78939e2d1aee8e908aacde5b1c2bd0dcd9ee8d98174d7e2568536f9",
			"40bf2166713b93580b4e64bfc998afb5d13bd1d05a36181b43aa449838d1a13c",
			"dd3ac821542e1fa263a6edfa85af8a6582304ae55b8d2d82a80f79f47db32c0e"},
		Harbor: {"4e6f775a69fc3f0403ed42baf7f64b426c2455c7ba93103323478028f2975e24"},
		Mercer: {"489fc4ecc652b0698802c76398598da7a6cf6b35d96523e1d8999567058f2c7b"},
	} {
		current := bases[id][0]
		if strings.Contains(current.appearance.CSS, ".page-block") == false {
			t.Fatal("current stylesheet has no block styles", id)
		}
		for _, digest := range digests {
			pinned, err := pinnedRevision(bases[id], digest)
			if err != nil {
				t.Fatal("pin made before block styles no longer verifies", id, digest, err)
			}
			if pinned.digest == current.digest {
				t.Fatal("block styles must produce a new current revision", id)
			}
		}
	}
}
