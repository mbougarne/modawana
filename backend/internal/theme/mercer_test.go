package theme

import (
	"bytes"
	"html/template"
	"strings"
	"testing"
)

func TestMercerIsAPinnedStoreTheme(t *testing.T) {
	mercer, ok := Lookup(Mercer)
	if !ok || !strings.HasPrefix(mercer.CSS, "[data-public-theme='mercer']") || !mercer.UsesFeaturedHome() {
		t.Fatal("mercer is not a scoped built-in theme with a featured home")
	}
	bases, err := builtinRevisions()
	if err != nil {
		t.Fatal(err)
	}
	if len(bases[Mercer]) != 1 || bases[Mercer][0].appearance.previousTemplates ||
		len(bases[Mercer][0].styles) != 1 || bases[Mercer][0].styles[0].Path != "styles/mercer.css" {
		t.Fatal("mercer must have exactly one current revision pinned to its stylesheet")
	}
	product := Page{Store: &StoreView{Product: &StoreProduct{Title: "Print",
		Images:          []StoreImage{{URL: "/media/print", Alt: "Print"}},
		DescriptionHTML: template.HTML("<p>Signed print</p>")}}}
	var out bytes.Buffer
	if err := mercer.Render(&out, product); err != nil {
		t.Fatal(err)
	}
	page := out.String()
	if !strings.Contains(page, "public-store-gallery") || !strings.Contains(page, "<p>Signed print</p>") {
		t.Fatal("mercer does not render the product page with its gallery")
	}
}
