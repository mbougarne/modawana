package httpserver

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/sitecandidate"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

func TestThemeComparisonUsesOnePrivateCandidateAcrossThemes(t *testing.T) {
	ctx := t.Context()
	c, owner := newThemeContent(t)
	ownerLogin, _, staff := storeFixtureLogins(t, c, owner)
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	assets, err := LoadAssets(buildThemeFixture(t, true))
	if err != nil {
		t.Fatal(err)
	}
	d := &Domain{Content: c, Auth: a, SiteConfig: settings}
	h := New(Options{Config: cfg, Auth: a, Assets: assets, SiteConfig: settings, Domain: d})
	request := func(method, path string, login storeLogin, input any, status int) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		if input != nil {
			if err := json.NewEncoder(&body).Encode(input); err != nil {
				t.Fatal(err)
			}
		}
		r := httptest.NewRequest(method, cfg.BaseURL+path, &body)
		if login.cookie != "" {
			r.AddCookie(&http.Cookie{Name: login.cookie, Value: login.token})
		}
		if input != nil {
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("Origin", cfg.BaseURL)
			r.Header.Set("X-CSRF-Token", storeDigest("csrf:"+login.token))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %s got %d, want %d: %.400s", method, path, w.Code, status, w.Body.String())
		}
		return w
	}
	request("GET", themeGalleryAPI, staff, nil, 401)
	gallery := request("GET", themeGalleryAPI, ownerLogin, nil, 200)
	var rows struct {
		Items []theme.GalleryEntry
	}
	if err := json.Unmarshal(gallery.Body.Bytes(), &rows); err != nil || len(rows.Items) != len(theme.Builtins) || rows.Items[0].Layouts["article"] != "host" {
		t.Fatal("built-in gallery compatibility was invalid", gallery.Body.String(), err)
	}
	zero := int64(0)
	article, err := c.Save(ctx, owner, "compare-ar", "ar", "", content.DraftInput{
		ExpectedVersion: &zero, Kind: "article", SourceLocale: "ar", Slug: "compare-ar", Title: "مقال عربي",
		Markdown: "[الرئيسية](/ar?test=1#read)",
	})
	if err != nil {
		t.Fatal(err)
	}
	doc := func(kind string) siteconfig.Input {
		t.Helper()
		current, err := settings.Get(ctx, kind)
		if err != nil {
			t.Fatal(err)
		}
		return siteconfig.Input{ExpectedVersion: &current.Version, Snapshot: current.Snapshot}
	}
	input := sitecandidate.Input{Site: doc("site"), Profile: doc("profile"),
		Selections:    []content.SiteSelection{{Key: "compare-ar", Locale: "ar", Version: article.Version, Revision: article.RevisionID}},
		CompareThemes: []string{"folio", "studio"},
	}
	create := request("POST", siteCandidateAPI, ownerLogin, input, 201)
	var candidate sitecandidate.Candidate
	if err := json.Unmarshal(create.Body.Bytes(), &candidate); err != nil || len(candidate.CompareThemes) != 2 || candidate.Selections[0].Revision != article.RevisionID {
		t.Fatal("candidate did not retain the compared themes and exact revision", create.Body.String(), err)
	}
	prefix := "/en/admin/site-preview/" + candidate.ID + "/phone"
	path := "/ar/articles/compare-ar"
	frame := prefix + "/frame/compare/"
	wrapper := request("GET", prefix+"/compare/folio/dark"+path, ownerLogin, nil, 200)
	if !strings.Contains(wrapper.Body.String(), frame+"folio/dark"+path) || !strings.Contains(wrapper.Body.String(), "max-width:390px") {
		t.Fatal("phone preview did not load its comparison frame")
	}
	for _, item := range []struct{ id, other string }{{"folio", "studio"}, {"studio", "folio"}} {
		body := request("GET", frame+item.id+"/dark"+path, ownerLogin, nil, 200)
		for _, want := range []string{`lang="ar" dir="rtl"`, `data-public-theme="` + item.id + `"`, "مقال عربي", frame + item.other + "/dark" + path, frame + item.id + "/dark/ar?test=1#read", "/admin/themes?"} {
			if !strings.Contains(body.Body.String(), want) {
				t.Fatalf("comparison output missed %q", want)
			}
		}
		if !strings.Contains(body.Body.String(), `dataset.theme="dark"`) ||
			body.Header().Get("Cache-Control") != "private, no-store" || body.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
			t.Fatal("comparison lost its color preference or privacy headers")
		}
	}
	request("GET", frame+"folio/dark"+path, staff, nil, 401)
	request("GET", frame+"classic/dark"+path, ownerLogin, nil, 404)
	request("GET", frame+"folio/green"+path, ownerLogin, nil, 404)
	request("GET", prefix+"/frame"+path, ownerLogin, nil, 404)
	request("POST", siteCandidateAPI+"/"+candidate.ID+"/apply", ownerLogin, map[string]bool{}, 422)
	request("GET", path, storeLogin{}, nil, 404)
	if body := request("GET", "/ar", storeLogin{}, nil, 200).Body.String(); !strings.Contains(body, `data-public-theme="classic"`) {
		t.Fatal("comparison changed the visitor's applied appearance")
	}
	input.CompareThemes = []string{"studio", "pack-unapproved"}
	request("POST", siteCandidateAPI, ownerLogin, input, 422)
}
