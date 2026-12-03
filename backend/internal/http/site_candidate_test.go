package httpserver

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"database/sql"
	"github.com/mbougarne/modawana/backend/internal/analytics"
	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/resource"
	"github.com/mbougarne/modawana/backend/internal/sitecandidate"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/store"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

func TestFullSiteCandidateBoundariesAndAtomicApply(t *testing.T) {
	ctx := t.Context()
	c, owner := newThemeContent(t)
	ownerLogin, _, staff := storeFixtureLogins(t, c, owner)
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files, ResourceDestination: c.ResourceDestinationIn}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	assets, err := LoadAssets(buildThemeFixture(t, true))
	if err != nil {
		t.Fatal(err)
	}
	formService := &forms.Service{DB: c.DB}
	_, err = formService.Save(ctx, forms.Form{Key: "contact", Enabled: true, Definition: forms.Definition{
		Title: "Contact", RetentionDays: 30, Fields: []forms.Field{{Key: "email", Kind: "email", Label: "Email", Required: true}},
	}})
	if err != nil {
		t.Fatal(err)
	}
	traffic, err := analytics.Open(ctx, c.DB)
	if err != nil {
		t.Fatal(err)
	}
	analyticsSettings := traffic.Settings()
	analyticsSettings.Enabled = true
	if _, err := traffic.Update(ctx, analyticsSettings); err != nil {
		t.Fatal(err)
	}
	host := extension.NewHost(nil)
	d := &Domain{Content: c, SiteConfig: settings, Auth: a, Forms: formService, Store: &store.Service{DB: c.DB}, Extensions: host, Analytics: traffic}
	for _, module := range d.Builtins() {
		if err := host.Install(module); err != nil {
			t.Fatal(err)
		}
	}
	h := New(Options{Config: cfg, Auth: a, Assets: assets, SiteConfig: settings, Domain: d, Analytics: traffic, Extensions: host})
	request := func(method, path string, login storeLogin, csrf bool, input any, status int) *httptest.ResponseRecorder {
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
		}
		if csrf {
			r.Header.Set("Origin", cfg.BaseURL)
			r.Header.Set("X-CSRF-Token", storeDigest("csrf:"+login.token))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %s returned %d, expected %d: %.500s", method, path, w.Code, status, w.Body.String())
		}
		return w
	}
	marshal := func(value any) json.RawMessage {
		t.Helper()
		raw, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	save := func(key string, input content.DraftInput) content.SiteSelection {
		t.Helper()
		out, err := c.Save(ctx, owner, key, input.SourceLocale, "", input)
		if err != nil {
			t.Fatal(err)
		}
		return content.SiteSelection{Key: key, Locale: input.SourceLocale, Revision: out.RevisionID, Version: out.Version}
	}
	zero := int64(0)
	article := save("preview-story", content.DraftInput{ExpectedVersion: &zero, Kind: "article", SourceLocale: "ar",
		Slug: "preview-story", Title: "خبر خاص", Markdown: "[الحملة](/ar/pages/preview-campaign?source=story#signup)"})
	campaignInput := content.DraftInput{ExpectedVersion: &zero, Kind: "page", SourceLocale: "ar",
		Slug: "preview-campaign", Title: "حملة خاصة", BodyFormat: content.BlockBodyFormat,
		PageBlocks: json.RawMessage(`{"version":1,"blocks":[{"id":"signup","type":"core.form","version":1,"properties":{"form_key":"contact","form_version":1}}]}`)}
	campaign := save("preview-campaign", campaignInput)
	siteDoc, err := settings.Get(ctx, "site")
	if err != nil {
		t.Fatal(err)
	}
	profileDoc, err := settings.Get(ctx, "profile")
	if err != nil {
		t.Fatal(err)
	}
	var site siteconfig.Site
	var profile siteconfig.Profile
	if err := json.Unmarshal(siteDoc.Snapshot, &site); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(profileDoc.Snapshot, &profile); err != nil {
		t.Fatal(err)
	}
	site.PublicTheme, site.Wordmark, site.Primary = "studio", "Candidate Brand", "#344EA1"
	site.ThemeProfile = map[string]bool{"studio": true}
	site.HeaderMenu = &[]siteconfig.MenuItem{{ID: "news", Target: "resource",
		Resource: &resource.Reference{Kind: "article", Key: article.Key, Fallback: "ar"}},
		{ID: "campaign", Target: "page", PageKey: campaign.Key}}
	profile.Headline = siteconfig.Localized{"en": "Proposed profile"}
	input := sitecandidate.Input{Site: siteconfig.Input{ExpectedVersion: &siteDoc.Version, Snapshot: marshal(site)},
		Profile: siteconfig.Input{ExpectedVersion: &profileDoc.Version, Snapshot: marshal(profile)}, Selections: []content.SiteSelection{article, campaign}}
	request("POST", siteCandidateAPI, staff, true, input, 401)
	request("POST", siteCandidateAPI, ownerLogin, false, input, 403)
	create := func(in sitecandidate.Input) sitecandidate.Candidate {
		t.Helper()
		body := request("POST", siteCandidateAPI, ownerLogin, true, in, 201).Body
		var candidate sitecandidate.Candidate
		if err := json.Unmarshal(body.Bytes(), &candidate); err != nil || candidate.ID == "" {
			t.Fatal("candidate response invalid", body, err)
		}
		return candidate
	}
	references := request("GET", "/api/v1/owner/references?locale=ar&kind=site_candidate&exclude_key=preview-story", ownerLogin, false, nil, 200)
	var choices content.ReferencePage
	if err := json.Unmarshal(references.Body.Bytes(), &choices); err != nil || len(choices.Items) != 1 || choices.Items[0].Revision != campaign.Revision {
		t.Fatal("candidate picker failed to resolve the exact localized draft", references.Body)
	}
	fallbackInput := input
	site.PublicTheme = "pack-retired"
	fallbackInput.Site.Snapshot = marshal(site)
	fallback := create(fallbackInput)
	var fallbackSite siteconfig.Site
	if err := json.Unmarshal(fallback.Site.Snapshot, &fallbackSite); err != nil || fallback.ThemeFallback != "pack-retired" || fallbackSite.PublicTheme != "classic" {
		t.Fatal("retired theme fallback was not reported", fallback, err)
	}
	const packID = "pack-preview"
	themeRoot := t.TempDir()
	themePath := filepath.Join(themeRoot, theme.PackPath(packID))
	if err := os.MkdirAll(filepath.Dir(themePath), 0700); err != nil {
		t.Fatal(err)
	}
	settings.Themes = &theme.Service{DB: c.DB, DataRoot: themeRoot}
	approve := func(name, previous string) theme.Approval {
		t.Helper()
		raw := marshal(map[string]any{"api_version": 1, "name": name, "css": ".vb-shell { color: var(--ink); }", "layout": `{{template "header" .}}{{template "content" .}}{{template "footer" .}}`})
		if err := os.WriteFile(themePath, raw, 0600); err != nil {
			t.Fatal(err)
		}
		pack, err := theme.ReadPack(themeRoot, packID)
		if err != nil {
			t.Fatal(err)
		}
		approved, err := settings.Themes.Approve(ctx, packID, pack.Checksum, previous, func(*sql.Tx) error { return nil })
		if err != nil {
			t.Fatal(err)
		}
		return approved
	}
	firstApproval := approve("First appearance", "")
	site.PublicTheme = packID
	packInput := input
	packInput.Site.Snapshot = marshal(site)
	packCandidate := create(packInput)
	request("GET", "/en/admin/site-preview/"+packCandidate.ID+"/desktop/en", ownerLogin, false, nil, 200)
	approve("Updated appearance", firstApproval.Revision)
	request("GET", "/en/admin/site-preview/"+packCandidate.ID+"/desktop/en", ownerLogin, false, nil, 409)
	request("POST", siteCandidateAPI+"/"+packCandidate.ID+"/apply", ownerLogin, true, map[string]bool{"confirm_reviews": true}, 409)
	first := create(input)
	applyPath := siteCandidateAPI + "/" + first.ID + "/apply"
	prefix := "/en/admin/site-preview/" + first.ID
	phone := prefix + "/phone/frame"
	anon := storeLogin{}
	request("GET", siteCandidateAPI+"/"+first.ID, anon, false, nil, 401)
	request("GET", phone+"/ar/articles/preview-story", staff, false, nil, 401)
	request("GET", prefix+"/phone/ar", anon, false, nil, 401)
	request("GET", "/ar/articles/preview-story", anon, false, nil, 404)
	request("GET", "/ar/pages/preview-campaign", anon, false, nil, 404)
	before := request("GET", "/ar", anon, false, nil, 200).Body.String()
	if !strings.Contains(before, `action="`+analyticsChoice+`"`) {
		t.Fatal("fixture did not enable live analytics consent")
	}
	if strings.Contains(before, site.Wordmark) || strings.Contains(before, "Proposed profile") {
		t.Fatal("candidate changed the public site before Apply")
	}
	shell := request("GET", prefix+"/phone/ar", ownerLogin, false, nil, 200)
	if !strings.Contains(shell.Body.String(), `max-width:390px`) || !strings.Contains(shell.Body.String(), phone+"/ar") {
		t.Fatal("phone wrapper missed its candidate frame")
	}
	home := request("GET", phone+"/ar", ownerLogin, false, nil, 200)
	for _, expected := range []string{`lang="ar" dir="rtl"`, "Candidate Brand", "Proposed profile", "معاينة خاصة للموقع", "خبر خاص", phone + "/ar/articles/preview-story",
		phone + "/ar/pages/preview-campaign", prefix + "/desktop/ar"} {
		if !strings.Contains(home.Body.String(), expected) {
			t.Fatalf("preview home missing %q", expected)
		}
	}
	if home.Header().Get("Cache-Control") != "private, no-store" || home.Header().Get("X-Robots-Tag") != "noindex, nofollow" ||
		home.Header().Get("X-Frame-Options") != "SAMEORIGIN" {
		t.Fatal("incorrect frame boundary", home.Header())
	}
	story := request("GET", phone+"/ar/articles/preview-story", ownerLogin, false, nil, 200).Body.String()
	if !strings.Contains(story, phone+"/ar/pages/preview-campaign?source=story#signup") || strings.Contains(story, `rel="canonical"`) {
		t.Fatal("candidate link or metadata escaped the preview boundary", story)
	}
	landing := request("GET", phone+"/ar/pages/preview-campaign", ownerLogin, false, nil, 200).Body.String()
	if !strings.Contains(landing, "<fieldset disabled>") || strings.Contains(landing, `action="/api/v1/public/lead-submit"`) ||
		strings.Contains(landing, "/assets/public-controls") {
		t.Fatal("preview enabled a lead submission", landing)
	}
	checkout := request("GET", phone+"/ar/store/checkout/cart", ownerLogin, false, nil, 200).Body.String()
	if !strings.Contains(checkout, "الدفع معطّل في معاينة الموقع") || strings.Contains(checkout, "/assets/store-checkout") {
		t.Fatal("preview loaded checkout")
	}
	request("POST", phone+"/ar/pages/preview-campaign", ownerLogin, true, map[string]bool{}, 405)
	request("POST", applyPath, ownerLogin, false, map[string]bool{}, 403)
	if strings.Contains(home.Body.String(), analyticsChoice) || home.Header().Get("Set-Cookie") != "" {
		t.Fatal("candidate exposed analytics consent")
	}

	// The second selection goes stale after the first one would be published.
	campaignInput.ExpectedVersion, campaignInput.Title = &campaign.Version, "حملة أحدث"
	latest := save(campaign.Key, campaignInput)
	request("POST", applyPath, ownerLogin, true, map[string]bool{"confirm_reviews": true}, 409)
	request("GET", "/ar/articles/preview-story", anon, false, nil, 404)
	if doc, err := settings.Get(ctx, "site"); err != nil || doc.Version != siteDoc.Version {
		t.Fatal("stale Apply committed part of the proposal", doc, err)
	}
	if old := request("GET", phone+"/ar/pages/preview-campaign", ownerLogin, false, nil, 200).Body.String(); !strings.Contains(old, "حملة خاصة") || strings.Contains(old, "حملة أحدث") {
		t.Fatal("navigation did not keep the reviewed revision")
	}

	input.Selections[1] = latest
	superseded := create(input)
	final := create(input)
	firstApply := request("POST", siteCandidateAPI+"/"+final.ID+"/apply", ownerLogin, true, map[string]bool{"confirm_reviews": true}, 200)
	replay := request("POST", siteCandidateAPI+"/"+final.ID+"/apply", ownerLogin, true, map[string]bool{"confirm_reviews": true}, 200)
	request("POST", siteCandidateAPI+"/"+superseded.ID+"/apply", ownerLogin, true, map[string]bool{"confirm_reviews": true}, 409)
	if firstApply.Body.String() != replay.Body.String() || !strings.Contains(firstApply.Body.String(), `"applied":true`) {
		t.Fatal("Apply replay changed the result")
	}
	if doc, err := settings.Get(ctx, "site"); err != nil || doc.Version != siteDoc.Version+1 {
		t.Fatal("Apply changed site settings more than once", doc, err)
	}
	live := request("GET", "/ar", anon, false, nil, 200).Body.String()
	if !strings.Contains(live, site.Wordmark) || !strings.Contains(live, "Proposed profile") || !strings.Contains(live, `href="/ar/articles/preview-story"`) {
		t.Fatal("Apply did not publish the reviewed site")
	}
	request("GET", "/ar/pages/preview-campaign", anon, false, nil, 200)
}
