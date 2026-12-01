package httpserver

import (
	"errors"
	"net/http"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/theme"
)

const themeVariantsAPI = "/api/v1/settings/theme-variants"

func (d *Domain) themeVariantRoutes(w http.ResponseWriter, r *http.Request) bool {
	path := r.URL.Path
	if path != themeVariantsAPI && !strings.HasPrefix(path, themeVariantsAPI+"/") {
		return false
	}
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	if d.Auth == nil {
		writeError(w, Unauthenticated)
		return true
	}
	if _, err := d.Auth.OwnerRequest(r); err != nil {
		domainError(w, err)
		return true
	}
	service := d.SiteConfig.Themes
	if service == nil {
		writeError(w, Unavailable)
		return true
	}
	ctx := r.Context()
	switch {
	case path == themeVariantsAPI && r.Method == http.MethodGet:
		rows, err := service.Variants(ctx, d.SiteConfig.DB)
		if err != nil {
			domainError(w, err)
		} else {
			writeJSON(w, http.StatusOK, map[string]any{"items": rows})
		}
	case path == themeVariantsAPI && r.Method == http.MethodPost:
		var definition theme.VariantDefinition
		if !DecodeJSON(w, r, &definition, 8192) {
			return true
		}
		variant, err := service.CreateVariant(ctx, definition)
		switch {
		case errors.Is(err, theme.ErrVariant):
			writeError(w, InvalidFields)
		case errors.Is(err, theme.ErrVariantBase):
			writeError(w, RevisionConflict)
		case err != nil:
			domainError(w, err)
		default:
			writeJSON(w, http.StatusCreated, variant)
		}
	case r.Method == http.MethodGet && strings.HasSuffix(path, "/export"):
		id := strings.TrimSuffix(strings.TrimPrefix(path, themeVariantsAPI+"/"), "/export")
		definition, err := service.ExportVariant(ctx, id)
		if err != nil {
			domainError(w, err)
		} else {
			w.Header().Set("Content-Disposition", `attachment; filename="theme-variant.json"`)
			writeJSON(w, http.StatusOK, definition)
		}
	default:
		writeError(w, MethodNotAllowed)
	}
	return true
}
