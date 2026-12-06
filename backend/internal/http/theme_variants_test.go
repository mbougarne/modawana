package httpserver

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/sitecandidate"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/store"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

const variantFixtureManifest = `{"api_version":2,"name":"Narrow original","layouts":{"article":{"slots":["header","content","footer"]}},"tokens":{"content_width":"narrow"}}`

func approveVariantFixture(t *testing.T, service *theme.Service) theme.Approval {
	t.Helper()
	path := filepath.Join(service.DataRoot, theme.PackPath("pack-original"))
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(variantFixtureManifest), 0600); err != nil {
		t.Fatal(err)
	}
	pack, err := theme.ReadPack(service.DataRoot, "pack-original")
	if err != nil {
		t.Fatal(err)
	}
	approval, err := service.Approve(t.Context(), "pack-original", pack.Checksum, "", func(*sql.Tx) error { return nil })
	if err != nil {
		t.Fatal(err)
	}
	return approval
}

func TestThemeVariantPreviewApplyExportAndRestore(t *testing.T) {
	c, owner := newThemeContent(t)
	ownerLogin, _, staff := storeFixtureLogins(t, c, owner)
	packs := &theme.Service{DB: c.DB, DataRoot: t.TempDir()}
	approval := approveVariantFixture(t, packs)
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files, Themes: packs}
	assets, err := LoadAssets(buildThemeFixture(t, true))
	if err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	host := extension.NewHost(nil)
	d := &Domain{Content: c, Auth: a, SiteConfig: settings, Store: &store.Service{DB: c.DB}, Extensions: host}
	for _, module := range d.Builtins() {
		if err := host.Install(module); err != nil {
			t.Fatal(err)
		}
	}
	h := New(Options{Config: cfg, Assets: assets, Auth: a, SiteConfig: settings, Domain: d, Extensions: host})
	request := func(method, path string, login storeLogin, input any, want int) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		if input != nil {
			if err := json.NewEncoder(&body).Encode(input); err != nil {
				t.Fatal(err)
			}
		}
		r := httptest.NewRequest(method, cfg.BaseURL+path, &body)
		r.Header.Set("Accept", "text/html")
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
		if w.Code != want {
			t.Fatalf("%s %s gave %d, want %d: %.400s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	decode := func(w *httptest.ResponseRecorder, into any) {
		t.Helper()
		if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
			t.Fatal(err)
		}
	}
	get := func(path string, want int) *httptest.ResponseRecorder {
		t.Helper()
		return request("GET", path, ownerLogin, nil, want)
	}
	anon := storeLogin{}
	request("GET", themeVariantsAPI, anon, nil, 401)
	request("GET", themeVariantsAPI, staff, nil, 401)

	var inspected theme.Source
	decode(get(themeGalleryAPI+"/pack-original/source?view=article", 200), &inspected)
	definition := theme.VariantDefinition{Format: 1, Name: "Wide reading", BaseID: "pack-original", BaseDigest: inspected.BaseDigest, ArticleWidth: "wide", StoreCards: "list"}
	invalid := definition
	invalid.ArticleWidth = "url(https://example.test)"
	request("POST", themeVariantsAPI, ownerLogin, invalid, 422)
	request("POST", themeVariantsAPI, ownerLogin, nil, 403)
	var variant theme.Variant
	decode(request("POST", themeVariantsAPI, ownerLogin, definition, 201), &variant)
	if !variant.Available || !theme.IsVariant(variant.ID) || variant.BaseDigest != approval.Checksum {
		t.Fatal("variant was not pinned to the inspected original", variant)
	}
	if page := request("GET", "/en", anon, nil, 200); !strings.Contains(page.Body.String(), `data-public-theme="classic"`) {
		t.Fatal("the draft changed public appearance")
	}
	request("PUT", ownerStore+"/settings", ownerLogin, store.SettingsInput{Version: 1, Enabled: true, Currency: "MAD"}, 200)
	request("PUT", ownerStore+"/products/lamp/en", ownerLogin, store.DraftInput{Slug: "lamp", Title: "Desk lamp", Description: "A lamp for the desk"}, 200)
	request("PUT", ownerStore+"/products/lamp/variants/LAMP-A", ownerLogin, store.VariantInput{Labels: map[string]string{"en": "Natural"}, PriceMinor: 12345, Active: true}, 200)
	request("PUT", ownerStore+"/products/lamp/en/publication", ownerLogin, map[string]any{"version": 1, "published": true}, 200)
	var article struct {
		Version    int64  `json:"version"`
		RevisionID string `json:"revision_id"`
	}
	decode(request("PUT", "/api/v1/content/variant-article/en", ownerLogin, map[string]any{
		"expected_version": 0, "kind": "article", "source_locale": "en", "slug": "variant-article", "title": "Variant article", "markdown": "A published article.",
	}, 201), &article)
	request("POST", "/api/v1/content/variant-article/en/publish", ownerLogin, map[string]any{"expected_version": article.Version, "revision_id": article.RevisionID}, 200)

	var site, profile siteconfig.Document
	decode(get("/api/v1/settings", 200), &site)
	decode(get("/api/v1/profile", 200), &profile)
	input := sitecandidate.Input{
		Site: siteconfig.Input{ExpectedVersion: &site.Version, Snapshot: site.Snapshot}, Profile: siteconfig.Input{ExpectedVersion: &profile.Version, Snapshot: profile.Snapshot},
		CompareThemes: []string{definition.BaseID, variant.ID},
	}
	var preview sitecandidate.Candidate
	decode(request("POST", siteCandidateAPI, ownerLogin, input, 201), &preview)
	previewPath := "/en/admin/site-preview/" + preview.ID + "/desktop/frame/compare/"
	previewArticle := previewPath + variant.ID + "/light/en/articles/variant-article"
	articleCSS := get(previewArticle, 200).Body.String()
	if !strings.Contains(articleCSS, "--measure: 52rem") || !strings.Contains(articleCSS, "max-inline-size: 88rem") ||
		!strings.Contains(get(previewPath+definition.BaseID+"/light/en/articles/variant-article", 200).Body.String(), "max-inline-size:62rem") {
		t.Fatal("preview did not distinguish the article width override from its base")
	}
	storeCSS := get(previewPath+variant.ID+"/light/en/store", 200).Body.String()
	if !strings.Contains(storeCSS, ".public-store-grid > .vb-card:has(> img)") || !strings.Contains(storeCSS, "Desk lamp") {
		t.Fatal("private storefront did not render its product with the list card treatment")
	}
	request("GET", previewArticle, anon, nil, 401)

	var proposal siteconfig.Site
	if err := json.Unmarshal(site.Snapshot, &proposal); err != nil {
		t.Fatal(err)
	}
	proposal.PublicTheme = variant.ID
	snapshot, err := json.Marshal(proposal)
	if err != nil {
		t.Fatal(err)
	}
	request("PUT", "/api/v1/settings", ownerLogin, siteconfig.Input{ExpectedVersion: &site.Version, Snapshot: snapshot}, 200)
	public := request("GET", "/en/articles/variant-article", anon, nil, 200).Body.String()
	if !strings.Contains(public, `data-public-theme="`+variant.ID+`"`) || !strings.Contains(public, "--measure: 52rem") {
		t.Fatal("the applied variant did not reach the public renderer")
	}

	var exported theme.VariantDefinition
	export := get(themeVariantsAPI+"/"+variant.ID+"/export", 200)
	decode(export, &exported)
	if exported != definition || !strings.Contains(export.Header().Get("Content-Disposition"), "attachment") || strings.Contains(export.Body.String(), variant.ID) {
		t.Fatal("export included installation-local data or mismatched the draft")
	}
	clean, _ := newThemeContent(t)
	cleanPacks := &theme.Service{DB: clean.DB, DataRoot: t.TempDir()}
	if _, err := cleanPacks.CreateVariant(t.Context(), exported); !errors.Is(err, theme.ErrVariantBase) {
		t.Fatal("import succeeded without its base", err)
	}
	approveVariantFixture(t, cleanPacks)
	imported, err := cleanPacks.CreateVariant(t.Context(), exported)
	if err != nil || imported.VariantDefinition != definition || imported.ID == variant.ID {
		t.Fatal("compatible clean installation did not create a new draft", imported, err)
	}
	var restored theme.Variant
	decode(request("POST", themeVariantsAPI, ownerLogin, exported, 201), &restored)
	if restored.ID == variant.ID {
		t.Fatal("restore replaced its saved definition")
	}
	original, err := packs.ApprovedPack(t.Context(), packs.DB, definition.BaseID)
	if err != nil || original.Checksum != inspected.BaseDigest || string(original.Raw) != variantFixtureManifest {
		t.Fatal("the original pack changed", err)
	}
	if err := packs.Remove(t.Context(), approval.ID, approval.Revision, func(*sql.Tx) error { return nil }); err != nil {
		t.Fatal(err)
	}
	request("POST", themeVariantsAPI, ownerLogin, exported, 409)
	get(previewArticle, 409)
	if page := request("GET", "/en/articles/variant-article", anon, nil, 200); !strings.Contains(page.Body.String(), `data-public-theme="classic"`) {
		t.Fatal("unavailable base did not trigger the public fallback")
	}
	// These digests came from the source inspector before the Folio and Studio
	// redesign. A saved JSON definition and an exported copy share this format.
	for baseID, pin := range map[string]string{
		"folio":  "50a5eb19273fbd0648053b4622b3aac5cdaaf4193d04ae75875243038f66b5cc",
		"studio": "dd3ac821542e1fa263a6edfa85af8a6582304ae55b8d2d82a80f79f47db32c0e",
	} {
		previous := theme.VariantDefinition{Format: 1, Name: "Saved layout", BaseID: baseID, BaseDigest: pin, ArticleWidth: "narrow", StoreCards: "list"}
		var old theme.Variant
		decode(request("POST", themeVariantsAPI, ownerLogin, previous, 201), &old)
		var current, saved theme.Source
		decode(get(themeGalleryAPI+"/"+baseID+"/source?view=home", 200), &current)
		decode(get(themeGalleryAPI+"/"+old.ID+"/source?view=home", 200), &saved)
		if current.BaseDigest == pin || saved.BaseDigest != pin || len(current.Files) == 0 || len(saved.Files) < 3 ||
			saved.Files[2].Path != "styles/previous/"+baseID+".css" {
			t.Fatal("source inspector did not distinguish the pinned base from the redesign")
		}
		hasStudioTemplate := func(source theme.Source) bool {
			return slices.ContainsFunc(source.Files, func(file theme.SourceFile) bool {
				return file.Path == "templates/studio/home-posts.tmpl"
			})
		}
		if !hasStudioTemplate(current) || hasStudioTemplate(saved) {
			t.Fatal("source inspector selected the wrong home template")
		}
		expectedCSS := strings.ReplaceAll(saved.Files[2].Content, "[data-public-theme='"+baseID+"']", "[data-public-theme='"+old.ID+"']")
		if saved.Files[1].Path != "variant.css" || saved.Files[1].Content != expectedCSS {
			t.Fatal("source inspector did not scope the retained styles to the saved variant")
		}
		decode(get(themeVariantsAPI+"/"+old.ID+"/export", 200), &exported)
		if exported != previous {
			t.Fatal("export changed the saved base or its overrides")
		}
		invalid := previous
		invalid.BaseDigest = strings.Repeat("0", 64)
		request("POST", themeVariantsAPI, ownerLogin, invalid, 409)

		decode(get("/api/v1/settings", 200), &site)
		decode(get("/api/v1/profile", 200), &profile)
		proposal.PublicTheme = old.ID
		nextSite, err := json.Marshal(proposal)
		if err != nil {
			t.Fatal(err)
		}
		input := sitecandidate.Input{
			Site:          siteconfig.Input{ExpectedVersion: &site.Version, Snapshot: nextSite},
			Profile:       siteconfig.Input{ExpectedVersion: &profile.Version, Snapshot: profile.Snapshot},
			CompareThemes: []string{baseID, old.ID},
		}
		decode(request("POST", siteCandidateAPI, ownerLogin, input, 201), &preview)
		frame := "/en/admin/site-preview/" + preview.ID + "/desktop/frame/compare/"
		if !strings.Contains(get(frame+old.ID+"/light/en", 200).Body.String(), expectedCSS) ||
			!strings.Contains(get(frame+baseID+"/light/en", 200).Body.String(), current.Files[0].Content) {
			t.Fatal("comparison did not render the respective pinned and current styles")
		}
		// Old candidates recorded only the built-in ID as their reviewed
		// artifact. They must be reviewed again against the new source.
		if _, err := c.DB.Exec("UPDATE site_candidates SET proposal=json_set(proposal, ?, ?) WHERE id=?",
			"$.comparison_artifacts."+baseID, baseID, preview.ID); err != nil {
			t.Fatal(err)
		}
		get(frame+baseID+"/light/en", 409)
		get(frame+old.ID+"/light/en", 200)
		input.CompareThemes = nil
		decode(request("POST", siteCandidateAPI, ownerLogin, input, 201), &preview)
		request("POST", siteCandidateAPI+"/"+preview.ID+"/apply", ownerLogin, map[string]bool{"confirm_reviews": true}, 200)
		live := request("GET", "/en/articles/variant-article", anon, nil, 200).Body.String()
		if !strings.Contains(live, expectedCSS) || !strings.Contains(live, "--measure: 38rem") ||
			!strings.Contains(live, `data-public-theme="`+old.ID+`"`) {
			t.Fatal("public reader lost the pinned appearance or its width override")
		}
		store := request("GET", "/en/store", anon, nil, 200).Body.String()
		if !strings.Contains(store, expectedCSS) || !strings.Contains(store, ".public-store-grid > .vb-card:has(> img)") {
			t.Fatal("public storefront lost the pinned appearance or its card override")
		}

		decode(get("/api/v1/settings", 200), &site)
		proposal.PublicTheme = baseID
		nextSite, err = json.Marshal(proposal)
		if err != nil {
			t.Fatal(err)
		}
		input.Site = siteconfig.Input{ExpectedVersion: &site.Version, Snapshot: nextSite}
		decode(request("POST", siteCandidateAPI, ownerLogin, input, 201), &preview)
		if _, err := c.DB.Exec("UPDATE site_candidates SET proposal=json_set(proposal, '$.artifact', ?) WHERE id=?", baseID, preview.ID); err != nil {
			t.Fatal(err)
		}
		request("POST", siteCandidateAPI+"/"+preview.ID+"/apply", ownerLogin, map[string]bool{"confirm_reviews": true}, 409)
	}
	var classicSource theme.Source
	decode(get(themeGalleryAPI+"/classic/source?view=article", 200), &classicSource)
	// The current base renders product descriptions as Markdown. The base
	// pinned before that change is retained (see theme.TestRetainedRevisions...).
	if classicSource.BaseDigest != "ad7152c3f338e5f461b04ad5e9d8687ba9090a1fdb84d81928b51c74389fee89" {
		t.Fatal("Classic's base revision changed")
	}
}
