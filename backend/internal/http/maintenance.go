package httpserver

import (
	"bytes"
	"html/template"
	"net/http"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/locale"
	"github.com/mbougarne/modawana/backend/internal/operations"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

const recoveryChecklistPath = "/api/v1/owner/recovery-checklist"

var maintenancePage = template.Must(template.New("maintenance").Parse(`<!doctype html>
<html lang="{{.Locale}}" dir="{{.Direction}}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>{{.Title}}</title>
<style nonce="{{.Nonce}}">
html{color-scheme:light dark}body{max-inline-size:42rem;margin:clamp(2rem,10vh,8rem) auto;padding-inline:1.25rem;font:1rem/1.6 system-ui,sans-serif}
h1{line-height:1.2}
</style></head>
<body><main><h1>{{.Title}}</h1><p role="status">{{.Message}}</p></main></body>
</html>`))

func writeMaintenance(w http.ResponseWriter, r *http.Request, nonce string) {
	w.Header().Set("Retry-After", "60")
	w.Header().Add("Vary", "Accept")
	w.Header().Add("Vary", "Sec-Fetch-Dest")
	lang := pathLocale(r.URL.Path)
	_, remainder, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/"), "/")
	dest := r.Header.Get("Sec-Fetch-Dest")
	if (r.Method != http.MethodGet && r.Method != http.MethodHead) || !wantsHTML(r) ||
		(dest != "" && dest != "document") || (r.URL.Path != "/" && !locale.Valid(lang)) ||
		remainder == "feed.xml" {
		writeError(w, Unavailable)
		return
	}
	title, lang := localizedPageLabel(siteconfig.Public{}, "maintenance.title", lang)
	data := struct{ Locale, Direction, Nonce, Title, Message string }{
		lang, locale.Direction(lang), nonce,
		title,
		pageLabel(siteconfig.Public{}, "maintenance.message", lang),
	}
	var body bytes.Buffer
	if maintenancePage.Execute(&body, data) != nil {
		writeError(w, Unavailable)
		return
	}
	w.Header().Set("Content-Language", lang)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'")
	w.WriteHeader(http.StatusServiceUnavailable)
	if r.Method == http.MethodGet {
		_, _ = w.Write(body.Bytes())
	}
}

func maintenanceAllowed(r *http.Request) bool {
	p := r.URL.Path
	if strings.HasPrefix(p, "/api/v1/auth/") || p == "/api/v1/session" || strings.HasPrefix(p, "/api/v1/session/") {
		return true
	}
	if strings.HasPrefix(p, "/api/v1/security/") {
		return p != "/api/v1/security/oauth" && (p != "/api/v1/security/publisher-tokens" || r.Method == "GET")
	}
	if r.Method != "GET" && r.Method != "HEAD" {
		return false
	}
	if p == "/healthz" || p == "/admin/login" || p == recoveryChecklistPath || strings.HasPrefix(p, "/assets/") {
		return true
	}
	for _, locale := range locale.Codes() {
		if p == "/"+locale+"/login" || p == "/"+locale+"/admin/login" || p == "/"+locale+"/setup" || p == "/"+locale+"/admin/security" {
			return true
		}
	}
	return false
}

func (d *Domain) recoveryChecklistRoute(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != recoveryChecklistPath {
		return false
	}
	if _, err := d.Auth.OwnerRequest(r); err != nil {
		domainError(w, err)
		return true
	}
	if r.Method != http.MethodGet {
		writeError(w, MethodNotAllowed)
		return true
	}
	active := d.Maintenance != nil && d.Maintenance()
	out, err := operations.ReadRecoveryChecklist(r.Context(), d.Content.DB, active)
	if err != nil {
		domainError(w, err)
	} else {
		writeJSON(w, http.StatusOK, out)
	}
	return true
}
