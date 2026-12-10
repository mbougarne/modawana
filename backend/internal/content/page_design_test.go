package content

import (
	"strings"
	"testing"
)

const designImage = "0123456789abcdef0123456789abcdef"

func designDocument(design, theme string) []byte {
	doc := `{"version":1,"blocks":[{"id":"intro","type":"core.heading","version":1,"properties":{"text":"Example","level":2}` +
		`,"design":` + design + `},{"id":"cols","type":"core.columns","version":1,"properties":{"columns":[[` +
		`{"id":"inner","type":"core.heading","version":1,"properties":{"text":"Inner","level":3},"design":{"tone":"light"}}],[]]}}]`
	if theme != "" {
		doc += `,"theme":` + theme
	}
	return []byte(doc + "}")
}

func TestPageDesignValidation(t *testing.T) {
	valid := `{"width":"wide","space":"xl","align":"center","tone":"dark","image":"` + designImage + `","dim":30,` +
		`"style":{"heading_font":"book","heading_weight":600,"text":"#1d1f23","accent":"#1f5f5b","background":"#f1ede5","buttons":"pill","button_style":"outline","corners":"round","scale":"l"}}`
	theme := `{"preset":"harbor","background":"#faf8f4","tint":"#f1ede5","text":"#1d1f23","accent":"#1f5f5b","heading_font":"book","body_font":"plex","heading_weight":500,"buttons":"pill","button_style":"solid","width":"wide","corners":"soft","density":"airy"}`
	doc, refs, err := parsePageBlocks(designDocument(valid, theme), nil)
	if err != nil {
		t.Fatal(err)
	}
	if !refs.images[designImage] || doc.Blocks[0].Design.Style.Accent != "#1f5f5b" || doc.Theme.Density != "airy" {
		t.Fatalf("design was not kept: %+v %+v", refs, doc.Blocks[0].Design)
	}
	for _, design := range []string{
		`{"width":"huge"}`,
		`{"space":"m"}`,
		`{"align":"end"}`,
		`{"tone":"blue"}`,
		`{"image":"../etc/passwd"}`,
		`{"dim":40}`,
		`{"image":"` + designImage + `","dim":90}`,
		`{"image":"` + designImage + `","dim":33}`,
		`{"style":{"accent":"red"}}`,
		`{"style":{"text":"#FFF"}}`,
		`{"style":{"heading_font":"comic"}}`,
		`{"style":{"heading_weight":450}}`,
		`{"style":{"background":"#fff;}body{"}}`,
		`{"style":{"buttons":"round"}}`,
		`{"Width":"wide"}`,
		`{"width":"wide","extra":1}`,
	} {
		body := designDocument(design, "")
		if err := ValidatePageBlocks(body); err == nil {
			t.Errorf("invalid design was accepted: %s", design)
		}
		preview, _, err := decodePageBlocks(body, nil, true)
		if strings.Contains(design, "extra") || strings.Contains(design, "Width") {
			continue
		}
		if err != nil || preview.Blocks[0].Design != nil {
			t.Errorf("preview should drop invalid design %s: %v", design, err)
		}
	}
	for _, theme := range []string{`{"accent":"#12345"}`, `{"preset":"neon"}`, `{"width":"full"}`, `{"density":"tight"}`} {
		if err := ValidatePageBlocks(designDocument(`{}`, theme)); err == nil {
			t.Errorf("invalid theme was accepted: %s", theme)
		}
	}
}

func TestPageDesignMediaRemap(t *testing.T) {
	replacement := "fedcba9876543210fedcba9876543210"
	body, err := RemapPageBlockMedia(designDocument(`{"image":"`+designImage+`"}`, ""), map[string]string{designImage: replacement})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(body), replacement) || strings.Contains(string(body), designImage) {
		t.Fatalf("background image was not remapped: %s", body)
	}
}

func TestPageDesignRendering(t *testing.T) {
	design := `{"width":"full","space":"l","tone":"light","image":"` + designImage + `","dim":60,"style":{"accent":"#1f5f5b","heading_font":"book","buttons":"pill"}}`
	content := PublicContent{PageBlocks: designDocument(design, `{"background":"#121416","density":"compact"}`)}
	options := PageBlockRenderOptions{Media: []PublicMedia{{ID: designImage, URL: "/media/" + designImage + ".jpg", Kind: "image"}}}
	html, head, err := content.RenderBlocks(options)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`data-width="full"`, `data-space="l"`, `data-tone="light"`, `data-bg-image`} {
		if !strings.Contains(string(html), want) {
			t.Errorf("rendered block lacks %s: %s", want, html)
		}
	}
	css := string(head.DesignCSS)
	if !strings.Contains(css, `.page-id-intro:not(#page-design){--page-block-image:url("/media/`+designImage+`.jpg");--page-block-dim:0.6}`) {
		t.Errorf("background image CSS missing: %s", css)
	}
	if strings.Contains(css, "#1f5f5b") || strings.Contains(css, "#121416") || strings.Contains(css, "Iowan") {
		t.Errorf("styles rendered without a design control: %s", css)
	}
	options.DesignControls = func(target string) bool { return target == DesignBlockStyles }
	_, head, err = content.RenderBlocks(options)
	if err != nil {
		t.Fatal(err)
	}
	css = string(head.DesignCSS)
	if !strings.Contains(css, "--majorelle:#1f5f5b") || !strings.Contains(css, "--on-majorelle:#ffffff") ||
		!strings.Contains(css, "'Iowan Old Style'") || !strings.Contains(css, ".page-id-intro:not(#page-design) .vb-btn,") ||
		!strings.Contains(css, "background:#1f5f5b;color:#ffffff}") || !strings.Contains(css, "{border-radius:999px}") {
		t.Errorf("block styles missing: %s", css)
	}
	if strings.Contains(css, "#121416") {
		t.Errorf("page styles rendered without page_styles: %s", css)
	}
	options.DesignControls = func(string) bool { return true }
	_, head, _ = content.RenderBlocks(options)
	if css = string(head.DesignCSS); !strings.Contains(css, "body:has([data-page-block-content])[data-public-theme]:not(#page-design){--paper:#121416") ||
		!strings.Contains(css, "--ink:#ffffff") || !strings.Contains(css, "--page-block-density:0.75") {
		t.Errorf("page styles missing: %s", css)
	}
	// An image that is not among the page's media is not referenced at all.
	_, head, _ = content.RenderBlocks(PageBlockRenderOptions{})
	if strings.Contains(string(head.DesignCSS), "url(") {
		t.Errorf("missing media produced a URL: %s", head.DesignCSS)
	}
}
