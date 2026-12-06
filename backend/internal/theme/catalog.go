package theme

import (
	_ "embed"
	"strings"
)

const (
	Classic = "classic"
	Folio   = "folio"
	Studio  = "studio"
	Harbor  = "harbor"
	Mercer  = "mercer"
)

//go:embed styles/classic.css
var classicCSS string

//go:embed styles/folio.css
var folioCSS string

//go:embed styles/studio.css
var studioCSS string

//go:embed styles/harbor.css
var harborCSS string

//go:embed styles/mercer.css
var mercerCSS string

//go:embed styles/folio-editorial.css
var folioEditorialCSS string

//go:embed styles/studio-portfolio.css
var studioPortfolioCSS string

// Builtins lists the built-in themes in the order owners see them.
var Builtins = []string{Classic, Folio, Studio, Harbor, Mercer}

// Appearance is the validated presentation applied to host-rendered pages.
type Appearance struct {
	ID, CSS, BannerURL string
	Layout             []string
	views              map[string]viewLayout
	variant            VariantDefinition
	featuredHome       bool
	compactHome        bool
	// previousTemplates renders a retained built-in revision with the
	// templates its pin verified.
	previousTemplates bool
}

func Lookup(id string) (Appearance, bool) {
	switch id {
	case Classic:
		return Appearance{ID: Classic}, true
	case Folio:
		return Appearance{ID: Folio, CSS: folioCSS + "\n" + folioEditorialCSS, featuredHome: true, compactHome: true}, true
	case Studio:
		return Appearance{ID: Studio, CSS: studioCSS + "\n" + studioPortfolioCSS, featuredHome: true, compactHome: true}, true
	case Harbor:
		return Appearance{ID: Harbor, CSS: harborCSS, featuredHome: true, compactHome: true}, true
	case Mercer:
		return Appearance{ID: Mercer, CSS: mercerCSS, featuredHome: true, compactHome: true}, true
	default:
		return Appearance{ID: Classic}, false
	}
}

// UsesFeaturedHome identifies home views that can display a featured cover.
func (a Appearance) UsesFeaturedHome() bool { return a.featuredHome }

func (a Appearance) HomeLayout(profile bool) string {
	base := a.BaseID()
	if profile && base == Classic {
		return "classic-profile"
	}
	if !profile && a.compactHome {
		return base + "-index"
	}
	return base
}

func layoutView(kind string) string {
	switch kind {
	case "store", "product":
		return "storefront"
	default:
		return kind
	}
}

func (a Appearance) BaseID() string {
	if a.variant.BaseID != "" {
		return a.variant.BaseID
	}
	return a.ID
}

var articleMeasures = map[string]string{"narrow": "38rem", "standard": "44rem", "wide": "52rem"}

const listCardsCSS = `
THEME .public-store-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); padding-inline-start: 0; }
THEME .public-store-grid > .vb-card { display: grid; list-style: none; gap: var(--space-2); }
@media (min-width: 48rem) {
  THEME .public-store-grid > .vb-card:has(> img) { grid-template-columns: 12rem minmax(0, 1fr); }
  THEME .public-store-grid > .vb-card > img { grid-column: 1; grid-row: 1 / span 3; inline-size: 100%; }
  THEME .public-store-grid > .vb-card:has(> img) > :is(h2, p, bdi) { grid-column: 2; }
}
`

// ForView selects an optional per-route layout while preserving the common
// appearance and the same host-owned template renderer.
func (a Appearance) ForView(kind string) Appearance {
	if a.BaseID() == Classic && kind == "article" {
		a.CSS = classicCSS
	}
	if view, ok := a.views[layoutView(kind)]; ok {
		a.Layout, a.BannerURL = view.slots, view.bannerURL
	}
	if a.variant.BaseID != "" {
		scope := "[data-public-theme='" + a.ID + "']"
		a.CSS = strings.ReplaceAll(a.CSS, "[data-public-theme='"+a.variant.BaseID+"']", scope)
		if kind == "article" && a.variant.ArticleWidth != "" {
			a.CSS += "\n" + scope + " " + tokenStyles["content_width"][a.variant.ArticleWidth]
			a.CSS += "\n" + scope + " .public-main { --measure: " + articleMeasures[a.variant.ArticleWidth] + "; }"
		}
		if kind == "store" && a.variant.StoreCards == "list" {
			a.CSS += strings.ReplaceAll(listCardsCSS, "THEME", scope)
		}
	}
	return a
}
