package httpserver

import (
	"bytes"
	"database/sql"
	"errors"
	"html/template"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/content"
	locales "github.com/mbougarne/modawana/backend/internal/locale"
	"github.com/mbougarne/modawana/backend/internal/sitecandidate"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"golang.org/x/net/html"
)

const siteCandidateAPI = "/api/v1/owner/site-candidates"

func (d *Domain) siteCandidateRoutes(w http.ResponseWriter, r *http.Request) bool {
	path := r.URL.Path
	if path != siteCandidateAPI && !strings.HasPrefix(path, siteCandidateAPI+"/") {
		return false
	}
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	owner, err := d.Auth.OwnerRequest(r)
	if err != nil {
		domainError(w, err)
		return true
	}
	service := sitecandidate.Service{Config: d.SiteConfig, Content: d.Content}
	tail := strings.Split(strings.TrimPrefix(path, siteCandidateAPI+"/"), "/")
	var candidate sitecandidate.Candidate
	status := http.StatusOK
	switch {
	case path == siteCandidateAPI && r.Method == http.MethodPost:
		var input sitecandidate.Input
		if !DecodeJSON(w, r, &input, 1<<20) {
			return true
		}
		candidate, err = service.Create(r.Context(), owner, input)
		status = http.StatusCreated
	case path != siteCandidateAPI && len(tail) == 1 && r.Method == http.MethodGet:
		candidate, err = service.Get(r.Context(), owner, tail[0])
	case len(tail) == 2 && tail[1] == "apply" && r.Method == http.MethodPost:
		var input struct {
			Confirmed bool `json:"confirm_reviews"`
		}
		if !DecodeJSON(w, r, &input, 4096) {
			return true
		}
		candidate, err = service.Apply(r.Context(), owner, tail[0], input.Confirmed)
	default:
		err = sql.ErrNoRows
	}
	if err != nil {
		domainError(w, err)
	} else {
		writeJSON(w, status, candidate)
	}
	return true
}

type previewPaths struct {
	prefix, viewport, workbench string
	theme, color                string
}

func (p previewPaths) wrap(viewport string, framed bool, target string) string {
	path := p.prefix + "/" + viewport
	if framed {
		path += "/frame"
	}
	if p.theme != "" {
		path += "/compare/" + p.theme + "/" + p.color
	}
	return path + target
}

var sitePreviewShell = template.Must(template.New("site-preview-shell").Parse(`<!doctype html>
<html lang="{{.Locale}}" dir="{{.Direction}}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{{.Title}}</title>
<style nonce="{{.Nonce}}">html,body{height:100%;margin:0;background:#e7ebf0}body{display:flex;justify-content:center}iframe{display:block;border:0;width:100%;height:100%;background:white}iframe.phone{max-width:390px}</style>
</head><body><iframe class="{{.Viewport}}" title="{{.Title}}" src="{{.Frame}}" sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"></iframe></body></html>`))

var sitePreviewBanner = template.Must(template.New("site-preview-banner").Parse(`
<aside class="site-preview-banner" aria-label="{{.Title}}">
<style nonce="{{.Nonce}}">.site-preview-banner{box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:.35rem .9rem;padding:.55rem 1rem;background:#132237;color:#fff;font:600 .875rem/1.4 system-ui,sans-serif}.site-preview-banner a{color:#fff;text-decoration:underline}.site-preview-banner a[aria-current="true"]{font-weight:800;text-decoration-thickness:.17em}.site-preview-banner a:focus-visible{outline:2px solid #fff;outline-offset:3px}</style>
<strong>{{.Title}}</strong>
<a href="{{.Desktop}}" target="_top"{{if eq .Active "desktop"}} aria-current="true"{{end}}>{{.DesktopLabel}}</a>
<a href="{{.Phone}}" target="_top"{{if eq .Active "phone"}} aria-current="true"{{end}}>{{.PhoneLabel}}</a>
<a href="{{.Review}}" target="_top">{{.ReviewLabel}}</a>
{{if .Themes}}<details><summary>{{.SwitchLabel}}</summary><ul>{{range .Themes}}<li><a href="{{.URL}}"{{if .Current}} aria-current="true"{{end}}>{{.Label}}</a></li>{{end}}</ul></details>
{{range .Colors}}<a href="{{.URL}}"{{if .Current}} aria-current="true"{{end}}>{{.Label}}</a>{{end}}{{end}}
</aside>`))

func (s *Server) sitePreview(w http.ResponseWriter, r *http.Request, nonce string, parts []string) {
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	w.Header().Set("Cache-Control", "private, no-store")
	domain, ok := s.options.Domain.(*Domain)
	if !ok || domain.Auth == nil || domain.Content == nil || domain.SiteConfig == nil || s.options.Assets == nil {
		writeError(w, NotFound)
		return
	}
	owner, err := domain.Auth.OwnerRequest(r)
	if err != nil {
		domainError(w, err)
		return
	}
	if len(parts) < 6 || (parts[4] != "desktop" && parts[4] != "phone") {
		writeError(w, NotFound)
		return
	}
	editorLocale, id, viewport := parts[0], parts[3], parts[4]
	framed := parts[5] == "frame"
	start := 5
	if framed {
		start++
	}
	choice, color := "", ""
	if len(parts) > start && parts[start] == "compare" {
		if len(parts) <= start+3 || (parts[start+2] != "light" && parts[start+2] != "dark") {
			writeError(w, NotFound)
			return
		}
		choice, color = parts[start+1], parts[start+2]
		if choice == "" {
			writeError(w, NotFound)
			return
		}
		start += 3
	}
	if len(parts) <= start || !pageLocale(parts[start]) {
		writeError(w, NotFound)
		return
	}
	path := "/" + strings.Join(parts[start:], "/")
	locale := parts[start]
	u := url.URL{Path: path, RawQuery: r.URL.RawQuery}
	target := u.RequestURI()
	paths := previewPaths{
		prefix:    "/" + editorLocale + "/admin/site-preview/" + id,
		viewport:  viewport,
		theme:     choice,
		color:     color,
		workbench: "/" + editorLocale + "/admin/site-preview?candidate=" + id,
	}
	service := sitecandidate.Service{Config: domain.SiteConfig, Content: domain.Content}
	ctx, candidate, site, err := service.Open(r.Context(), owner, id, choice)
	if err != nil {
		domainError(w, err)
		return
	}
	r, ok = s.withPublicLocales(w, r.WithContext(ctx))
	if !ok {
		return
	}
	ctx = r.Context()
	if !visibleLocale(ctx, locale) {
		writeError(w, NotFound)
		return
	}
	title := pageLabel(siteconfig.Public{}, "sitePreview.banner", locale)
	if choice != "" {
		params := url.Values{"comparison": {id}, "theme": {choice}, "viewport": {viewport}, "color": {color}, "path": {target}}
		paths.workbench = "/" + editorLocale + "/admin/themes?" + params.Encode()
		title = pageLabel(siteconfig.Public{}, "themeCompare.private", locale)
	}
	if !framed {
		var body bytes.Buffer
		err = sitePreviewShell.Execute(&body, struct {
			Locale, Direction, Nonce, Title, Viewport, Frame string
		}{locale, locales.Direction(locale), nonce, title, viewport, paths.wrap(viewport, true, target)})
		if err != nil {
			writeError(w, Unavailable)
			return
		}
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-src 'self'; style-src 'nonce-"+nonce+"'; frame-ancestors 'none'; base-uri 'none'")
		writeSitePreviewHTML(w, r, http.StatusOK, body.Bytes())
		return
	}
	selected := false
	var page content.PageRoute
	for _, item := range candidate.Selections {
		if item.Path(site) == u.EscapedPath() {
			page, err = domain.Content.PreviewSiteRevision(ctx, item, site)
			selected = true
			if err == nil {
				for _, variant := range candidate.Selections {
					if variant.Key == item.Key && variant.Locale != item.Locale {
						page.Alternatives = append(page.Alternatives, content.Alternative{Locale: variant.Locale, URL: variant.Path(site)})
					}
				}
			}
			break
		}
	}
	if !selected {
		page, err = domain.ResolvePage(ctx, path)
		if errors.Is(err, sql.ErrNoRows) && !storePath(path) {
			var redirect content.PageRoute
			redirect, err = s.resolveEditorialRedirect(ctx, domain, path)
			if err == nil {
				http.Redirect(w, r, paths.wrap(viewport, true, redirect.URL), http.StatusTemporaryRedirect)
				return
			}
		}
	}
	settings, settingsErr := domain.SiteConfig.Public(ctx, locale)
	if settingsErr != nil {
		domainError(w, settingsErr)
		return
	}
	status := http.StatusOK
	checkout := page.Kind == "checkout"
	switch {
	case checkout:
		page = content.PageRoute{Kind: "error", Locale: locale, Title: pageLabel(settings, "sitePreview.checkoutDisabled", locale)}
	case errors.Is(err, content.ErrLocked):
		status = http.StatusForbidden
	case errors.Is(err, sql.ErrNoRows):
		status = http.StatusNotFound
		page = content.PageRoute{Kind: "error", Locale: locale, Title: pageLabel(settings, "foundation.notFound", locale)}
	case err == nil && page.Kind == "about" && !settings.ProfileEnabled:
		status = http.StatusNotFound
		page = content.PageRoute{Kind: "error", Locale: locale, Title: pageLabel(settings, "foundation.notFound", locale)}
	case err != nil:
		domainError(w, err)
		return
	}
	page = localizePublicPage(ctx, page)
	if page.Store != nil {
		data := *page.Store
		data.CheckoutEnabled = false
		page.Store = &data
	}
	metadata := pageMetadata(page, settings, locale, status)
	if checkout {
		metadata.Title = page.Title
	}
	head := headData{Locale: locale, Direction: locales.Direction(locale), Nonce: nonce, NoIndex: true, SitePreview: true, ColorMode: color,
		Styles: s.options.Assets.Manifest.Styles, BrandCSS: template.CSS(settings.Palette.CSS()), Title: metadata.Title, Description: metadata.Description}
	if settings.Site.FaviconID != "" {
		head.Favicon = "/media/" + settings.Site.FaviconID
	}
	rendered, ok := s.renderThemed(ctx, r, page, settings, head)
	if !ok {
		writeError(w, Unavailable)
		return
	}
	var banner bytes.Buffer
	bannerData := previewBannerData{
		Nonce: nonce, Title: title, Active: viewport, Desktop: paths.wrap("desktop", false, target),
		Phone: paths.wrap("phone", false, target), Review: paths.workbench,
		DesktopLabel: pageLabel(settings, "sitePreview.desktop", locale), PhoneLabel: pageLabel(settings, "sitePreview.phone", locale),
		ReviewLabel: pageLabel(settings, "sitePreview.review", locale),
	}
	if choice != "" {
		bannerData.ReviewLabel = pageLabel(settings, "themeCompare.back", locale)
		bannerData.SwitchLabel = pageLabel(settings, "themeCompare.switch", locale)
		for _, entry := range candidate.CompareThemes {
			name := entry.Name
			if name == "" {
				name = pageLabel(settings, "publicTheme."+entry.ID, locale)
			}
			swap := paths
			swap.theme = entry.ID
			bannerData.Themes = append(bannerData.Themes, previewBannerLink{name, swap.wrap(viewport, true, target), entry.ID == choice})
		}
		for _, mode := range []string{"light", "dark"} {
			swap := paths
			swap.color = mode
			bannerData.Colors = append(bannerData.Colors, previewBannerLink{pageLabel(settings, "config."+mode, locale), swap.wrap(viewport, true, target), mode == color})
		}
	}
	err = sitePreviewBanner.Execute(&banner, bannerData)
	if err != nil {
		writeError(w, Unavailable)
		return
	}
	base, err := url.Parse(s.options.Config.BaseURL)
	if err != nil {
		writeError(w, Unavailable)
		return
	}
	current := base.ResolveReference(&u)
	rendered, err = previewNavigation(rendered, banner.Bytes(), current, paths, publicLocales(ctx)[0])
	if err != nil {
		writeError(w, Unavailable)
		return
	}
	w.Header().Set("X-Frame-Options", "SAMEORIGIN")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self' 'nonce-"+nonce+"'; style-src 'self' 'nonce-"+nonce+"'; img-src 'self'; font-src 'self'; media-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'")
	writeSitePreviewHTML(w, r, status, rendered)
}

type previewBannerData struct {
	Nonce, Title, Active, Desktop, Phone, Review, DesktopLabel, PhoneLabel, ReviewLabel, SwitchLabel string
	Themes, Colors                                                                                   []previewBannerLink
}

type previewBannerLink struct {
	Label, URL string
	Current    bool
}

func writeSitePreviewHTML(w http.ResponseWriter, r *http.Request, status int, body []byte) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		_, _ = w.Write(body)
	}
}

func previewNavigation(document, banner []byte, current *url.URL, paths previewPaths, defaultLocale string) ([]byte, error) {
	tokens := html.NewTokenizer(bytes.NewReader(document))
	var out bytes.Buffer
	for {
		switch tokens.Next() {
		case html.ErrorToken:
			if err := tokens.Err(); err != io.EOF {
				return nil, err
			}
			return out.Bytes(), nil
		case html.StartTagToken:
			// Tokenizing an attribute decodes it in place. Preserve the raw
			// markup before inspecting tags that do not need rewriting.
			offset := out.Len()
			out.Write(tokens.Raw())
			tag := tokens.Token()
			switch tag.Data {
			case "body":
				out.Write(banner)
			case "a", "form":
				if rewritePreviewTag(&tag, current, paths, defaultLocale) {
					out.Truncate(offset)
					out.WriteString(tag.String())
				}
			}
			continue
		}
		out.Write(tokens.Raw())
	}
}

func rewritePreviewTag(tag *html.Token, current *url.URL, paths previewPaths, defaultLocale string) bool {
	attr := "href"
	if tag.Data == "form" {
		attr = "action"
		for _, a := range tag.Attr {
			if a.Key == "method" && !strings.EqualFold(a.Val, "get") {
				// The renderer disables the fieldset. Keep the action inside the
				// GET-only preview boundary even if a browser submits the form.
				for i := range tag.Attr {
					if tag.Attr[i].Key == "action" {
						tag.Attr[i].Val = paths.wrap(paths.viewport, true, current.EscapedPath())
					}
				}
				return true
			}
		}
	}
	for i, a := range tag.Attr {
		if a.Key != attr || a.Val == "" || strings.HasPrefix(a.Val, "#") {
			continue
		}
		link, err := url.Parse(a.Val)
		if err != nil {
			continue
		}
		dest := current.ResolveReference(link)
		if dest.Host == current.Host && dest.Scheme == current.Scheme {
			if dest.Path == "/" {
				dest.Path, dest.RawPath = "/"+defaultLocale, ""
			}
			_, section, _ := strings.Cut(strings.TrimPrefix(dest.Path, "/"), "/")
			first, _, _ := strings.Cut(section, "/")
			if pageLocale(pathLocale(dest.Path)) && first != "login" && first != "admin" && first != "staff" {
				dest.Host, dest.Scheme, dest.User = "", "", nil
				tag.Attr[i].Val = paths.wrap(paths.viewport, true, dest.String())
				for j := range tag.Attr {
					if tag.Attr[j].Key == "target" {
						tag.Attr[j].Val = "_self"
					}
				}
				return true
			}
		}
		if tag.Data == "a" {
			for j := range tag.Attr {
				if tag.Attr[j].Key == "target" {
					tag.Attr[j].Val = "_blank"
					return true
				}
			}
			tag.Attr = append(tag.Attr, html.Attribute{Key: "target", Val: "_blank"}, html.Attribute{Key: "rel", Val: "noopener noreferrer"})
			return true
		}
	}
	return false
}
