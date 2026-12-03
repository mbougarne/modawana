package httpserver

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

func TestThemePackApprovalPreviewSelectionAndFallback(t *testing.T) {
	ctx := t.Context()
	content, owner := newThemeContent(t)
	root := t.TempDir()
	packs := &theme.Service{DB: content.DB, DataRoot: root}
	settings := &siteconfig.Service{DB: content.DB, Files: content.Files, Themes: packs}
	assets, err := LoadAssets(buildThemeFixture(t, true))
	if err != nil {
		t.Fatal(err)
	}
	h := New(Options{Assets: assets, Auth: themePreviewOwner{}, SiteConfig: settings, Domain: &Domain{SiteConfig: settings, Content: content}})
	id := "pack-review"
	filename := filepath.Join(root, theme.PackPath(id))
	if err := os.MkdirAll(filepath.Dir(filename), 0700); err != nil {
		t.Fatal(err)
	}
	var pngBytes bytes.Buffer
	if err := png.Encode(&pngBytes, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	writePack := func(name string) {
		t.Helper()
		manifest := map[string]any{
			"api_version": 1, "name": name,
			"layout": `{{template "banner" .}}{{template "header" .}}{{template "content" .}}{{template "footer" .}}`,
			"css":    ".vb-title { letter-spacing: 0.02em; }", "banner_png": pngBytes.Bytes(),
		}
		if name == "Edited" {
			manifest = map[string]any{
				"api_version": 2, "name": name,
				"layouts": map[string]any{"home": map[string]any{
					"slots": []string{"header", "content", "banner", "footer"}, "banner": "hero.png",
				}},
				"tokens": map[string]string{"content_width": "wide"},
				"assets": map[string][]byte{"hero.png": pngBytes.Bytes()},
			}
		}
		if name == "Slideshow" {
			manifest = map[string]any{
				"api_version": 3, "name": name,
				"layouts":        map[string]any{"home": map[string]any{"slots": []string{"header", "content", "footer"}}},
				"assets":         map[string][]byte{"hero.png": pngBytes.Bytes(), "next.png": pngBytes.Bytes()},
				"home_slideshow": []string{"hero.png", "next.png"},
			}
		}
		raw, err := json.Marshal(manifest)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filename, raw, 0600); err != nil {
			t.Fatal(err)
		}
	}
	list := func(state string) theme.Status {
		t.Helper()
		items, err := packs.List(ctx)
		if err != nil || len(items) != 1 || items[0].State != state {
			t.Fatal(items, err)
		}
		return items[0]
	}
	writePack("Editorial")
	candidate := list("available")
	noAuth := get(t, h, http.MethodGet, packAPI)
	if noAuth.Code != http.StatusUnauthorized || strings.Contains(noAuth.Body.String(), "Editorial") {
		t.Fatal("owner catalog disclosed", noAuth.Code)
	}
	input, err := settings.Get(ctx, "site")
	if err != nil {
		t.Fatal(err)
	}
	var snapshot siteconfig.Site
	if err := json.Unmarshal(input.Snapshot, &snapshot); err != nil {
		t.Fatal(err)
	}
	snapshot.PublicTheme = id
	publish := func() error {
		t.Helper()
		b, err := json.Marshal(snapshot)
		if err != nil {
			t.Fatal(err)
		}
		_, err = settings.Apply(ctx, owner, "site", siteconfig.Input{ExpectedVersion: &input.Version, Snapshot: b})
		return err
	}
	if err := publish(); err == nil {
		t.Fatal("accepted unapproved theme")
	}
	check := func(*sql.Tx) error { return nil }
	denied := errors.New("fresh session required")
	if _, err := packs.Approve(ctx, id, candidate.CandidateChecksum, "", func(*sql.Tx) error { return denied }); !errors.Is(err, denied) {
		t.Fatal("approval ignored session recheck", err)
	}
	if _, err := packs.Approve(ctx, id, strings.Repeat("0", 64), "", check); !errors.Is(err, theme.ErrPackChanged) {
		t.Fatal("stale candidate accepted", err)
	}
	approved, err := packs.Approve(ctx, id, candidate.CandidateChecksum, "", check)
	if err != nil {
		t.Fatal(err)
	}
	list("installed")
	if _, err := packs.Approve(ctx, id, approved.Checksum, "", check); !errors.Is(err, db.ErrVersionConflict) {
		t.Fatal("stale approval revision accepted", err)
	}
	pack, err := packs.ApprovedPack(ctx, packs.DB, id)
	if err != nil {
		t.Fatal(err)
	}
	previewPath := "/ar/admin/settings/theme-preview?theme=" + id
	previewRequest := func() *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, previewPath, nil)
		r.Header.Set("Accept", "text/html")
		r.Header.Set("X-Test-Owner", "yes")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	preview := previewRequest()
	if preview.Code != 200 || preview.Header().Get("X-Robots-Tag") != "noindex" ||
		!strings.Contains(preview.Body.String(), `dir="rtl"`) || !strings.Contains(preview.Body.String(), pack.BannerURL) {
		t.Fatal("owner preview failed", preview.Code)
	}
	if w := get(t, h, http.MethodGet, "/en?theme="+id); !strings.Contains(w.Body.String(), `data-public-theme="classic"`) {
		t.Fatal("request query overrode the active theme")
	}
	if err := publish(); err != nil {
		t.Fatal(err)
	}
	page := get(t, h, http.MethodGet, "/fr")
	body := page.Body.String()
	if page.Code != 200 || !strings.Contains(body, `data-public-theme="`+id+`"`) ||
		!strings.Contains(body, `[data-public-theme='`+id+`'] .vb-title`) ||
		strings.Index(body, pack.BannerURL) < 0 || strings.Index(body, pack.BannerURL) > strings.Index(body, "<header") {
		t.Fatal("approved pack layout or styles missing", page.Code)
	}
	if w := get(t, h, http.MethodGet, pack.BannerURL); w.Code != 200 ||
		w.Header().Get("Content-Type") != "image/png" || !bytes.Equal(w.Body.Bytes(), pngBytes.Bytes()) {
		t.Fatal("approved image is unavailable", w.Code)
	}
	writePack("Edited")
	update := list("changed")
	if w := get(t, h, http.MethodGet, pack.BannerURL); w.Code != 404 {
		t.Fatal("served image from changed files")
	}
	if w := get(t, h, http.MethodGet, "/ar"); w.Code != 200 || !strings.Contains(w.Body.String(), `data-public-theme="classic"`) {
		t.Fatal("failed to fall back after file changes")
	}
	if w := previewRequest(); w.Code != 422 {
		t.Fatal("preview rendered an unapproved update", w.Code)
	}
	reapproved, err := packs.Approve(ctx, id, update.CandidateChecksum, approved.Revision, check)
	if err != nil {
		t.Fatal(err)
	}
	hero := "/theme-assets/" + id + "/" + reapproved.Checksum + "/hero.png"
	if w := get(t, h, http.MethodGet, "/ar"); w.Code != 200 ||
		!strings.Contains(w.Body.String(), `data-public-theme="`+id+`"`) || !strings.Contains(w.Body.String(), hero) ||
		!strings.Contains(w.Body.String(), "max-inline-size:88rem") {
		t.Fatal("the approved API 2 update did not resume the applied theme", w.Code)
	}
	if w := previewRequest(); w.Code != 200 || !strings.Contains(w.Body.String(), hero) {
		t.Fatal("updated preview missed the versioned home asset", w.Code)
	}
	if w := get(t, h, http.MethodGet, hero); w.Code != 200 || !bytes.Equal(w.Body.Bytes(), pngBytes.Bytes()) {
		t.Fatal("approved API 2 asset is unavailable", w.Code)
	}
	writePack("Slideshow")
	slider := list("changed")
	reapproved, err = packs.Approve(ctx, id, slider.CandidateChecksum, reapproved.Revision, check)
	if err != nil || !list("installed").HomeSlideshow {
		t.Fatal("approved theme did not contribute a slideshow setting", err)
	}
	if body := get(t, h, http.MethodGet, "/en").Body.String(); strings.Contains(body, `id="theme-slide-1"`) {
		t.Fatal("slideshow displayed before the owner enabled it")
	}
	input, err = settings.Get(ctx, "site")
	if err != nil {
		t.Fatal(err)
	}
	snapshot.ThemeSlideshow = map[string]bool{id: true}
	if err := publish(); err != nil {
		t.Fatal(err)
	}
	if body := get(t, h, http.MethodGet, "/en").Body.String(); !strings.Contains(body, `id="theme-slide-1"`) ||
		!strings.Contains(body, "/theme-assets/"+id+"/"+reapproved.Checksum+"/next.png") {
		t.Fatal("the published home did not render the pack's pinned slides")
	}
	previewPath += "&path=/ar/admin/settings"
	if w := previewRequest(); w.Code != 422 {
		t.Fatal("preview accepted a reserved route", w.Code)
	}
	if err := packs.Remove(ctx, id, approved.Revision, check); !errors.Is(err, db.ErrVersionConflict) {
		t.Fatal("stale removal accepted", err)
	}
	if err := packs.Remove(ctx, id, reapproved.Revision, check); err != nil {
		t.Fatal(err)
	}
	list("available")
}
