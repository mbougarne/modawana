package httpserver

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"html/template"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/mbougarne/modawana/backend/internal/analytics"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/extension"
	locales "github.com/mbougarne/modawana/backend/internal/locale"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/store"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

type Options struct {
	Analytics   *analytics.Service
	Maintenance func() bool
	SiteConfig  *siteconfig.Service
	Config      config.Config
	Assets      *Assets
	Ready       func(context.Context) error
	Logger      *slog.Logger
	Extensions  *extension.Host
	Domain      interface {
		Handle(http.ResponseWriter, *http.Request) bool
	}
	Auth interface {
		Handle(http.ResponseWriter, *http.Request) bool
	}
}
type Server struct {
	options       Options
	builtinOnce   sync.Once
	extensionHost *extension.Host
	socialOnce    sync.Once
	socialPNG     []byte
	socialErr     error
}

func New(options Options) http.Handler {
	if options.Logger == nil {
		options.Logger = slog.Default()
	}
	return &Server{options: options}
}

// extensions installs the server's built-in extensions exactly once when the
// caller did not install Domain.Builtins eagerly — a convenience for tests
// that construct a Server without a prepared host.
func (s *Server) extensions() *extension.Host {
	s.builtinOnce.Do(func() {
		host := s.options.Extensions
		if host == nil {
			host = extension.NewHost(s.options.Logger)
		}
		if !host.Installed("social-cards") {
			if err := host.Install(socialCards{}); err != nil {
				s.options.Logger.Error("built-in extension rejected", "extension", "social-cards", "reason", err.Error())
			}
		}
		s.extensionHost = host
	})
	return s.extensionHost
}

type requestKey struct{}

func RequestID(ctx context.Context) string { id, _ := ctx.Value(requestKey{}).(string); return id }

type response struct {
	http.ResponseWriter
	status int
}

func (w *response) WriteHeader(status int) {
	if w.status != 0 {
		return
	}
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}
func (w *response) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(200)
	}
	return w.ResponseWriter.Write(b)
}
func (w *response) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (s *Server) ServeHTTP(out http.ResponseWriter, r *http.Request) {
	start := time.Now()
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		http.Error(out, "Service unavailable.", 503)
		return
	}
	id := hex.EncodeToString(random[:])
	w := &response{ResponseWriter: out}
	w.Header().Set("X-Request-ID", id)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Frame-Options", "DENY")
	defer func() {
		if recover() != nil {
			if w.status == 0 {
				writeError(w, InternalError)
			}
			s.options.Logger.Error("request panic", "request_id", id)
		}
		status := w.status
		if status == 0 {
			status = 200
		}
		method := r.Method
		switch method {
		case "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS":
		default:
			method = "OTHER"
		}
		s.options.Logger.Info("request", "request_id", id, "method", method, "status", status, "duration_ms", time.Since(start).Milliseconds())
	}()
	r = r.WithContext(context.WithValue(r.Context(), requestKey{}, id))
	s.route(w, r, id)
}
func (s *Server) route(w http.ResponseWriter, r *http.Request, nonce string) {
	// Avoid redirect/clean-path behavior that can cross the API/media boundary.
	escaped := strings.ToLower(r.URL.EscapedPath())
	if strings.Contains(r.URL.Path, "\\") || strings.Contains(r.URL.Path, "//") || strings.Contains(escaped, "%2f") || strings.Contains(escaped, "%5c") {
		writeError(w, NotFound)
		return
	}
	for _, part := range strings.Split(r.URL.Path, "/") {
		if part == "." || part == ".." {
			writeError(w, NotFound)
			return
		}
	}

	if s.options.Maintenance != nil && s.options.Maintenance() && !maintenanceAllowed(r) {
		writeMaintenance(w, r, nonce)
		return
	}
	if s.options.Auth != nil && s.options.Auth.Handle(w, r) {
		return
	}
	apiPath := r.URL.Path
	if (strings.HasPrefix(apiPath, "/api/v1/public/") && apiPath != "/api/v1/public/site" && apiPath != "/api/v1/public/labels") ||
		strings.HasPrefix(apiPath, "/api/v1/learning/content/") {
		var ok bool
		r, ok = s.withPublicLocales(w, r)
		if !ok {
			return
		}
	}
	if r.URL.Path == "/api/v1/public/page" && r.Method == http.MethodGet {
		if resolver, ok := s.options.Domain.(pageResolver); ok {
			s.publicPage(w, r, resolver)
			return
		}
	}
	if apiPath == "/api/v1/content/page-canvas" {
		s.pageCanvas(w, r)
		return
	}
	if s.options.Domain != nil && s.options.Domain.Handle(w, r) {
		return
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		w.Header().Set("Allow", "GET, HEAD")
		writeError(w, MethodNotAllowed)
		return
	}
	if s.syndicationRoutes(w, r) {
		return
	}
	switch r.URL.Path {
	case "/social-card.png":
		s.serveSocialImage(w, r)
		return
	case "/healthz":
		writeJSON(w, 200, map[string]string{"status": "ok"})
		return
	case "/readyz":
		if s.options.Ready == nil {
			writeError(w, Unavailable)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), time.Second)
		defer cancel()
		if s.options.Ready(ctx) != nil {
			writeError(w, Unavailable)
			return
		}
		writeJSON(w, 200, map[string]string{"status": "ok"})
		return
	case "/api/v1/public/runtime":
		runtime := s.options.Config.Public()
		runtime.Locales = publicLocales(r.Context())
		runtime.DefaultLocale = runtime.Locales[0]
		writeJSON(w, 200, runtime)
		return
	}
	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/media" || strings.HasPrefix(r.URL.Path, "/media/") {
		writeError(w, NotFound)
		return
	}
	if r.URL.Path == "/assets" || strings.HasPrefix(r.URL.Path, "/assets/") {
		s.serveAsset(w, r)
		return
	}
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	if wantsHTML(r) {
		if r.URL.Path == "/admin/login" || (len(parts) == 3 && pageLocale(parts[0]) && parts[1] == "admin" && parts[2] == "login") {
			locale := "en"
			if len(parts) == 3 {
				locale = parts[0]
			}
			redirectOwnerLogin(w, r, locale, "")
			return
		}
	}
	if len(parts) > 3 && pageLocale(parts[0]) && parts[1] == "admin" && parts[2] == "site-preview" {
		s.sitePreview(w, r, nonce, parts)
		return
	}
	private := len(parts) >= 2 && parts[1] == "admin"
	staffUI := len(parts) == 2 && pageLocale(parts[0]) && parts[1] == "staff"
	pagePreview := private && len(parts) == 6 && (parts[2] == "page-preview" || parts[2] == "article-preview") && pageLocale(parts[0]) && pageLocale(parts[4])
	embeddedPage := pagePreview && parts[2] == "page-preview" && r.URL.Query().Get("embedded") == "1"
	if pagePreview {
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		w.Header().Set("Referrer-Policy", "no-referrer")
	}
	if private {
		guard, ok := s.options.Auth.(interface{ Authorized(*http.Request) bool })
		if !ok || !guard.Authorized(r) {
			if pageLocale(parts[0]) && wantsHTML(r) {
				redirectOwnerLogin(w, r, parts[0], r.URL.RequestURI())
				return
			}
			writeError(w, Unauthenticated)
			return
		}
	}
	locale := "en"
	status := http.StatusNotFound
	if r.URL.Path == "/" || (pageLocale(parts[0]) && (r.URL.Path == "/"+parts[0] || r.URL.Path == "/"+parts[0]+"/login" || r.URL.Path == "/"+parts[0]+"/admin" || r.URL.Path == "/"+parts[0]+"/admin/security")) {
		status = http.StatusOK
	}
	if private && len(parts) == 5 && (parts[2] == "preview" || parts[2] == "editor") && pageLocale(parts[0]) {
		locale, status = parts[0], 200
	}
	// The owner product editor: /{locale}/admin/store/new and
	// /{locale}/admin/store/products/{key}/{product locale}.
	if private && pageLocale(parts[0]) && len(parts) >= 4 && parts[2] == "store" &&
		((len(parts) == 4 && parts[3] == "new") ||
			(len(parts) == 6 && parts[3] == "products" && store.ValidKey(parts[4]) && pageLocale(parts[5]))) {
		locale, status = parts[0], 200
	}
	if private && pageLocale(parts[0]) &&
		((len(parts) == 5 && parts[2] == "plugins" && parts[3] == "local") ||
			(len(parts) == 4 && parts[2] == "plugins" && parts[3] == "lesson-deliveries") ||
			(len(parts) == 6 && parts[2] == "plugins" && parts[3] == "local" && parts[5] == "workspace") ||
			(len(parts) == 7 && parts[2] == "plugins" && parts[3] == "catalog")) {
		locale, status = parts[0], 200
	}
	if private && len(parts) == 3 && (parts[2] == "oauth" || parts[2] == "settings" || parts[2] == "themes" || parts[2] == "site-preview" || parts[2] == "menus" || parts[2] == "profile" || parts[2] == "labels" || parts[2] == "posts" || parts[2] == "pages" || parts[2] == "new" || parts[2] == "collections" || parts[2] == "taxonomy" || parts[2] == "media" || parts[2] == "transfer" || parts[2] == "plugins" || parts[2] == "dashboard" || parts[2] == "layout" || parts[2] == "forms" || parts[2] == "social" || parts[2] == "analytics" || parts[2] == "editorial" || parts[2] == "store") && pageLocale(parts[0]) {
		locale, status = parts[0], 200
	}
	if staffUI {
		status = http.StatusOK
		w.Header().Set("X-Robots-Tag", "noindex,nofollow")
	}
	login := status == 200 && len(parts) == 2 && parts[1] == "login"
	preview := private && len(parts) == 4 && pageLocale(parts[0]) && parts[2] == "settings" && parts[3] == "theme-preview"
	public := !private && !login && !staffUI
	var page content.PageRoute
	ctx := r.Context()
	if len(parts) > 0 && pageLocale(parts[0]) {
		locale = parts[0]
	}
	if public || preview || pagePreview {
		var ok bool
		r, ok = s.withPublicLocales(w, r)
		if !ok {
			return
		}
		ctx = r.Context()
	}
	hidden := public && hiddenLocale(ctx, parts[0])
	if hidden {
		status = http.StatusNotFound
	}
	if public && (hidden || !pageLocale(parts[0])) {
		locale = publicLocales(ctx)[0]
	}
	var previewTheme theme.Appearance
	if (public && !hidden) || preview {
		path := r.URL.Path
		if path == "/" && locale != "en" {
			path = "/" + locale
		}
		if preview {
			w.Header().Set("X-Robots-Tag", "noindex")
			id := r.URL.Query().Get("theme")
			choice, ok := theme.Lookup(id)
			if settings := s.options.SiteConfig; settings != nil && !ok {
				var err error
				choice, ok, err = settings.Themes.Appearance(r.Context(), settings.DB, id)
				if err != nil {
					writeError(w, Unavailable)
					return
				}
			}
			if !ok {
				writeError(w, InvalidFields)
				return
			}
			previewTheme = choice
			path = "/" + locale
			if target := r.URL.Query().Get("path"); target != "" {
				segments := strings.Split(strings.TrimPrefix(target, "/"), "/")
				if len(target) > 512 || !strings.HasPrefix(target, "/") || len(segments) != 3 ||
					segments[0] != locale || (segments[1] != "pages" && segments[1] != "articles") ||
					strings.ContainsAny(segments[2], "?#\\") {
					writeError(w, InvalidFields)
					return
				}
				path = target
			}
		}
		if resolver, ok := s.options.Domain.(pageResolver); ok {
			var err error
			ctx = s.readerContext(r)
			page, err = resolver.ResolvePage(ctx, path)
			if public && errors.Is(err, sql.ErrNoRows) && !storePath(path) {
				var destination content.PageRoute
				destination, err = s.resolveEditorialRedirect(ctx, resolver, path)
				if err == nil {
					http.Redirect(w, r, destination.URL, http.StatusTemporaryRedirect)
					return
				}
			}
			switch {
			case err == nil:
				status = 200
			case errors.Is(err, content.ErrLocked):
				status = 403
			case errors.Is(err, sql.ErrNoRows):
				status = 404
			default:
				status = 503
			}
		} else if public && status == 200 {
			page = content.PageRoute{Kind: "home", Locale: locale, URL: "/" + locale}
		}
		if public && status == http.StatusOK && page.Kind == "page" && page.URL == "/"+locale &&
			strings.HasPrefix(path, "/"+locale+"/pages/") {
			destination := page.URL
			if r.URL.RawQuery != "" {
				destination += "?" + r.URL.RawQuery
			}
			http.Redirect(w, r, destination, http.StatusTemporaryRedirect)
			return
		}
		page = localizePublicPage(r.Context(), page)
	}
	if pagePreview {
		locale = parts[4]
		domain, ok := s.options.Domain.(*Domain)
		if !ok || domain.Content == nil || domain.Auth == nil {
			writeError(w, NotFound)
			return
		}
		if _, err := domain.Auth.OwnerRequest(r); err != nil {
			domainError(w, err)
			return
		}
		var err error
		if parts[2] == "article-preview" {
			page, err = domain.Content.PreviewArticle(ctx, parts[3], locale, parts[5])
		} else {
			page, err = domain.Content.PreviewPage(ctx, parts[3], locale, parts[5])
		}
		if err != nil {
			domainError(w, err)
			return
		}
		status = 200
	}
	dir := locales.Direction(locale)
	if s.options.Assets == nil {
		writeError(w, Unavailable)
		return
	}
	if (status >= 400 || private || login) && !pagePreview {
		w.Header().Set("X-Robots-Tag", "noindex")
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self' 'nonce-"+nonce+"'; style-src 'self' 'nonce-"+nonce+"'; img-src 'self'; font-src 'self'; connect-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
	if private {
		w.Header().Set("Content-Security-Policy", w.Header().Get("Content-Security-Policy")+"; frame-src 'self'")
	}
	var brandCSS template.CSS
	var boot template.JS
	var favicon string
	var settings siteconfig.Public
	if s.options.SiteConfig != nil {
		var out siteconfig.Public
		var e error
		if preview {
			out, e = s.options.SiteConfig.PublicForTheme(r.Context(), locale, previewTheme)
		} else {
			out, e = s.options.SiteConfig.Public(r.Context(), locale)
		}
		if e != nil {
			writeError(w, Unavailable)
			return
		}
		settings = out
		if page.Kind == "about" && !settings.ProfileEnabled {
			status = http.StatusNotFound
			page = content.PageRoute{Kind: "error", Locale: locale}
		}
		brandCSS = template.CSS(out.Palette.CSS())
		if !public && !preview && !pagePreview {
			encoded, e := json.Marshal(out)
			if e != nil {
				writeError(w, InternalError)
				return
			}
			boot = template.JS(encoded)
		}
		if out.Site.FaviconID != "" {
			favicon = "/media/" + out.Site.FaviconID
		}
	}
	metadata := pageMetadata(page, settings, locale, status)
	canonicalURL := ""
	alternatives := []content.Alternative{}
	if status == 200 && public && page.URL != "" {
		canonicalURL = s.options.Config.BaseURL + page.URL
		for _, a := range page.Alternatives {
			a.URL = s.options.Config.BaseURL + a.URL
			alternatives = append(alternatives, a)
		}
	}
	social := socialMetadata{}
	if status == 200 && public {
		social = s.renderedMeta(r.Context(), page, settings, s.options.Config.BaseURL, metadata.Title)
	}
	head := headData{Locale: locale, Direction: dir, Nonce: nonce, Scripts: s.options.Assets.Manifest.Scripts, Styles: s.options.Assets.Manifest.Styles, BrandCSS: brandCSS, Boot: boot, NoIndex: staffUI, Favicon: favicon, Title: metadata.Title, Description: metadata.Description, Canonical: canonicalURL, Alternatives: alternatives, Social: social}
	if status == http.StatusOK && public && s.syndicationSource() != nil {
		head.Feed = s.options.Config.BaseURL + feedPath(locale)
	}

	if public || preview || pagePreview || status >= 400 {
		head.PrivatePreview = preview || pagePreview
		head.EmbeddedPage = embeddedPage && status == http.StatusOK
		if preview {
			settings.Site.PublicTheme = previewTheme.ID
			settings.Theme = previewTheme
		}
		lockedLesson := status == 403 && page.Kind == "lesson" && page.Content != nil && page.Content.Locked
		if page.Kind == "checkout" {
			w.Header().Set("Referrer-Policy", "no-referrer")
		}
		head.NoIndex = status >= 400 || preview || pagePreview || page.Kind == "checkout" ||
			(page.Content != nil && page.Content.SEO != nil && page.Content.SEO.NoIndex)
		if head.NoIndex && !pagePreview {
			w.Header().Set("X-Robots-Tag", "noindex")
		}
		head.Structured = structuredMetadata(page.Content, head)
		if page.Store != nil && page.Store.Product != nil {
			head.Structured = productMetadata(page.Store.Product, head)
		}
		analyticsPath := s.analyticsPage(ctx, r, page, status, public)
		if analyticsPath != "" {
			head.Analytics = analyticsFooter(r, analyticsPath, settings, locale, s.options.Analytics.Settings().Consent)
		}
		var body []byte
		var ok bool
		if status == 200 || lockedLesson {
			body, ok = s.renderThemed(ctx, r, page, settings, head)
			if !ok {
				status = http.StatusServiceUnavailable
			}
		}
		if !ok {
			key := "public.error"
			if status == http.StatusNotFound {
				key = "foundation.notFound"
			}
			head.Title = pageLabel(settings, key, locale)
			head.Description, head.Canonical, head.Feed, head.Alternatives, head.Social = "", "", "", nil, socialMetadata{}
			head.Structured, head.NoIndex, head.Analytics = "", true, nil
			w.Header().Set("X-Robots-Tag", "noindex")
			body, ok = s.renderThemed(ctx, r, content.PageRoute{Kind: "error", Locale: locale}, settings, head)
			if !ok {
				writeError(w, Unavailable)
				return
			}
		}
		if head.Analytics != nil {
			// A native same-origin form POST needs its Origin header. Browsers
			// can serialize it as "null" under the default no-referrer policy.
			w.Header().Set("Referrer-Policy", "same-origin")
		}
		if status == http.StatusOK && embeddedPage {
			w.Header().Set("X-Frame-Options", "SAMEORIGIN")
			w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'self' 'nonce-"+nonce+"'; img-src 'self'; font-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'")
		}
		w.WriteHeader(status)
		if r.Method != "HEAD" {
			if _, err := w.Write(body); err == nil && status == http.StatusOK && analyticsPath != "" {
				s.options.Analytics.Record(analytics.PageView, analyticsPath, requestPrivacy(r))
			}
		}
		return
	}

	var body bytes.Buffer
	if err := shell.Execute(&body, head); err != nil {
		writeError(w, InternalError)
		return
	}
	w.WriteHeader(status)
	if r.Method != "HEAD" {
		_, _ = w.Write(body.Bytes())
	}
}

// headData feeds the owner shell and server-rendered public document heads.
type headData struct {
	Analytics                            *theme.AnalyticsChoice
	Locale, Direction, Nonce, ColorMode  string
	Scripts, Styles                      []string
	BrandCSS, ExtraCSS, ThemeCSS         template.CSS
	Boot, ReaderLabels, Structured       template.JS
	NoIndex, SitePreview, PrivatePreview bool
	EmbeddedPage, PageCanvas             bool
	Favicon                              string
	Title, Description, Canonical        string
	Feed                                 string
	Alternatives                         []content.Alternative
	Social                               socialMetadata
	PageCode                             content.PageCodeHead
}

func (s *Server) serveAsset(w http.ResponseWriter, r *http.Request) {
	if s.options.Assets == nil {
		writeError(w, NotFound)
		return
	}
	a, ok := s.options.Assets.files[r.URL.Path]
	if !ok {
		writeError(w, NotFound)
		return
	}
	w.Header().Set("Content-Type", a.contentType)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	if strings.HasSuffix(r.URL.Path, ".woff2") {
		// Public build fonts are also used by opaque-origin preview frames.
		w.Header().Set("Access-Control-Allow-Origin", "*")
	}
	// Non-content-addressed files, uploads and Markdown can never reach this map.
	http.ServeContent(w, r, r.URL.Path, a.modified, bytes.NewReader(a.body))
}

// headSource is the single source of the document head: the shell and the
// theme renderer both execute it, so metadata cannot drift between the SPA
// and server-rendered pages.
const headSource = `<meta charset="utf-8">{{if .PageCanvas}}<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'nonce-{{.Nonce}}'; img-src 'self'; font-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'">{{end}}<meta name="csp-nonce" content="{{.Nonce}}"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{.Title}}</title>{{if .NoIndex}}<meta name="robots" content="noindex">{{end}}<meta name="description" content="{{.Description}}"><meta property="og:title" content="{{.Title}}"><meta property="og:description" content="{{.Description}}">{{if .Social.Image}}<meta property="og:type" content="{{.Social.Type}}"><meta property="og:site_name" content="{{.Social.SiteName}}"><meta property="og:image" content="{{.Social.Image}}"><meta property="og:image:alt" content="{{.Social.Alt}}">{{if .Social.Width}}<meta property="og:image:width" content="{{.Social.Width}}"><meta property="og:image:height" content="{{.Social.Height}}">{{end}}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{{.Title}}"><meta name="twitter:description" content="{{.Description}}"><meta name="twitter:image" content="{{.Social.Image}}"><meta name="twitter:image:alt" content="{{.Social.Alt}}">{{end}}{{if .Canonical}}<link rel="canonical" href="{{.Canonical}}"><meta property="og:url" content="{{.Canonical}}">{{end}}{{if .Feed}}<link rel="alternate" type="application/rss+xml" title="RSS" href="{{.Feed}}">{{end}}{{range .Alternatives}}<link rel="alternate" hreflang="{{.Locale}}" href="{{.URL}}">{{end}}{{if not .EmbeddedPage}}<script nonce="{{.Nonce}}">{{if .ColorMode}}document.documentElement.dataset.theme={{.ColorMode}}{{else}}try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}{{end}}</script>{{end}}{{range .Styles}}<link rel="stylesheet" href="{{.}}">{{end}}{{if .BrandCSS}}<style id="initial-brand" nonce="{{.Nonce}}">{{.BrandCSS}}</style>{{end}}{{if .ExtraCSS}}<style nonce="{{.Nonce}}">{{.ExtraCSS}}</style>{{end}}{{if .ThemeCSS}}<style id="builtin-theme" nonce="{{.Nonce}}">{{.ThemeCSS}}</style>{{end}}{{range .PageCode.Meta}}<meta name="{{.Name}}" content="{{.Content}}">{{end}}{{if .PageCode.DesignCSS}}<style id="page-design-css" nonce="{{.Nonce}}">{{.PageCode.DesignCSS}}</style>{{end}}{{if .PageCode.CSS}}<style id="page-custom-css" nonce="{{.Nonce}}">{{.PageCode.CSS}}</style>{{end}}{{if .Favicon}}<link rel="icon" href="{{.Favicon}}">{{end}}{{if .Structured}}<script type="application/ld+json" nonce="{{.Nonce}}">{{.Structured}}</script>{{end}}{{if .Boot}}<script id="public-configuration" type="application/json" nonce="{{.Nonce}}">{{.Boot}}</script>{{end}}{{if .ReaderLabels}}<script id="reader-labels" type="application/json" nonce="{{.Nonce}}">{{.ReaderLabels}}</script>{{end}}{{range .Scripts}}<script defer src="{{.}}" nonce="{{$.Nonce}}"></script>{{end}}`

var shell = template.Must(template.New("shell").Parse(`<!doctype html><html lang="{{.Locale}}" dir="{{.Direction}}"><head>` + headSource + `</head><body><div id="root"></div><noscript lang="en" dir="ltr">JavaScript is required. <span lang="ar" dir="rtl">يتطلب JavaScript.</span> <span lang="fr">JavaScript est nécessaire.</span></noscript></body></html>`))

var pageHead = template.Must(template.New("head").Parse(headSource))
