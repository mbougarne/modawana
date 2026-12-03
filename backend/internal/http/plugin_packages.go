package httpserver

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/mbougarne/modawana/backend/internal/catalog"
	"github.com/mbougarne/modawana/backend/internal/plugin"
)

const pluginPackagesAPI = "/api/v1/plugin-packages/"
const pluginRequestsAPI = "/api/v1/plugin-requests"

func (d *Domain) pluginPackage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	if d.Auth == nil {
		writeError(w, Unauthenticated)
		return
	}
	if _, err := d.Auth.OwnerRequest(r); err != nil {
		domainError(w, err)
		return
	}
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, pluginPackagesAPI), "/")
	if r.Method == http.MethodGet && len(parts) == 2 && parts[0] == "local" {
		d.localPluginPackage(w, r, parts[1])
		return
	}
	media := len(parts) == 6 && parts[4] == "media"
	details := len(parts) == 4 && r.Method == http.MethodGet
	image := media && (r.Method == http.MethodGet || r.Method == http.MethodHead)
	requesting := len(parts) == 5 && parts[4] == "request" && r.Method == http.MethodPost
	if (!details && !image && !requesting) || parts[0] != "catalog" {
		writeError(w, NotFound)
		return
	}
	version, ok := strings.CutPrefix(parts[2], "v-")
	if !ok {
		writeError(w, NotFound)
		return
	}
	if requesting {
		if !DecodeJSON(w, r, &struct{}{}, 1024) {
			return
		}
		// An exact replay can return the request even if the catalog since expired.
		previous, err := d.Plugins.RequestForPackage(r.Context(), parts[1], version, parts[3])
		if err == nil {
			writeJSON(w, http.StatusOK, previous)
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			pluginError(w, err)
			return
		}
	}
	release, ok := catalog.PluginPackage(d.PluginCatalogRoot, parts[1], version, parts[3], time.Now())
	if !ok {
		writeError(w, NotFound)
		return
	}
	if requesting {
		if !release.Compatible {
			writeError(w, InvalidFields)
			return
		}
		out, err := d.Plugins.QueueInstallRequest(r.Context(), release.ID, release.Version, release.SHA256)
		if err != nil {
			pluginError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	if details {
		out := map[string]any{"catalog": release}
		item, err := d.Plugins.RequestForPackage(r.Context(), release.ID, release.Version, release.SHA256)
		if err == nil {
			out["install_request"] = item
		} else if !errors.Is(err, sql.ErrNoRows) {
			pluginError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
		return
	}
	data, err := release.ExampleImage(d.PluginCatalogRoot, parts[5])
	if err != nil {
		writeError(w, NotFound)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	http.ServeContent(w, r, parts[5], time.Time{}, bytes.NewReader(data))
}

func (d *Domain) pluginInstallRequests(w http.ResponseWriter, r *http.Request) {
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
	items, err := d.Plugins.InstallRequests(r.Context())
	if err != nil {
		pluginError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (d *Domain) localPluginPackage(w http.ResponseWriter, r *http.Request, slug string) {
	status, err := d.Plugins.Status(r.Context(), slug)
	if err != nil {
		pluginError(w, err)
		return
	}
	var manifest plugin.Manifest
	raw := status.Manifest
	if len(raw) == 0 {
		raw = status.NextManifest
	}
	var permissions *[]string
	if json.Unmarshal(raw, &manifest) == nil {
		known := append([]string{}, manifest.Capabilities...)
		permissions = &known
	}
	local := struct {
		ID          string    `json:"id"`
		Name        string    `json:"name"`
		Version     string    `json:"version,omitempty"`
		APIVersion  int       `json:"api_version,omitempty"`
		State       string    `json:"state"`
		Description string    `json:"description,omitempty"`
		Permissions *[]string `json:"permissions,omitempty"`
		Running     bool      `json:"running"`
		Workspace   bool      `json:"workspace,omitempty"`
		HostAPI     int       `json:"host_api_version"`
	}{status.Slug, status.Name, status.Version, status.APIVersion, status.State, manifest.Description,
		permissions, status.Running, status.Running && manifest.Workspace != nil, plugin.HostAPIVersion}
	writeJSON(w, http.StatusOK, map[string]any{"local": local})
}
