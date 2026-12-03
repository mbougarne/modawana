package httpserver

import (
	"errors"
	"net/http"

	"github.com/mbougarne/modawana/backend/internal/publisher"
)

func (d *Domain) lessonDeliveries(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	if d.Auth == nil {
		writeError(w, Unauthenticated)
		return
	}
	if _, err := d.Auth.OwnerRequest(r); err != nil {
		domainError(w, err)
		return
	}
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		writeError(w, MethodNotAllowed)
		return
	}
	page, err := publisher.LessonReceipts(r.Context(), d.LessonStateDir, d.Auth.Config.BaseURL, r.URL.Query().Get("cursor"))
	switch {
	case errors.Is(err, publisher.ErrReceiptCursor):
		writeError(w, InvalidFields)
	case err != nil:
		writeError(w, Unavailable)
	default:
		writeJSON(w, http.StatusOK, page)
	}
}
