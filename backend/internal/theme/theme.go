// Package theme renders public pages from embed-compiled Go templates: the
// first built-in theme of ADR 0002. Templates receive only safe view models
// assembled by the HTTP host — resolved labels, public URLs, and host-rendered
// HTML fragments. They hold no database handles, no secrets, and no draft or
// gated content: a template can never leak what the view model does not
// contain. Themes contain no JavaScript; interactivity is host-owned island
// bundles referenced from the host-rendered head.
package theme

import (
	"embed"
	"html/template"
	"io"
)

const studioHomeTemplate = "templates/studio/home-posts.tmpl"

// previousStoreTemplate is the store template that built-in revisions pinned
// before descriptions were rendered as Markdown verify and render with.
const previousStoreTemplate = "templates/previous/store.tmpl"

//go:embed templates/*.tmpl templates/studio/*.tmpl templates/previous/*.tmpl
var files embed.FS

var templates = template.Must(template.ParseFS(files, "templates/*.tmpl"))
var featuredHomeTemplates = template.Must(template.Must(templates.Clone()).ParseFS(files, studioHomeTemplate))
var previousTemplates = template.Must(template.Must(templates.Clone()).ParseFS(files, previousStoreTemplate))
var previousFeaturedHomeTemplates = template.Must(template.Must(previousTemplates.Clone()).ParseFS(files, studioHomeTemplate))

// Link is one resolved navigation or tag destination.
type Link struct {
	Children []Link
	Label    string
	URL      string
	Current  bool
	Language string
}

// Language is one entry of the language menu. URL points at the published
// translation, or at that language's home page when the translation is not
// published (the label then says so explicitly).
type Language struct {
	Code      string
	Label     string
	URL       string
	Dir       string
	Current   bool
	Published bool
}

// Brand mirrors the owner's logo configuration: wordmark (the last "." takes
// the primary colour), monogram, or an uploaded image.
type Brand struct {
	Kind     string // "wordmark", "monogram" or "image"
	Text     string // full wordmark when there is no highlighted dot
	Pre, Suf string // wordmark split around the highlighted dot
	Split    bool
	Monogram string
	ImageURL string
	ImageAlt string
	HomeURL  string
}

// BioSegment is author-bio text with the **bold** marks already parsed.
type BioSegment struct {
	Text string
	Bold bool
}

// Article is the reader view of one published item or a locked lesson teaser.
type Article struct {
	Classic         bool
	Sections        []ArticleSection
	OutlineLabel    string
	Languages       []Language
	LanguageLabel   string
	BackToTop       string
	Citation        *Citation
	Kind, Position  string
	PageTemplate    string
	Locked          *LockedLesson
	Learning        *LearningMount
	StickerLabel    string
	CategoryURL     string
	Title           string
	Summary         string
	AuthorName      string
	PortraitURL     string
	Monogram        string
	DateISO         string
	DateText        string
	ReadingEstimate string
	StaleNotice     string
	CoverURL        string
	CoverWidth      int
	CoverHeight     int
	Body            template.HTML
	Tags            []Link
	WrittenBy       string
	Bio             []BioSegment
	MoreLabel       string
	MoreURL         string
	Arrow           string
}

type Citation struct {
	Text, Label, Copy, Copied, CopyFailed string
}

type ArticleSection struct {
	ID, Title  string
	Subsection bool
}

type AnalyticsChoice struct {
	Action, ReturnPath, Label, Note, Allow, Decline string
}

// Footer is the static public footer: configured text or the default
// email call to action, copyright, and safe visible destinations.
type Footer struct {
	Analytics   *AnalyticsChoice
	Projections []string
	Text        string
	Question    string
	SayHi       string
	Email       string
	Copyright   string
	NavLabel    string
	Links       []Link
}

// Page carries the shared shell and the view for the requested public route.
type Page struct {
	Store         *StoreView
	ThemeID       string
	Layout        []string
	BannerURL     string
	Error         string
	HomeLabel     string
	Locale        string
	Direction     string
	Head          template.HTML // host-rendered metadata, styles and island scripts
	SkipLabel     string
	Brand         Brand
	Nav           []Link
	MenuNav       []Link // the default phone menu adds the home entry
	NavLabel      string
	SearchLabel   string
	SearchURL     string
	LanguageLabel string
	LanguageShort string
	Languages     []Language
	MenuLabel     string
	ThemeLabel    string
	Edit          *Link
	Article       *Article
	Home          *Home
	About         *About
	Discovery     *Discovery
	Reading       *Reading
	Footer        Footer
}

// Render writes the complete public document.
func (a Appearance) Render(w io.Writer, page Page) error {
	page.Layout = layoutSlots(page.Layout)
	set, featured := templates, featuredHomeTemplates
	if a.previousTemplates {
		set, featured = previousTemplates, previousFeaturedHomeTemplates
	}
	if a.featuredHome && page.Home != nil {
		return featured.ExecuteTemplate(w, "page.tmpl", page)
	}
	return set.ExecuteTemplate(w, "page.tmpl", page)
}

func layoutSlots(slots []string) []string {
	if len(slots) == 0 {
		return []string{"header", "content", "footer"}
	}
	return slots
}
