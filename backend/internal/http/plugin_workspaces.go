package httpserver

import (
	"errors"
	"net/http"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/plugin"
)

const pluginWorkspacesAPI = "/api/v1/plugin-workspaces/"

func (d *Domain) pluginWorkspace(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	if d.Auth == nil {
		writeError(w, Unauthenticated)
		return
	}
	owner, err := d.Auth.OwnerRequest(r)
	if err != nil {
		domainError(w, err)
		return
	}
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, pluginWorkspacesAPI), "/")
	ctx := r.Context()
	switch {
	case len(parts) == 1 && r.Method == http.MethodGet:
		query := r.URL.Query()
		out, err := d.Plugins.WorkspaceList(ctx, parts[0], query.Get("state"), query.Get("after"))
		writeWorkspaceResponse(w, out, err)
	case len(parts) == 2 && r.Method == http.MethodGet:
		out, err := d.Plugins.WorkspaceDetail(ctx, parts[0], parts[1])
		writeWorkspaceResponse(w, out, err)
	case len(parts) == 1 && r.Method == http.MethodPost:
		var in plugin.WorkspaceInput
		if !DecodeJSON(w, r, &in, 16<<10) {
			return
		}
		out, err := d.Plugins.WorkspaceWrite(ctx, owner, parts[0], r.Header.Get("Idempotency-Key"), in, d.Auth.OwnerSessionCheck(r))
		writeWorkspaceResponse(w, out, err)
	case len(parts) <= 2:
		allow := "GET"
		if len(parts) == 1 {
			allow = "GET, POST"
		}
		w.Header().Set("Allow", allow)
		writeError(w, MethodNotAllowed)
	default:
		writeError(w, NotFound)
	}
}

func writeWorkspaceResponse(w http.ResponseWriter, out any, err error) {
	switch {
	case err == nil:
		writeJSON(w, http.StatusOK, out)
	case errors.Is(err, plugin.ErrWorkspaceReplay):
		writeError(w, IdempotencyConflict)
	case errors.Is(err, plugin.ErrQuota):
		writeError(w, RateLimited)
	default:
		pluginError(w, err)
	}
}
