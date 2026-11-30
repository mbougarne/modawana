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
	"github.com/mbougarne/modawana/backend/internal/resource"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

func TestResourceLinksFollowPublishedLocalesAndTrackRevisionUsage(t *testing.T) {
	ctx := t.Context()
	c, owner := newThemeContent(t)
	c.Membership, c.PublicationHook = c.AttachMember, c.CheckPublicationPlan
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files, ResourceDestination: c.ResourceDestinationIn}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	assets, err := LoadAssets(buildThemeFixture(t, false))
	if err != nil {
		t.Fatal(err)
	}
	h := New(Options{Assets: assets, SiteConfig: settings, Auth: a, Config: cfg,
		Domain: &Domain{Content: c, SiteConfig: settings, Auth: a}})
	ownerLogin, _, staff := storeFixtureLogins(t, c, owner)
	request := func(path string, login storeLogin, status int) string {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, cfg.BaseURL+path, nil)
		if login.cookie != "" {
			r.AddCookie(&http.Cookie{Name: login.cookie, Value: login.token})
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s returned %d, expected %d: %s", path, w.Code, status, w.Body.String())
		}
		return w.Body.String()
	}
	zero := int64(0)
	save := func(key, locale string, input content.DraftInput) content.Result {
		t.Helper()
		out, err := c.Save(ctx, owner, key, locale, "", input)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	publish := func(key, locale, operation string, action content.Action) content.Result {
		t.Helper()
		out, err := c.ChangePublication(ctx, owner, key, locale, "", operation, action)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	const target = "stable-destination"
	en := save(target, "en", content.DraftInput{ExpectedVersion: &zero, Kind: "page", SourceLocale: "en",
		Slug: "contacts", Title: "Contact information", Markdown: "English details"})
	publish(target, "en", "publish", content.Action{ExpectedVersion: &en.Version, RevisionID: en.RevisionID})
	ar := save(target, "ar", content.DraftInput{ExpectedVersion: &zero, Kind: "page", SourceLocale: "en", SourceRevisionID: en.RevisionID,
		Slug: "arabic-contacts", Title: "معلومات التواصل", Markdown: "تفاصيل باللغة العربية"})
	review := publish(target, "ar", "review", content.Action{ExpectedVersion: &ar.Version, RevisionID: ar.RevisionID, SourceRevisionID: en.RevisionID})
	arLive := publish(target, "ar", "publish", content.Action{ExpectedVersion: &review.Version, RevisionID: ar.RevisionID})
	save("private-content", "en", content.DraftInput{ExpectedVersion: &zero, Kind: "article", SourceLocale: "en",
		Slug: "private-content", Title: "Private draft title", Markdown: "Private body"})
	course, err := c.SaveCollection(ctx, "restricted-course", "en", content.CollectionInput{
		ExpectedVersion: &zero, Kind: "learning", Slug: "restricted-course", Title: "Course", Visible: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	lesson := save("gated-content", "en", content.DraftInput{ExpectedVersion: &zero, Kind: "lesson", SourceLocale: "en",
		Slug: "restricted-lesson", Title: "Protected lesson title", Markdown: "Protected lesson body", CollectionKey: "restricted-course"})
	collection, err := c.Collection(ctx, "restricted-course")
	if err != nil || collection.Key == "" {
		t.Fatal(course, err)
	}
	plan, err := c.SavePlan(ctx, owner, "restricted-course", content.PlanInput{
		ExpectedVersion: &collection.Version, Members: []content.PlanMember{{Key: "gated-content"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.ApplyPlan(ctx, "restricted-course", content.ApplyPlanInput{ExpectedVersion: &plan.Version, PlanID: plan.PlanID}); err != nil {
		t.Fatal(err)
	}
	publish("gated-content", "en", "publish", content.Action{ExpectedVersion: &lesson.Version, RevisionID: lesson.RevisionID})
	if dest, err := c.ResourceDestination(ctx, resource.Reference{Kind: "lesson", Key: "gated-content"}, "en"); err != nil ||
		dest.URL != "" || dest.Title != "" || dest.Reason != "destination_unavailable" {
		t.Fatal("a published lesson teaser became a public resource destination", dest, err)
	}
	if choices, err := c.ReferenceChoices(ctx, "ar", "resource_content", "معلومات", ""); err != nil ||
		len(choices.Items) != 1 || choices.Items[0].Key != target || choices.Items[0].Kind != "page" {
		t.Fatal("typed picker did not find the localized title", choices, err)
	}
	doc, err := settings.Get(ctx, "site")
	if err != nil {
		t.Fatal(err)
	}
	var site siteconfig.Site
	if err := json.Unmarshal(doc.Snapshot, &site); err != nil {
		t.Fatal(err)
	}
	typed := resource.Reference{Kind: "page", Key: target, Fallback: "en"}
	site.HeaderMenu = &[]siteconfig.MenuItem{
		{ID: "information", Target: "resource", Resource: &typed},
		{ID: "private", Target: "resource", Resource: &resource.Reference{Kind: "article", Key: "private-content"}},
		{ID: "gated", Target: "resource", Resource: &resource.Reference{Kind: "lesson", Key: "gated-content"}},
	}
	apply := func() siteconfig.Document {
		t.Helper()
		raw, err := json.Marshal(site)
		if err != nil {
			t.Fatal(err)
		}
		input := siteconfig.Input{ExpectedVersion: &doc.Version, Snapshot: raw}
		preview, err := settings.Preview(ctx, "site", input)
		if err != nil {
			t.Fatal(err)
		}
		for _, requirement := range preview.Required {
			input.Reviews = append(input.Reviews, requirement.Review)
		}
		out, err := settings.Apply(ctx, owner, "site", input)
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	doc = apply()
	oldMenu := doc.RevisionID
	anon := storeLogin{}
	for _, item := range []struct{ path, link string }{
		{"/en", `href="/en/pages/contacts" lang="en" dir="auto">Contact information</a>`},
		{"/ar", `href="/ar/pages/arabic-contacts" lang="ar" dir="auto">معلومات التواصل</a>`},
	} {
		if html := request(item.path, anon, 200); !strings.Contains(html, item.link) || strings.Contains(html, "Private draft title") {
			t.Fatal("wrong localized menu projection", item.path)
		}
	}
	raw := request("/api/v1/public/site?locale=en", anon, 200)
	if strings.Contains(raw, target) || strings.Contains(raw, "private-content") || strings.Contains(raw, "Private draft title") ||
		strings.Contains(raw, "gated-content") || strings.Contains(raw, "Protected lesson title") {
		t.Fatal("private resource reference escaped the public site projection", raw)
	}

	in := content.DraftInput{ExpectedVersion: &zero, Kind: "page", SourceLocale: "en",
		Slug: "campaign-links", Title: "Historical campaign source", BodyFormat: content.BlockBodyFormat,
		PageBlocks: json.RawMessage(`{"version":1,"blocks":[{"id":"cta","type":"core.call_to_action","version":1,
			"properties":{"heading":"Registration","label":"Contact us","resource":{"kind":"page","key":"stable-destination","fallback_locale":"en"}}}]}`)}
	historical := save("campaign-links", "en", in)
	in.ExpectedVersion, in.Title = &historical.Version, "Live campaign source"
	live := save("campaign-links", "en", in)
	published := publish("campaign-links", "en", "publish", content.Action{ExpectedVersion: &live.Version, RevisionID: live.RevisionID})
	in.ExpectedVersion, in.Title = &published.Version, "Private campaign draft"
	draft := save("campaign-links", "en", in)
	site.FrontPages = siteconfig.Localized{"en": target, "ar": target}
	doc = apply()
	for _, code := range []string{"en", "ar"} {
		if html := request("/"+code+"/writing", anon, 200); !strings.Contains(html, `href="/`+code+`" lang="`+code+`" dir="auto"`) {
			t.Fatal("menu kept the old page address", code)
		}
	}
	if html := request("/en/pages/campaign-links", anon, 200); !strings.Contains(html, `href="/en" dir="auto" hreflang="en">Contact us</a>`) || strings.Contains(html, in.Title) {
		t.Fatal("CTA did not follow Home, or the draft title escaped")
	}
	publish(target, "ar", "unpublish", content.Action{ExpectedVersion: &arLive.Version, RevisionID: ar.RevisionID})
	if html := request("/ar/writing", anon, 200); !strings.Contains(html, `href="/en" lang="en" dir="auto">Contact information</a>`) ||
		strings.Contains(html, "معلومات التواصل") {
		t.Fatal("the unavailable translation failed to use the chosen visible fallback")
	}

	const usage = "/api/v1/owner/resource-usage?kind=page&key=stable-destination&fallback_locale=en"
	request(usage, anon, 401)
	request(usage, staff, 401)
	request("/api/v1/settings/history/"+oldMenu, anon, 401)
	request("/api/v1/settings/history/"+oldMenu, staff, 401)
	if old := request("/api/v1/settings/history/"+oldMenu, ownerLogin, 200); !strings.Contains(old, target) || strings.Contains(old, "front_pages") {
		t.Fatal("history link did not return the saved menu snapshot", old)
	}
	var report content.ResourceUsage
	if err := json.Unmarshal([]byte(request(usage, ownerLogin, 200)), &report); err != nil {
		t.Fatal(err)
	}
	if dest := report.Destinations["ar"]; dest.URL != "/en" || dest.Locale != "en" || dest.Reason != "translation_unpublished" {
		t.Fatal("owner report omitted the reason for the fallback", dest)
	}
	want := map[string][2]bool{historical.RevisionID: {false, false}, live.RevisionID: {false, true},
		draft.RevisionID: {true, false}, oldMenu: {false, false}, doc.RevisionID: {false, true}}
	for _, item := range report.Items {
		state, ok := want[item.Revision]
		if !ok || state != [2]bool{item.Draft, item.Live} {
			t.Fatal("unexpected usage state", item)
		}
		delete(want, item.Revision)
	}
	if len(want) != 0 {
		t.Fatal("missing saved sources in the usage report", want)
	}
}
