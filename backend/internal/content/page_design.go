package content

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Design controls that a page block document can request. Every value is a
// member of a host list or a six-digit colour, so the host writes all of the
// resulting CSS itself and owners never supply declarations through them.
const (
	// DesignBlockStyles unlocks per-block style overrides.
	DesignBlockStyles = "block_styles"
	// DesignPageStyles unlocks the page-wide style settings.
	DesignPageStyles = "page_styles"
)

// blockDesign holds the presentation choices every block accepts. Style is
// stored with the block but is rendered only while a plugin declares the
// block_styles design control.
type blockDesign struct {
	Width string              `json:"width,omitempty"`
	Space string              `json:"space,omitempty"`
	Align string              `json:"align,omitempty"`
	Tone  string              `json:"tone,omitempty"`
	Image string              `json:"image,omitempty"`
	Dim   *int                `json:"dim,omitempty"`
	Style *blockStyleOverride `json:"style,omitempty"`
}

type blockStyleOverride struct {
	HeadingFont   string `json:"heading_font,omitempty"`
	BodyFont      string `json:"body_font,omitempty"`
	HeadingWeight int    `json:"heading_weight,omitempty"`
	Scale         string `json:"scale,omitempty"`
	Text          string `json:"text,omitempty"`
	Accent        string `json:"accent,omitempty"`
	Background    string `json:"background,omitempty"`
	Buttons       string `json:"buttons,omitempty"`
	ButtonStyle   string `json:"button_style,omitempty"`
	Corners       string `json:"corners,omitempty"`
}

// pageTheme is the page-wide counterpart of blockStyleOverride. It is stored
// with the document and rendered only while a plugin declares page_styles.
type pageTheme struct {
	Preset        string `json:"preset,omitempty"`
	Background    string `json:"background,omitempty"`
	Tint          string `json:"tint,omitempty"`
	Text          string `json:"text,omitempty"`
	Accent        string `json:"accent,omitempty"`
	HeadingFont   string `json:"heading_font,omitempty"`
	BodyFont      string `json:"body_font,omitempty"`
	HeadingWeight int    `json:"heading_weight,omitempty"`
	Scale         string `json:"scale,omitempty"`
	Buttons       string `json:"buttons,omitempty"`
	ButtonStyle   string `json:"button_style,omitempty"`
	Width         string `json:"width,omitempty"`
	Corners       string `json:"corners,omitempty"`
	Density       string `json:"density,omitempty"`
}

var hexColour = regexp.MustCompile(`^#[0-9a-f]{6}$`)

// designBoost raises design rules above theme rules, which use classes and
// attributes only. The owner's chosen styles then win in every theme,
// including theme rules for a page template. Page code can still override a
// block through its anchor ID.
const designBoost = ":not(#page-design)"

// Block text that themes may style directly; the body font is set on these
// rather than inherited.
const designText = ":is(p,li,dd,dt,figcaption,blockquote,summary,small,label,input,textarea,select,.vb-btn)"

// Buttons that lead a block take the accent fill; other block buttons take
// an accent outline.
const designPrimary = ":is(.page-hero-actions>.vb-btn:first-child,.page-block-call_to_action .vb-btn,.page-block-button .vb-btn,.page-block-media_text .vb-btn,.page-block-form button[type=submit])"

var mediaPath = regexp.MustCompile(`^/[A-Za-z0-9/._-]{1,300}$`)

var (
	designWidths   = []string{"narrow", "wide", "full"}
	designSpaces   = []string{"s", "l", "xl"}
	designAligns   = []string{"center"}
	designTones    = []string{"dark", "light"}
	designScales   = []string{"s", "l"}
	designButtons  = []string{"square", "rounded", "pill"}
	designBtnStyle = []string{"solid", "outline", "soft"}
	designCorners  = []string{"square", "soft", "round"}
	designWeights  = []int{400, 500, 600, 700}
	pageWidths     = []string{"narrow", "standard", "wide"}
	pageDensities  = []string{"compact", "comfortable", "airy"}
	pagePresets    = []string{"harbor", "mercer", "nocturne", "paper", "meadow", "signal"}
)

// Font stacks. The first three use the fonts the host serves; the others rely
// on fonts installed on the reader's device and fall back to generic families.
var designFonts = map[string]string{
	"bricolage": `'Bricolage Grotesque', 'IBM Plex Sans Arabic', system-ui, sans-serif`,
	"plex":      `'IBM Plex Sans', 'IBM Plex Sans Arabic', system-ui, sans-serif`,
	"mono":      `'IBM Plex Mono', ui-monospace, monospace`,
	"book":      `'Iowan Old Style', Charter, 'Bitstream Charter', Georgia, serif`,
	"classic":   `Baskerville, 'Libre Baskerville', 'Palatino Linotype', Palatino, serif`,
	"humanist":  `'Avenir Next', Avenir, 'Segoe UI', 'Helvetica Neue', sans-serif`,
	"grotesk":   `'Helvetica Neue', Helvetica, Arial, sans-serif`,
}

func member(value string, list []string) bool { return value == "" || slices.Contains(list, value) }
func colour(value string) bool                { return value == "" || hexColour.MatchString(value) }
func font(value string) bool                  { _, ok := designFonts[value]; return value == "" || ok }
func weight(value int) bool                   { return value == 0 || slices.Contains(designWeights, value) }

func (s *blockStyleOverride) valid() bool {
	return s == nil || font(s.HeadingFont) && font(s.BodyFont) && weight(s.HeadingWeight) &&
		member(s.Scale, designScales) && colour(s.Text) && colour(s.Accent) && colour(s.Background) &&
		member(s.Buttons, designButtons) && member(s.ButtonStyle, designBtnStyle) && member(s.Corners, designCorners)
}

func (t *pageTheme) valid() bool {
	return t == nil || member(t.Preset, pagePresets) && colour(t.Background) && colour(t.Tint) &&
		colour(t.Text) && colour(t.Accent) && font(t.HeadingFont) && font(t.BodyFont) &&
		weight(t.HeadingWeight) && member(t.Scale, designScales) && member(t.Buttons, designButtons) &&
		member(t.ButtonStyle, designBtnStyle) && member(t.Width, pageWidths) &&
		member(t.Corners, designCorners) && member(t.Density, pageDensities)
}

// design validates the presentation member and registers its background image
// like any other block media, so export, import and attachment include it.
func (w *blockValidation) design(d *blockDesign) error {
	if d == nil {
		return nil
	}
	if !member(d.Width, designWidths) || !member(d.Space, designSpaces) || !member(d.Align, designAligns) ||
		!member(d.Tone, designTones) || !d.Style.valid() ||
		(d.Dim != nil && (d.Image == "" || *d.Dim < 0 || *d.Dim > 85 || *d.Dim%5 != 0)) {
		return ErrInvalid
	}
	if d.Image != "" {
		id, err := w.reference(d.Image, true)
		if err != nil {
			return err
		}
		if id != d.Image {
			d.Image = id
			w.rewrites++
		}
	}
	return nil
}

// designCSS writes the custom properties and rules for the document's design
// choices. Only allow-listed values reach it, and colours and media URLs are
// checked again before they are written.
func designCSS(doc pageBlockDocument, media map[string]PublicMedia, controls func(string) bool) string {
	var out strings.Builder
	allowed := func(target string) bool { return controls != nil && controls(target) }
	if doc.Theme != nil && allowed(DesignPageStyles) {
		writePageTheme(&out, *doc.Theme)
	}
	var walk func([]pageBlock)
	walk = func(blocks []pageBlock) {
		for _, b := range blocks {
			if d := b.Design; d != nil {
				selector := "[data-page-block-content] .page-block.page-id-" + b.ID + designBoost
				if m, ok := media[d.Image]; ok && mediaPath.MatchString(m.URL) {
					dim := 45
					if d.Dim != nil {
						dim = *d.Dim
					}
					fmt.Fprintf(&out, "%s{--page-block-image:url(%q);--page-block-dim:%s}", selector, m.URL, strconv.FormatFloat(float64(dim)/100, 'f', -1, 64))
				}
				if d.Style != nil && allowed(DesignBlockStyles) {
					writeStyle(&out, selector, selector, styleValues{
						d.Style.HeadingFont, d.Style.BodyFont, d.Style.HeadingWeight, d.Style.Scale,
						d.Style.Text, d.Style.Accent, d.Style.Buttons, d.Style.ButtonStyle, d.Style.Corners,
					})
					if hexColour.MatchString(d.Style.Background) {
						fmt.Fprintf(&out, "%s{--paper:%s;--block-paper:%s;background-color:%s;padding:clamp(1rem,3vw,2rem);border-radius:var(--radius-md)}",
							selector, d.Style.Background, d.Style.Background, d.Style.Background)
						if d.Style.Text == "" {
							writeInk(&out, selector, readableInk(d.Style.Background))
						}
					}
				}
			}
			if b.Type == "core.columns" {
				var p columnsBlock
				if json.Unmarshal(b.Properties, &p) == nil {
					for _, column := range p.Columns {
						walk(column)
					}
				}
			}
		}
	}
	walk(doc.Blocks)
	return out.String()
}

type styleValues struct {
	headingFont, bodyFont string
	headingWeight         int
	scale, text, accent   string
	buttons, buttonStyle  string
	corners               string
}

// writePageTheme styles the whole page, header and footer included, by setting
// the public tokens on the page body; the theme scopes its own tokens there.
func writePageTheme(out *strings.Builder, t pageTheme) {
	const page = "body:has([data-page-block-content])[data-public-theme]" + designBoost
	const blocks = "[data-page-block-content]"
	if hexColour.MatchString(t.Background) {
		fmt.Fprintf(out, "%s{--paper:%s;--block-paper:%s;--surface:color-mix(in srgb,#ffffff 60%%,%s);background-color:%s}",
			page, t.Background, t.Background, t.Background, t.Background)
		if t.Text == "" {
			writeInk(out, page, readableInk(t.Background))
		}
	}
	if hexColour.MatchString(t.Tint) {
		fmt.Fprintf(out, "%s{--sunk:%s}", page, t.Tint)
	}
	writeStyle(out, page, page+" [data-page-block-content]", styleValues{t.HeadingFont, t.BodyFont, t.HeadingWeight, t.Scale, t.Text, t.Accent, t.Buttons, t.ButtonStyle, t.Corners})
	switch t.Width {
	case "narrow":
		fmt.Fprintf(out, "%s{--page-content-column:56rem}.public-reader-page:not([data-page-template='landing'])>%s{max-inline-size:48rem;margin-inline:auto}", blocks, blocks)
	case "wide":
		fmt.Fprintf(out, "%s{--page-content-column:88rem}.public-reader-page:not([data-page-template='landing'])>%s{max-inline-size:80rem;margin-inline:auto}", blocks, blocks)
	}
	switch t.Density {
	case "compact":
		fmt.Fprintf(out, "%s{--page-block-density:0.75}", blocks)
	case "airy":
		fmt.Fprintf(out, "%s{--page-block-density:1.25}", blocks)
	}
}

func writeInk(out *strings.Builder, selector, ink string) {
	fmt.Fprintf(out, "%s{--ink:%s;--block-ink:%s;--ink-muted:color-mix(in srgb,%s 70%%,var(--paper));--hairline:color-mix(in srgb,%s 16%%,var(--paper));--border-strong:color-mix(in srgb,%s 40%%,var(--paper));color:%s}",
		selector, ink, ink, ink, ink, ink, ink)
}

// writeStyle writes style choices for a selector. Buttons and body text are
// styled within inner, the page's blocks or the block itself, so the site
// header keeps its own controls.
func writeStyle(out *strings.Builder, selector, inner string, s styleValues) {
	if hexColour.MatchString(s.text) {
		writeInk(out, selector, s.text)
	}
	buttons := inner + " .vb-btn," + inner + " " + designPrimary
	if hexColour.MatchString(s.accent) {
		on := readableInk(s.accent)
		fmt.Fprintf(out, "%s{--majorelle:%s;--block-accent:%s;--majorelle-strong:%s;--majorelle-soft:color-mix(in srgb,%s 14%%,var(--paper));--on-majorelle:%s}",
			selector, s.accent, s.accent, s.accent, s.accent, on)
		fmt.Fprintf(out, "%s .vb-btn{border-color:%s;background:transparent;color:%s}%s %s{border-color:%s;background:%s;color:%s}",
			inner, s.accent, s.accent, inner, designPrimary, s.accent, s.accent, on)
	}
	headings := selector + " :is(h1,h2,h3,h4,h5,h6)"
	if stack, ok := designFonts[s.headingFont]; ok {
		fmt.Fprintf(out, "%s{font-family:%s}", headings, stack)
	}
	if weight(s.headingWeight) && s.headingWeight != 0 {
		fmt.Fprintf(out, "%s{font-weight:%d}", headings, s.headingWeight)
	}
	if stack, ok := designFonts[s.bodyFont]; ok {
		fmt.Fprintf(out, "%s,%s %s{font-family:%s}", selector, inner, designText, stack)
	}
	switch s.scale {
	case "s":
		fmt.Fprintf(out, "%s{font-size:0.94em}", inner)
	case "l":
		fmt.Fprintf(out, "%s{font-size:1.07em}", inner)
	}
	radius := map[string]string{"square": "3px", "rounded": "10px", "pill": "999px"}[s.buttons]
	if radius != "" {
		fmt.Fprintf(out, "%s{border-radius:%s}", buttons, radius)
	}
	switch s.buttonStyle {
	case "outline":
		fmt.Fprintf(out, "%s{background:transparent;color:var(--majorelle);border:1.5px solid currentColor}", buttons)
	case "soft":
		fmt.Fprintf(out, "%s{background:var(--majorelle-soft);color:var(--ink);border-color:transparent}", buttons)
	}
	switch s.corners {
	case "square":
		fmt.Fprintf(out, "%s{--radius-sm:2px;--radius-md:2px;--radius-lg:2px}", selector)
	case "soft":
		fmt.Fprintf(out, "%s{--radius-sm:8px;--radius-md:14px;--radius-lg:20px}", selector)
	case "round":
		fmt.Fprintf(out, "%s{--radius-sm:14px;--radius-md:24px;--radius-lg:32px}", selector)
	}
}

// readableInk picks dark or light text for a background by relative luminance.
func readableInk(hex string) string {
	if relativeLuminance(hex) > 0.36 {
		return "#111214"
	}
	return "#ffffff"
}

func relativeLuminance(hex string) float64 {
	if !hexColour.MatchString(hex) {
		return 1
	}
	channel := func(i int) float64 {
		v, _ := strconv.ParseUint(hex[i:i+2], 16, 8)
		c := float64(v) / 255
		if c <= 0.03928 {
			return c / 12.92
		}
		return math.Pow((c+0.055)/1.055, 2.4)
	}
	return 0.2126*channel(1) + 0.7152*channel(3) + 0.0722*channel(5)
}
