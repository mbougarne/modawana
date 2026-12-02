package httpserver

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/mbougarne/modawana/backend/internal/catalog"
	"github.com/mbougarne/modawana/backend/internal/plugin"
)

const pluginPackagesAPI = "/api/v1/plugin-packages/"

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
	if (r.Method != http.MethodGet && !(media && r.Method == http.MethodHead)) ||
		(len(parts) != 4 && !media) || parts[0] != "catalog" {
		writeError(w, NotFound)
		return
	}
	version, ok := strings.CutPrefix(parts[2], "v-")
	if !ok {
		writeError(w, NotFound)
		return
	}
	release, ok := catalog.PluginPackage(d.PluginCatalogRoot, parts[1], version, parts[3], time.Now())
	if !ok {
		writeError(w, NotFound)
		return
	}
	if !media {
		writeJSON(w, http.StatusOK, map[string]any{"catalog": release})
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
		HostAPI     int       `json:"host_api_version"`
	}{status.Slug, status.Name, status.Version, status.APIVersion, status.State, manifest.Description,
		permissions, status.Running, plugin.HostAPIVersion}
	writeJSON(w, http.StatusOK, map[string]any{"local": local})
}
