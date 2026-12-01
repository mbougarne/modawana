package httpserver

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

func TestThemeSourceUsesApprovedPresentationFiles(t *testing.T) {
	ctx := t.Context()
	c, owner := newThemeContent(t)
	ownerLogin, _, staff := storeFixtureLogins(t, c, owner)
	var banner bytes.Buffer
	if err := png.Encode(&banner, image.NewRGBA(image.Rect(0, 0, 4, 4))); err != nil {
		t.Fatal(err)
	}
	root := t.TempDir()
	packs := &theme.Service{DB: c.DB, DataRoot: root}
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files, Themes: packs}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	h := New(Options{Config: cfg, Auth: a, Domain: &Domain{Auth: a, SiteConfig: settings}})

	stage := func(id, raw string) string {
		t.Helper()
		path := filepath.Join(root, theme.PackPath(id))
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		pack, err := theme.ReadPack(root, id)
		if err != nil {
			t.Fatal(err)
		}
		return pack.Checksum
	}
	approve := func(id, checksum string) {
		t.Helper()
		if _, err := packs.Approve(ctx, id, checksum, "", func(*sql.Tx) error { return nil }); err != nil {
			t.Fatal(err)
		}
	}
	request := func(path string, login storeLogin, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, cfg.BaseURL+path, nil)
		if login.cookie != "" {
			r.AddCookie(&http.Cookie{Name: login.cookie, Value: login.token})
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s gave %d, want %d: %.400s", path, w.Code, want, w.Body.String())
		}
		return w
	}
	inspect := func(id, view string) theme.Source {
		t.Helper()
		w := request(themeGalleryAPI+"/"+id+"/source?view="+view, ownerLogin, 200)
		if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
			t.Fatal("source response lacks privacy headers")
		}
		var result struct {
			theme.Source
			Branding map[string]string
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if !strings.HasPrefix(result.Branding["primary"], "#") || !strings.HasPrefix(result.Branding["secondary"], "#") {
			t.Fatal("saved site branding is missing", result.Branding)
		}
		return result.Source
	}
	classicPath := themeGalleryAPI + "/classic/source?view=article"
	request(classicPath, storeLogin{}, 401)
	request(classicPath, staff, 401)
	request(themeGalleryAPI+"/unknown/source?view=home", ownerLogin, 404)
	request(themeGalleryAPI+"/classic/source?view=..%2Fprofile.tmpl", ownerLogin, 404)
	classic := inspect("classic", "article")
	if len(classic.Digest) != 64 || classic.Digest != inspect("classic", "article").Digest || classic.LayoutOrigin != "host" || classic.Files[0].Path != "styles/classic.css" {
		t.Fatal("built-in source does not match shipped view")
	}

	v2 := `{"api_version":2,"name":"Narrow example","layouts":{"article":{"slots":["header","content","footer"]},"storefront":{"slots":["header","banner","content","footer"],"banner":"hero.png"}},"tokens":{"content_width":"narrow"},"assets":{"hero.png":"` + base64.StdEncoding.EncodeToString(banner.Bytes()) + `"}}`
	checksum := stage("pack-narrow", v2)
	request(themeGalleryAPI+"/pack-narrow/source?view=article", ownerLogin, 404)
	approve("pack-narrow", checksum)
	article := inspect("pack-narrow", "article")
	if article.Digest != checksum || article.Files[0].Content != v2 || article.ContentWidth == nil || article.ContentWidth.Value != "narrow" || !strings.Contains(article.ContentWidth.Rule, "62rem") || !strings.Contains(article.Files[2].Content, `<main id="content"`) {
		t.Fatal("article source missed its exact manifest, token rule or rendered host column")
	}
	if article.LayoutOrigin != "view" || len(article.Assets) != 1 || article.BannerURL != "" || inspect("pack-narrow", "page").LayoutOrigin != "host" {
		t.Fatal("pack layouts do not distinguish explicit slots from host fallback")
	}
	storefront := inspect("pack-narrow", "product")
	if storefront.LayoutOrigin != "view" || storefront.BannerURL != article.Assets[0].URL || strings.Join(storefront.Slots, ",") != "header,banner,content,footer" {
		t.Fatal("product source did not use the storefront layout and named asset")
	}
	asset := request(storefront.BannerURL, ownerLogin, 200)
	if !bytes.Equal(asset.Body.Bytes(), banner.Bytes()) {
		t.Fatal("source asset does not match the approved PNG")
	}
	stage("pack-narrow", strings.Replace(v2, "Narrow example", "Changed example", 1))
	request(themeGalleryAPI+"/pack-narrow/source?view=article", ownerLogin, 404)

	v1 := `{"api_version":1,"name":"Editorial","layout":"{{template \"header\" .}} {{template \"content\" .}} {{template \"footer\" .}}","css":".public-main { max-inline-size: 72rem; }"}`
	approve("pack-editorial", stage("pack-editorial", v1))
	legacy := inspect("pack-editorial", "article")
	if legacy.LayoutOrigin != "default" || legacy.ContentWidth != nil || legacy.Files[1].Path != "scoped.css" || !strings.Contains(legacy.Files[1].Content, "[data-public-theme='pack-editorial'] .public-main") {
		t.Fatal("legacy pack did not show the scoped stylesheet and default layout")
	}
}
