package httpserver

import (
	"net/http"

	"github.com/mbougarne/modawana/backend/internal/resource"
)

func (d *Domain) referenceRoutes(w http.ResponseWriter, r *http.Request) bool {
	usage := r.URL.Path == "/api/v1/owner/resource-usage"
	if !usage && r.URL.Path != "/api/v1/owner/references" {
		return false
	}
	w.Header().Set("X-Reference-Search-Version", "2")
	if _, err := d.Auth.OwnerRequest(r); err != nil {
		domainError(w, err)
		return true
	}
	if r.Method != "GET" {
		writeError(w, MethodNotAllowed)
		return true
	}
	q := r.URL.Query()
	if usage {
		out, err := d.Content.ResourceUsageReport(r.Context(), resource.Reference{
			Kind: q.Get("kind"), Key: q.Get("key"), Fallback: q.Get("fallback_locale"),
		}, q.Get("cursor"))
		if err != nil {
			domainError(w, err)
		} else {
			writeJSON(w, 200, out)
		}
		return true
	}
	out, err := d.Content.ReferenceChoices(r.Context(), q.Get("locale"), q.Get("kind"), q.Get("q"), q.Get("collection_key"), q["exclude_key"]...)
	if err != nil {
		domainError(w, err)
	} else {
		writeJSON(w, 200, out)
	}
	return true
}
