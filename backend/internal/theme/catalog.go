package theme

import _ "embed"

const (
	Classic = "classic"
	Folio   = "folio"
	Studio  = "studio"
)

//go:embed styles/classic.css
var classicCSS string

//go:embed styles/folio.css
var folioCSS string

//go:embed styles/studio.css
var studioCSS string

// Appearance is the validated presentation applied to host-rendered pages.
type Appearance struct {
	ID, CSS, BannerURL string
	Layout             []string
	views              map[string]viewLayout
}

func Lookup(id string) (Appearance, bool) {
	switch id {
	case Classic:
		return Appearance{ID: Classic}, true
	case Folio:
		return Appearance{ID: Folio, CSS: folioCSS}, true
	case Studio:
		return Appearance{ID: Studio, CSS: studioCSS}, true
	default:
		return Appearance{ID: Classic}, false
	}
}

func layoutView(kind string) string {
	switch kind {
	case "store", "product":
		return "storefront"
	default:
		return kind
	}
}

// ForView selects an optional per-route layout while preserving the common
// appearance and the same host-owned template renderer.
func (a Appearance) ForView(kind string) Appearance {
	if a.ID == Classic && kind == "article" {
		a.CSS = classicCSS
	}
	if view, ok := a.views[layoutView(kind)]; ok {
		a.Layout, a.BannerURL = view.slots, view.bannerURL
	}
	return a
}
