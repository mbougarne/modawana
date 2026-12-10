package httpserver

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/plugin"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

type pagePreviewExtension struct{}

func (pagePreviewExtension) Slug() string { return "editorial-notes" }
func (pagePreviewExtension) Register(r *extension.Registrar) error {
	label := extension.LocalizedText{"en": "Note"}
	if err := r.Contribution(extension.Contribution{
		Kind: extension.BuilderBlock, Key: "notice", Version: 1, Label: label, Target: "text_panel",
	}, nil); err != nil {
		return err
	}
	return r.Contribution(extension.Contribution{
		Kind: extension.PublicProjection, Key: "footer", Version: 1, Label: label, Target: "footer",
		Text: extension.LocalizedText{"en": "Editorial footer", "ar": "ملاحظة <عربية>"},
	}, nil)
}

func TestSavedPageAndArticlePreviews(t *testing.T) {
	ctx := t.Context()
	c, owner := newThemeContent(t)
	host := extension.NewHost(nil)
	if err := host.Install(pagePreviewExtension{}); err != nil {
		t.Fatal(err)
	}
	c.Extensions = host
	settings := &siteconfig.Service{DB: c.DB, Files: c.Files}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	mediaService := media.New(c.DB, c.Files, c.Access)
	assets, err := LoadAssets(buildThemeFixture(t, true))
	if err != nil {
		t.Fatal(err)
	}
	h := New(Options{Assets: assets, Config: cfg, Auth: a, SiteConfig: settings, Extensions: host,
		Domain: &Domain{Content: c, Auth: a, SiteConfig: settings, Media: mediaService, Plugins: &plugin.Service{DB: c.DB}}})
	raw := strings.Repeat("p", 43)
	sum := sha256.Sum256([]byte(raw))
	session, _ := db.NewID()
	now := time.Now()
	if _, err := c.DB.Exec(`INSERT INTO sessions(id,owner_id,token_hash,kind,auth_method,auth_version,authenticated_at,expires_at,last_seen_at)
		VALUES(?,?,?,'owner','passkey',1,?,?,?)`, session, owner, hex.EncodeToString(sum[:]), db.UTC(now), db.UTC(now.Add(time.Hour)), db.UTC(now)); err != nil {
		t.Fatal(err)
	}
	request := func(path string, withSession bool, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest("GET", "https://example.test"+path, nil)
		if withSession {
			r.AddCookie(&http.Cookie{Name: "__Host-owner", Value: raw})
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s: wanted %d, got %d: %s", path, status, w.Code, w.Body.String())
		}
		return w
	}
	pageBody := func(w *httptest.ResponseRecorder) string {
		t.Helper()
		_, body, found := strings.Cut(w.Body.String(), `<article class="public-reader public-reader-page"`)
		end := strings.LastIndex(body, "</article>")
		if !found || end < 0 {
			t.Fatal("standalone page markup missing")
		}
		return body[:end]
	}

	var imageBytes bytes.Buffer
	if err := png.Encode(&imageBytes, image.NewRGBA(image.Rect(0, 0, 12, 12))); err != nil {
		t.Fatal(err)
	}
	img, err := mediaService.Upload(ctx, owner, "hero.png", "image/png", "content", &imageBytes)
	if err != nil {
		t.Fatal(err)
	}
	t.Run("working canvas requires owner write authorization and creates no revision", func(t *testing.T) {
		const path = "/api/v1/content/page-canvas"
		const nonce = "aabbccddaabbccddaabbccddaabbccdd"
		payload := fmt.Sprintf(`{"key":"canvas-only","locale":"ar","title":"Working title","page_blocks":{"version":1,"blocks":[
			{"id":"incomplete","type":"core.image","version":1,"properties":{"media_id":"","alt":""}},
			{"id":"picture","type":"core.hero","version":1,"properties":{"heading":"<script>Working hero</script>","media_id":%q}},
			{"id":"note","type":"editorial-notes.notice","version":1,"properties":{"text":"Working extension"}}
		]}}`, img.ID)
		post := func(authorized, csrf bool, status int) *httptest.ResponseRecorder {
			t.Helper()
			r := httptest.NewRequest(http.MethodPost, "https://example.test"+path, strings.NewReader(payload))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("X-Preview-Style-Nonce", nonce)
			if authorized {
				r.AddCookie(&http.Cookie{Name: "__Host-owner", Value: raw})
			}
			if csrf {
				r.Header.Set("Origin", "https://example.test")
				r.Header.Set("X-CSRF-Token", storeDigest("csrf:"+raw))
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != status {
				t.Fatalf("canvas: got %d instead of %d: %s", w.Code, status, w.Body.String())
			}
			return w
		}
		post(false, false, http.StatusUnauthorized)
		post(true, false, http.StatusForbidden)
		res := post(true, true, http.StatusOK)
		var body struct{ HTML string }
		if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		for _, part := range []string{`lang="ar" dir="rtl"`, `data-block-id="incomplete"`, `class="public-notice"`, `&lt;script&gt;Working hero&lt;/script&gt;`, img.URL, "Working extension", `style-src 'self' 'nonce-` + nonce + `'`, `form-action 'none'`} {
			if !strings.Contains(body.HTML, part) {
				t.Errorf("canvas missing %q", part)
			}
		}
		if strings.Contains(body.HTML, "<script") || res.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("working preview should be scriptless and private")
		}
		var revisions int
		if err := c.DB.QueryRowContext(ctx, "SELECT count(*) FROM revisions").Scan(&revisions); err != nil || revisions != 0 {
			t.Fatalf("canvas persisted revisions: %d (%v)", revisions, err)
		}
	})
	zero := int64(0)
	const key = "builder"
	var sourceRevision string
	for _, tc := range []struct{ lang, slug, text string }{
		{"en", "builder", "Welcome"},
		{"fr", "bienvenue", "Bienvenue"},
		{"ar", "marhaban", "مرحباً"},
	} {
		draft := content.DraftInput{ExpectedVersion: &zero, Kind: "page", PageTemplate: "landing",
			Title: tc.text, Summary: "Summary", Slug: tc.slug, SourceLocale: "en", SourceRevisionID: sourceRevision,
			BodyFormat: content.BlockBodyFormat, PageBlocks: json.RawMessage(fmt.Sprintf(`{"version":1,
			"code":{"head":"<meta name=\"author\" content=\"A &amp; B\">","css":"#block-intro { color: #123456; }","javascript":"console.log('private preview script')"},
			"blocks":[
			{"id":"hero","type":"core.hero","version":1,"properties":{"heading":%q,"text":"Text","media_id":%q,"alt":"Shape"}},
			{"id":"heading","type":"core.heading","version":1,"properties":{"text":"A < B","level":3},"advanced":{"anchor":"intro","classes":["brand"],"hidden":["phone"]}},
			{"id":"note","type":"editorial-notes.notice","version":1,"properties":{"text":"<Editorial note>"}},
			{"id":"columns","type":"core.columns","version":1,"properties":{"columns":[[
				{"id":"copy","type":"core.markdown","version":1,"properties":{"markdown":"**Body**"}}
			],[
				{"id":"visual","type":"core.image","version":1,"properties":{"media_id":%q,"alt":"Photo"}}
			]]}},
			{"id":"button","type":"core.button","version":1,"properties":{"label":"Home","href":"/en"}},
			{"id":"cta","type":"core.call_to_action","version":1,"properties":{"heading":"Next","label":"Search","href":"/en/search"}},
			{"id":"posts","type":"core.content_list","version":1,"properties":{"section":"writing","limit":2}}
		]}`, tc.text, img.ID, img.ID))}
		saved, err := c.Save(ctx, owner, key, tc.lang, "", draft)
		if err != nil {
			t.Fatal(err)
		}
		previewPath := "/en/admin/page-preview/" + key + "/" + tc.lang + "/" + saved.RevisionID
		publicPath := "/" + tc.lang + "/pages/" + tc.slug
		request(previewPath, false, 401)
		if blocked := request(previewPath+"?embedded=1", false, 401); blocked.Header().Get("X-Frame-Options") != "DENY" {
			t.Fatal("unauthenticated preview can be framed")
		}
		request(publicPath, true, 404)
		if tc.lang == "en" {
			request(img.URL, false, 404)
			request(img.URL, true, 200)
		}
		preview := request(previewPath, true, 200)
		assertPageCode := func(w *httptest.ResponseRecorder) {
			t.Helper()
			html := w.Body.String()
			for _, marker := range []string{`<meta name="author" content="A &amp; B">`, `style id="page-custom-css" nonce="`,
				`[data-page-block-content] #block-intro{color:#123456;}`, `id="block-intro"`, "page-class-brand", "data-hide-phone"} {
				if !strings.Contains(html, marker) {
					t.Errorf("page missing %q", marker)
				}
			}
			if strings.Contains(html, "private preview script") {
				t.Error("script from the revision leaked into HTML")
			}
		}
		assertPageCode(preview)
		if !strings.Contains(preview.Header().Get("X-Robots-Tag"), "noindex") ||
			!strings.Contains(preview.Header().Get("Cache-Control"), "no-store") ||
			strings.Contains(preview.Body.String(), `rel="canonical"`) {
			t.Fatal("preview cache/index isolation missing")
		}
		if tc.lang == "ar" && !strings.Contains(preview.Body.String(), `<html lang="ar" dir="rtl">`) {
			t.Fatal("Arabic preview is not RTL")
		}
		if tc.lang == "ar" && !strings.Contains(preview.Body.String(), "ملاحظة &lt;عربية&gt;") {
			t.Fatal("Arabic footer projection missing or unescaped")
		}
		before := pageBody(preview)
		framed := request(previewPath+"?embedded=1", true, 200)
		policy := framed.Header().Get("Content-Security-Policy")
		if pageBody(framed) != before || preview.Header().Get("X-Frame-Options") != "DENY" ||
			framed.Header().Get("X-Frame-Options") != "SAMEORIGIN" || framed.Header().Get("Cache-Control") != "no-store" ||
			!strings.Contains(policy, "frame-ancestors 'self'; form-action 'none'") || strings.Contains(policy, "script-src") {
			t.Fatal("framed preview did not preserve the revision or its privacy boundaries")
		}
		for _, want := range []string{`data-page-template="landing"`, `<h3 dir="auto">A &lt; B</h3>`, "<strong>Body</strong>", "&lt;Editorial note&gt;", img.URL, `data-block-id="posts"`} {
			if !strings.Contains(before, want) {
				t.Fatalf("preview missing %q", want)
			}
		}

		action := content.Action{ExpectedVersion: &saved.Version, RevisionID: saved.RevisionID, SourceRevisionID: sourceRevision}
		if tc.lang != "en" {
			review, err := c.ChangePublication(ctx, owner, key, tc.lang, "", "review", action)
			if err != nil {
				t.Fatal(err)
			}
			action.ExpectedVersion = &review.Version
		}
		live, err := c.ChangePublication(ctx, owner, key, tc.lang, "", "publish", action)
		if err != nil {
			t.Fatal(err)
		}
		if tc.lang == "en" {
			sourceRevision = live.RevisionID
		}
		public := request(publicPath, false, 200)
		assertPageCode(public)
		if pageBody(public) != before ||
			!strings.Contains(public.Body.String(), `rel="canonical" href="https://example.test`+publicPath+`"`) {
			t.Fatal("publication diverged from the shared preview or lost its canonical URL")
		}
	}

	if err := c.Files.Exclusive(ctx, func() error { return c.Files.RemoveUploadLocked(img.File.Key) }); err != nil {
		t.Fatal(err)
	}
	draft, err := c.Draft(ctx, key, "en")
	if err != nil {
		t.Fatal(err)
	}
	action := content.Action{ExpectedVersion: &draft.Version, RevisionID: draft.Revision.ID}
	if _, err := c.ChangePublication(ctx, owner, key, "en", "", "publish", action); !errors.Is(err, content.ErrInvalid) {
		t.Fatal("publishing with a missing dependency must fail", err)
	}
	fr := request("/fr/pages/bienvenue", false, 200)
	if strings.Contains(fr.Body.String(), img.URL) || !strings.Contains(fr.Body.String(), "Bloc indisponible") {
		t.Fatal("a missing upload did not use the localized block fallback")
	}
	host.Uninstall("editorial-notes")
	body := request("/ar/pages/marhaban", false, 200).Body.String()
	if strings.Contains(body, "&lt;Editorial note&gt;") || strings.Contains(body, "ملاحظة &lt;عربية&gt;") || strings.Contains(body, "editorial-notes") {
		t.Fatal("disabled contributions still render")
	}
	impact := request("/api/v1/plugin-usage/editorial-notes", true, 200)
	var used content.ExtensionPageUses
	if err := json.Unmarshal(impact.Body.Bytes(), &used); err != nil || len(used.Items) != 3 {
		t.Fatal("missing affected page previews", impact.Body.String(), err)
	}
	arDraft, err := c.Draft(ctx, key, "ar")
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range used.Items {
		if item.Locale == "ar" && item.PreviewRevision != arDraft.Revision.ID {
			t.Fatal("affected page did not point to the saved Arabic draft", item)
		}
	}
	previewPath := "/en/admin/page-preview/" + key + "/ar/" + arDraft.Revision.ID
	preview := pageBody(request(previewPath, true, 200))
	if !strings.Contains(preview, "الكتلة غير متاحة لأن الإضافة editorial-notes غير متاحة.") ||
		strings.Contains(preview, "&lt;Editorial note&gt;") {
		t.Fatal("private preview didn't identify the missing plugin")
	}
	if err := host.Install(pagePreviewExtension{}); err != nil {
		t.Fatal(err)
	}
	if preview := pageBody(request(previewPath, true, 200)); !strings.Contains(preview, "&lt;Editorial note&gt;") {
		t.Fatal("re-enabling the plugin did not restore the saved block")
	}
	articleInput := content.DraftInput{ExpectedVersion: &zero, Kind: "article", SourceLocale: "ar",
		Slug: "exact-article", Title: "مراجعة محفوظة", Markdown: "## القسم\n\nExact saved article body."}
	saved, err := c.Save(ctx, owner, "exact-article", "ar", "", articleInput)
	if err != nil {
		t.Fatal(err)
	}
	articleInput.ExpectedVersion = &saved.Version
	articleInput.Markdown = "Newer body"
	if _, err := c.Save(ctx, owner, "exact-article", "ar", "", articleInput); err != nil {
		t.Fatal(err)
	}
	articlePreview := "/en/admin/article-preview/exact-article/ar/" + saved.RevisionID
	request(articlePreview, false, 401)
	response := request(articlePreview, true, 200)
	body = response.Body.String()
	if response.Header().Get("Cache-Control") != "no-store" ||
		!strings.Contains(response.Header().Get("X-Robots-Tag"), "noindex") ||
		!strings.Contains(body, `lang="ar" dir="rtl"`) ||
		!strings.Contains(body, "Exact saved article body.") ||
		!strings.Contains(body, `href="/ar/admin/editor/exact-article/ar"`) ||
		strings.Contains(body, "Newer body") {
		t.Fatal("article preview did not render the exact revision or return to its language editor")
	}
	recent := request("/api/v1/content/recent", true, 200)
	if !strings.Contains(recent.Body.String(), `"key":"exact-article"`) || strings.Contains(recent.Body.String(), "Newer body") {
		t.Fatal("recent drafts should include metadata without the body")
	}
	request("/api/v1/content/recent", false, 401)
}

func TestRendererKeepsUnsupportedBlockPropertiesOutOfHTML(t *testing.T) {
	doc := []byte(`{"version":1,"blocks":[{"id":"custom","type":"future.block","version":2,"properties":{"text":"Private imported data"}}]}`)
	html, err := content.RenderPageBlocks(doc, content.PageBlockRenderOptions{Unavailable: "Block unavailable"})
	if err != nil || !strings.Contains(string(html), "Block unavailable") || strings.Contains(string(html), "Private imported data") {
		t.Fatal(html, err)
	}
}
