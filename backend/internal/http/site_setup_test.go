package httpserver

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/dashboard"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

func TestFirstSiteSetupUsesPublishedStateAndKeepsOwnerBoundary(t *testing.T) {
	const setupPath = "/api/v1/owner/site-setup"
	ctx := t.Context()
	c, owner := newThemeContent(t)
	ownerLogin, _, staff := storeFixtureLogins(t, c, owner)
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files, SectionContent: c.SectionContentIn}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	assets, err := LoadAssets(buildThemeFixture(t, false))
	if err != nil {
		t.Fatal(err)
	}
	d := &Domain{SiteConfig: settings, Content: c, Auth: a, Dashboard: &dashboard.Service{DB: c.DB}}
	h := New(Options{Config: cfg, SiteConfig: settings, Auth: a, Domain: d, Assets: assets})
	request := func(method, path string, login storeLogin, csrf bool, want int) string {
		t.Helper()
		r := httptest.NewRequest(method, cfg.BaseURL+path, nil)
		if login.cookie != "" {
			r.AddCookie(&http.Cookie{Name: login.cookie, Value: login.token})
		}
		if csrf {
			r.Header.Set("Origin", cfg.BaseURL)
			r.Header.Set("X-CSRF-Token", storeDigest("csrf:"+login.token))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s returned %d, expected %d: %.300s", method, path, w.Code, want, w.Body.String())
		}
		return w.Body.String()
	}
	read := func(method string, csrf bool) siteSetupStatus {
		t.Helper()
		raw := request(method, setupPath, ownerLogin, csrf, 200)
		var state siteSetupStatus
		if err := json.Unmarshal([]byte(raw), &state); err != nil {
			t.Fatal(err)
		}
		return state
	}
	anon := storeLogin{}
	request("GET", setupPath, anon, false, 401)
	request("GET", setupPath, staff, false, 401)
	request("POST", setupPath, ownerLogin, false, 403)
	request("POST", setupPath, ownerLogin, true, 409)
	if state := read("GET", false); state != (siteSetupStatus{SiteURL: "/en"}) {
		t.Fatal("blank installation looked configured", state)
	}
	paths := []string{"/writing", "/learn", "/docs", "/about"}
	for _, code := range []string{"en", "ar"} {
		home := request("GET", "/"+code, anon, false, 200)
		for _, path := range paths {
			if strings.Contains(home, `href="/`+code+path+`"`) {
				t.Fatal("blank installation linked an empty destination", code, path)
			}
		}
	}

	apply := func(kind string, edit func(map[string]any)) {
		t.Helper()
		doc, err := settings.Get(ctx, kind)
		if err != nil {
			t.Fatal(err)
		}
		var fields map[string]any
		if err := json.Unmarshal(doc.Snapshot, &fields); err != nil {
			t.Fatal(err)
		}
		edit(fields)
		snapshot, err := json.Marshal(fields)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := settings.Apply(ctx, owner, kind, siteconfig.Input{ExpectedVersion: &doc.Version, Snapshot: snapshot}); err != nil {
			t.Fatal(err)
		}
	}
	apply("site", func(fields map[string]any) {
		fields["wordmark"] = "Publisher site"
		fields["empty_sections"] = []string{"docs"}
	})
	apply("profile", func(fields map[string]any) {
		fields["headline"] = map[string]string{"en": "Publisher introduction"}
	})
	if state := read("GET", false); !state.Identity || !state.Home || !state.Navigation || state.Published || state.Completed {
		t.Fatal("setup failed to distinguish settings from publication", state)
	}
	for _, code := range []string{"en", "ar"} {
		home := request("GET", "/"+code, anon, false, 200)
		if !strings.Contains(home, `href="/`+code+`/docs"`) || strings.Contains(home, `href="/`+code+`/writing"`) {
			t.Fatal("explicitly enabled empty Docs or unconfigured Writing behaved incorrectly", code)
		}
	}
	zero := int64(0)
	draft, err := c.Save(ctx, owner, "first-story", "en", "", content.DraftInput{
		ExpectedVersion: &zero, Kind: "article", SourceLocale: "en", Title: "First story", Slug: "first-story", Markdown: "A published first story.",
	})
	if err != nil {
		t.Fatal(err)
	}
	if state := read("GET", false); state.Published {
		t.Fatal("draft counted as a public publication", state)
	}
	published, err := c.ChangePublication(ctx, owner, "first-story", "en", "", "publish", content.Action{ExpectedVersion: &draft.Version, RevisionID: draft.RevisionID})
	if err != nil {
		t.Fatal(err)
	}
	for _, code := range []string{"en", "ar"} {
		home := request("GET", "/"+code, anon, false, 200)
		shown := strings.Contains(home, `href="/`+code+`/writing"`)
		if shown != (code == "en") {
			t.Fatal("Writing eligibility escaped the published locale", code)
		}
	}
	finished := read("POST", true)
	if !finished.Completed || !finished.Published || finished != read("GET", false) || finished != read("POST", true) {
		t.Fatal("setup completion was not durable across requests and retries", finished)
	}
	request("GET", "/en/articles/first-story", anon, false, 200)
	if _, err := c.ChangePublication(ctx, owner, "first-story", "en", "", "unpublish", content.Action{ExpectedVersion: &published.Version, RevisionID: published.RevisionID}); err != nil {
		t.Fatal(err)
	}
	if html := request("GET", "/en", anon, false, 200); strings.Contains(html, `href="/en/writing"`) {
		t.Fatal("unpublishing the last article left the empty Writing link")
	}
	if state := read("GET", false); !state.Completed {
		t.Fatal("completed setup reopened after routine publication changes")
	}
	request("GET", "/en/admin/security", ownerLogin, false, 200)
}
