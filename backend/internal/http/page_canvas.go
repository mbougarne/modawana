package httpserver

import (
	"encoding/hex"
	"html/template"
	"net/http"

	"github.com/mbougarne/modawana/backend/internal/content"
	locales "github.com/mbougarne/modawana/backend/internal/locale"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

func (s *Server) pageCanvas(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		writeError(w, MethodNotAllowed)
		return
	}
	domain, ok := s.options.Domain.(*Domain)
	if !ok || domain.Auth == nil || domain.Content == nil {
		writeError(w, NotFound)
		return
	}
	if _, err := domain.Auth.OwnerRequest(r); err != nil {
		domainError(w, err)
		return
	}
	if s.options.Assets == nil {
		writeError(w, Unavailable)
		return
	}
	// The srcdoc frame inherits the containing editor's policy. Its trusted
	// theme styles use the editor's style nonce; the frame allows no scripts.
	nonce := r.Header.Get("X-Preview-Style-Nonce")
	if _, err := hex.DecodeString(nonce); len(nonce) != 32 || err != nil {
		writeError(w, BadRequest)
		return
	}
	var in content.PageCanvasInput
	if !DecodeJSON(w, r, &in, content.MaxPageBlockBytes+content.MaxBody) {
		return
	}
	ctx := r.Context()
	page, err := domain.Content.PreviewPageCanvas(ctx, in)
	if err != nil {
		domainError(w, err)
		return
	}
	var settings siteconfig.Public
	var brandCSS template.CSS
	if s.options.SiteConfig != nil {
		settings, err = s.options.SiteConfig.Public(ctx, page.Locale)
		if err != nil {
			writeError(w, Unavailable)
			return
		}
		brandCSS = template.CSS(settings.Palette.CSS())
	}
	head := headData{
		Locale: page.Locale, Direction: locales.Direction(page.Locale), Nonce: nonce,
		Styles: s.options.Assets.Manifest.Styles, BrandCSS: brandCSS,
		Title: page.Title, NoIndex: true, PrivatePreview: true, EmbeddedPage: true, PageCanvas: true,
	}
	body, ok := s.renderThemed(ctx, r, page, settings, head)
	if !ok {
		writeError(w, Unavailable)
		return
	}
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	writeJSON(w, http.StatusOK, struct {
		HTML       string   `json:"html"`
		CodeIssues []string `json:"code_issues,omitempty"`
	}{string(body), page.Content.CanvasCodeIssues()})
}
