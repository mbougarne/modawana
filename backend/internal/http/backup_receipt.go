package httpserver

import (
	"github.com/mbougarne/modawana/backend/internal/operations"
	"net/http"
	"time"
)

func (d *Domain) backupReceiptRoute(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != "/api/v1/owner/backup-receipt" {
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
	status, err := operations.ReadBackupStatus(r.Context(), d.Content.DB, time.Now())
	if err != nil {
		domainError(w, err)
	} else {
		writeJSON(w, http.StatusOK, status)
	}
	return true
}
