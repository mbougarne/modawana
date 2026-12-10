package httpserver

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/plugin"
	"github.com/mbougarne/modawana/backend/internal/portability"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
)

func TestDeclarativePluginBlockLifecycle(t *testing.T) {
	const slug = "builder-sampler"
	const public = "/en/pages/plugin-story"
	const blockType = slug + ".feature"
	ctx := t.Context()
	c, owner := newThemeContent(t)
	host := extension.NewHost(nil)
	c.Extensions = host
	runtime, err := plugin.NewRuntime(ctx, c.DB)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = runtime.Close(context.Background()) })
	plugins := &plugin.Service{DB: c.DB, Dir: t.TempDir(), Host: host, Runtime: runtime}
	folder := filepath.Join(plugins.Dir, slug)
	if err := os.Mkdir(folder, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(folder, "plugin.wasm"), []byte{0, 97, 115, 109, 1, 0, 0, 0}, 0600); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("../../../examples/plugins/builder-sampler/manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	manifest, err := plugin.ParseManifest(raw, slug)
	if err != nil {
		t.Fatal(err)
	}
	stage := func(m plugin.Manifest) plugin.Status {
		t.Helper()
		raw, err := json.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(folder, "manifest.json"), raw, 0600); err != nil {
			t.Fatal(err)
		}
		status, err := plugins.Status(ctx, slug)
		if err != nil || status.CandidateChecksum == "" {
			t.Fatal(status, err)
		}
		return status
	}
	allow := func(*sql.Tx) error { return nil }
	staged := stage(manifest)
	installation, err := plugins.ApproveCandidate(ctx, slug, staged.CandidateChecksum, 0, allow)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := host.BuilderSchema(blockType, 2); ok {
		t.Fatal("disabled approval advertised the schema")
	}
	enable := func(on bool) {
		t.Helper()
		installation, err = plugins.SetEnabled(ctx, slug, on, installation.RowVersion, allow)
		if err != nil {
			t.Fatal(err)
		}
	}
	enable(true)

	settings := &siteconfig.Service{DB: c.DB, Files: c.Files}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(c.DB, cfg)
	mediaService := media.New(c.DB, c.Files, c.Access)
	formService := &forms.Service{DB: c.DB}
	assets, err := LoadAssets(buildThemeFixture(t, true))
	if err != nil {
		t.Fatal(err)
	}
	handler := New(Options{Assets: assets, Config: cfg, Auth: a, SiteConfig: settings, Extensions: host,
		Domain: &Domain{Content: c, Auth: a, SiteConfig: settings, Media: mediaService, Forms: formService, Plugins: plugins}})
	token := strings.Repeat("p", 43)
	sum := sha256.Sum256([]byte(token))
	session, _ := db.NewID()
	now := time.Now()
	if _, err := c.DB.Exec(`INSERT INTO sessions(id,owner_id,token_hash,kind,auth_method,auth_version,authenticated_at,expires_at,last_seen_at)
		VALUES(?,?,?,'owner','passkey',1,?,?,?)`, session, owner, hex.EncodeToString(sum[:]), db.UTC(now), db.UTC(now.Add(time.Hour)), db.UTC(now)); err != nil {
		t.Fatal(err)
	}
	get := func(path string, private bool, want int) string {
		t.Helper()
		r := httptest.NewRequest("GET", cfg.BaseURL+path, nil)
		if private {
			r.AddCookie(&http.Cookie{Name: "__Host-owner", Value: token})
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s returned %d, want %d: %s", path, w.Code, want, w.Body.String())
		}
		return w.Body.String()
	}
	has := func(body string, wanted ...string) {
		t.Helper()
		for _, value := range wanted {
			if !strings.Contains(body, value) {
				t.Errorf("response is missing %q", value)
			}
		}
	}

	var picture bytes.Buffer
	if err := png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 12, 12))); err != nil {
		t.Fatal(err)
	}
	photo, err := mediaService.Upload(ctx, owner, "sampler.png", "image/png", "content", &picture)
	if err != nil {
		t.Fatal(err)
	}
	form, err := formService.Save(ctx, forms.Form{Key: "contact", Enabled: true, Definition: forms.Definition{
		Title: "Contact the studio", RetentionDays: 30, Fields: []forms.Field{{Key: "name", Label: "Name", Kind: "text", Required: true}},
	}})
	if err != nil {
		t.Fatal(err)
	}
	zero := int64(0)
	for _, record := range []struct{ key, title string }{{"visible-article", "A public reference"}, {"hidden-article", "A private reference"}} {
		saved, err := c.Save(ctx, owner, record.key, "en", "", content.DraftInput{ExpectedVersion: &zero, Kind: "article",
			SourceLocale: "en", Slug: record.key, Title: record.title, Markdown: "Reference article body"})
		if err != nil {
			t.Fatal(err)
		}
		if record.key == "visible-article" {
			if _, err := c.ChangePublication(ctx, owner, record.key, "en", "", "publish", content.Action{ExpectedVersion: &saved.Version, RevisionID: saved.RevisionID}); err != nil {
				t.Fatal(err)
			}
		}
	}

	valid := fmt.Sprintf(`{"title":"A <featured> story","details_label":"Story details","story":{"$type":"markdown","text":%q},
		"cover":{"$type":"image","media_id":%q,"alt":"A square"},
		"destination":{"$type":"link","resource":{"kind":"article","key":"hidden-article"}},"link_label":"Private destination",
		"edition":"field","minutes":3,"show_related":true,"related":"writing","products":"",
		"highlights":[{"heading":"First detail","note":"Details of the story"}],
		"form":{"$type":"form","form_key":"contact","form_version":%d}}`,
		"**A bold note** [Download](/media/"+photo.ID+")", photo.ID, form.Version)
	page := func(properties string) json.RawMessage {
		return json.RawMessage(fmt.Sprintf(`{"version":1,"blocks":[
			{"id":"core","type":"core.heading","version":1,"properties":{"text":"Core heading","level":2}},
			{"id":"notice","type":"builder-sampler.notice","version":1,"properties":{"text":"Existing plain notice"}},
			{"id":"feature","type":"builder-sampler.feature","version":2,"properties":%s}
		]}`, properties))
	}
	in := content.DraftInput{ExpectedVersion: &zero, Kind: "page", SourceLocale: "en", Slug: "plugin-story", Title: "Builder test", BodyFormat: content.BlockBodyFormat}
	for _, invalid := range []string{`{}`, `{"title":"Title","minutes":121}`, `{"title":"Title","edition":"missing"}`,
		`{"title":"Title","highlights":[{"note":"Missing required heading"}]}`, `{"title":"Title","unknown":true}`,
		`{"title":"Title","story":{"$type":"image","text":"Wrong type"}}`} {
		in.PageBlocks = page(invalid)
		if _, err := c.Save(ctx, owner, "plugin-story", "en", "", in); err == nil {
			t.Fatalf("invalid properties saved: %s", invalid)
		}
	}
	in.PageBlocks = page(valid)
	saved, err := c.Save(ctx, owner, "plugin-story", "en", "first-save", in)
	if err != nil {
		t.Fatal(err)
	}
	preview := "/en/admin/page-preview/plugin-story/en/" + saved.RevisionID + "?embedded=1"
	get(preview, false, 401)
	get(public, false, 404)
	get("/media/"+photo.ID, false, 404)
	body := get(preview, true, 200)
	has(body, "A &lt;featured&gt; story", "Existing plain notice", "Core heading", "<strong>A bold note</strong>", "First detail", "Field notes", `<fieldset disabled>`)
	publish := func(d content.Result) content.Result {
		t.Helper()
		result, err := c.ChangePublication(ctx, owner, "plugin-story", "en", "", "publish", content.Action{ExpectedVersion: &d.Version, RevisionID: d.RevisionID})
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	live := publish(saved)
	body = get(public, false, 200)
	has(body, "A &lt;featured&gt; story", "A public reference", "Existing plain notice", "Core heading", "A square")
	if strings.Contains(body, "hidden-article") || strings.Contains(body, "A private reference") || strings.Contains(body, "Private destination") {
		t.Fatal("a block projected a private resource")
	}
	get("/media/"+photo.ID, false, 200)
	placement := regexp.MustCompile(`name="block" type="hidden" value="(pform-[a-f0-9]+)"`).FindStringSubmatch(body)
	if len(placement) != 2 {
		t.Fatal("versioned form placement missing")
	}
	submission := forms.Submission{Reference: forms.Reference{Key: form.Key, Version: form.Version},
		Page: "plugin-story", Locale: "en", Revision: saved.RevisionID, Block: placement[1]}
	checkForm := func(valid bool) {
		t.Helper()
		tx, err := c.DB.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		if err := c.CheckPublishedForm(ctx, tx, submission); (err == nil) != valid {
			t.Fatalf("form availability %v: %v", valid, err)
		}
	}
	checkForm(true)
	enable(false)
	body = get(public, false, 200)
	has(body, "Core heading", "page-block-unavailable")
	if strings.Contains(body, "featured") || strings.Contains(body, "Existing plain notice") {
		t.Fatal("disabled blocks were still visible")
	}
	checkForm(false)
	enable(true)
	has(get(public, false, 200), "A &lt;featured&gt; story", "Existing plain notice")
	checkForm(true)

	changed := manifest.Contributions[0].Schema
	changed.Layout.Surface = "outlined"
	manifest.Version = "1.1.0"
	staged = stage(manifest)
	if _, err := plugins.ApproveCandidate(ctx, slug, staged.CandidateChecksum, installation.RowVersion, allow); !errors.Is(err, plugin.ErrManifest) {
		t.Fatal("an approved version changed without incrementing its block version", err)
	}
	manifest.Contributions[0].Version = 3
	changed.Fields[0].Key = "headline"
	changed.Layout.Children[0].Field = "headline"
	changed.Migrations = []extension.BlockMigration{{From: 2, Rename: map[string]string{"title": "headline"}, Drop: []string{"edition"}, Default: map[string]json.RawMessage{"intro": json.RawMessage(`"New introduction"`)}}}
	staged = stage(manifest)
	installation, err = plugins.ApproveCandidate(ctx, slug, staged.CandidateChecksum, installation.RowVersion, allow)
	if err != nil {
		t.Fatal(err)
	}
	enable(false)
	enable(true)
	has(get(public, false, 200), "A &lt;featured&gt; story", "Field notes", "Existing plain notice")
	// Play back the original idempotency key after approval changed.
	replay, err := c.Save(ctx, owner, "plugin-story", "en", "first-save", in)
	if err != nil || replay.RevisionID != saved.RevisionID {
		t.Fatal("original save was not replayed", replay, err)
	}
	in.ExpectedVersion = &live.Version
	migrated, err := c.Save(ctx, owner, "plugin-story", "en", "migrate-save", in)
	if err != nil {
		t.Fatal(err)
	}
	old, err := c.Historical(ctx, "plugin-story", "en", saved.RevisionID)
	if err != nil || !bytes.Equal(old.PageBlocks, in.PageBlocks) {
		t.Fatal("the original published artifact changed", err)
	}
	next, err := c.Historical(ctx, "plugin-story", "en", migrated.RevisionID)
	if err != nil || !bytes.Contains(next.PageBlocks, []byte(`"headline"`)) || bytes.Contains(next.PageBlocks, []byte(`"edition"`)) {
		t.Fatal("the new draft did not apply the declared migration", err)
	}
	has(get(public, false, 200), "Field notes")
	publish(migrated)
	body = get(public, false, 200)
	has(body, `data-surface="outlined"`, "New introduction", "Core heading", "Existing plain notice")
	if strings.Contains(body, "Field notes") {
		t.Fatal("the new published revision retained the dropped field")
	}

	var zip bytes.Buffer
	source := portability.Service{DB: c.DB, Files: c.Files}
	if err := source.Export(ctx, &zip); err != nil {
		t.Fatal(err)
	}
	target, targetOwner := newThemeContent(t)
	archive := filepath.Join(t.TempDir(), "builder.zip")
	if err := os.WriteFile(archive, zip.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	destination := portability.Service{DB: target.DB, Files: target.Files}
	if _, err := destination.Import(ctx, targetOwner, archive, nil); err != nil {
		t.Fatal(err)
	}
	imported, err := target.Draft(ctx, "plugin-story", "en")
	if err != nil || imported.PublishedID != "" || len(imported.Revision.Media) != 1 {
		t.Fatal("the import did not preserve a private block draft and its media", imported, err)
	}
	id := imported.Revision.Media[0].ID
	rawBlocks := imported.Revision.PageBlocks
	if id == photo.ID || !bytes.Contains(rawBlocks, []byte(id)) || bytes.Contains(rawBlocks, []byte(photo.ID)) ||
		!bytes.Contains(rawBlocks, []byte(`"builder-sampler.feature"`)) || !bytes.Contains(rawBlocks, []byte(`"core.heading"`)) {
		t.Fatal("media remapping lost or changed a builder block", string(rawBlocks))
	}
	projection, err := content.RenderPageBlocks(rawBlocks, content.PageBlockRenderOptions{Unavailable: "Unavailable"})
	if err != nil {
		t.Fatal(err)
	}
	has(string(projection), "Core heading", "Unavailable")
	if strings.Contains(string(projection), "featured") {
		t.Fatal("unavailable plugin content was rendered on the import target")
	}
}
