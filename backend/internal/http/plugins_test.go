package httpserver

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/catalog"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/dashboard"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/outbox"
	"github.com/mbougarne/modawana/backend/internal/plugin"
)

var exampleWasmOnce sync.Once
var exampleWasm []byte
var exampleWasmErr error

func builtExampleWasm(t *testing.T) []byte {
	t.Helper()
	exampleWasmOnce.Do(func() {
		dir, err := os.MkdirTemp("", "plugin-wasm")
		if err != nil {
			exampleWasmErr = err
			return
		}
		defer os.RemoveAll(dir)
		out := filepath.Join(dir, "plugin.wasm")
		build := exec.Command("go", "build", "-o", out, "../plugin/testdata/example")
		build.Env = append(os.Environ(), "GOOS=wasip1", "GOARCH=wasm", "CGO_ENABLED=0")
		if raw, err := build.CombinedOutput(); err != nil {
			exampleWasmErr = err
			t.Log(string(raw))
			return
		}
		exampleWasm, exampleWasmErr = os.ReadFile(out)
	})
	if exampleWasmErr != nil {
		t.Fatal(exampleWasmErr)
	}
	return exampleWasm
}

func TestPluginRoutesOwnerBoundaryAndLifecycle(t *testing.T) {
	root := t.TempDir()
	if e := os.Chmod(root, 0700); e != nil {
		t.Fatal(e)
	}
	d, e := db.Open(context.Background(), root)
	if e != nil {
		t.Fatal(e)
	}
	defer d.Close()
	pluginDir := filepath.Join(root, "plugins", "example")
	if e = os.MkdirAll(pluginDir, 0700); e != nil {
		t.Fatal(e)
	}
	manifest, e := os.ReadFile(filepath.Join("..", "plugin", "testdata", "example", "manifest.json"))
	if e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(filepath.Join(pluginDir, "manifest.json"), manifest, 0600); e != nil {
		t.Fatal(e)
	}
	if e = os.WriteFile(filepath.Join(pluginDir, "plugin.wasm"), builtExampleWasm(t), 0600); e != nil {
		t.Fatal(e)
	}
	owner, _ := db.NewID()
	sid, _ := db.NewID()
	token := strings.Repeat("a", 43)
	hash := sha256.Sum256([]byte(token))
	csrf := sha256.Sum256([]byte("csrf:" + token))
	now := time.Now()
	if _, e = d.Exec("INSERT INTO owner(id,login_email) VALUES(?,?)", owner, "private@example.test"); e != nil {
		t.Fatal(e)
	}
	if _, e = d.Exec(`INSERT INTO sessions(id,owner_id,token_hash,kind,auth_method,auth_version,authenticated_at,expires_at,last_seen_at) VALUES(?,?,?,'owner','passkey',1,?,?,?)`, sid, owner, hex.EncodeToString(hash[:]), db.UTC(now), db.UTC(now.Add(time.Hour)), db.UTC(now)); e != nil {
		t.Fatal(e)
	}
	cfg := config.Config{BaseURL: "https://example.test"}
	a := auth.New(d, cfg)
	host := extension.NewHost(nil)
	runtime, e := plugin.NewRuntime(context.Background(), d)
	if e != nil {
		t.Fatal(e)
	}
	defer runtime.Close(context.Background())
	plugins := &plugin.Service{DB: d, Dir: filepath.Join(root, "plugins"), Host: host, Runtime: runtime}
	handler := New(Options{Config: cfg, Auth: a, Domain: &Domain{Auth: a, Extensions: host, Plugins: plugins, PluginCatalogRoot: root, Deliveries: &outbox.Worker{DB: d}, Dashboard: &dashboard.Service{DB: d}}})
	request := func(method, path, body string, cookie, withCSRF bool, retry ...string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "https://example.test"+path, bytes.NewBufferString(body))
		if body != "" {
			r.Header.Set("Content-Type", "application/json")
		}
		if cookie {
			r.AddCookie(&http.Cookie{Name: "__Host-owner", Value: token})
		}
		if withCSRF {
			r.Header.Set("X-CSRF-Token", hex.EncodeToString(csrf[:]))
			r.Header.Set("Origin", cfg.BaseURL)
		}
		if len(retry) == 1 {
			r.Header.Set("Idempotency-Key", retry[0])
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	stale := func() {
		t.Helper()
		if _, e := d.Exec("UPDATE sessions SET authenticated_at=?", db.UTC(now.Add(-31*time.Minute))); e != nil {
			t.Fatal(e)
		}
	}
	fresh := func() {
		t.Helper()
		if _, e := d.Exec("UPDATE sessions SET authenticated_at=?", db.UTC(time.Now())); e != nil {
			t.Fatal(e)
		}
	}
	for _, path := range []string{"/api/v1/extension-contributions", "/api/v1/plugin-usage/example", "/api/v1/plugin-change-review/example?action=disable"} {
		if w := request("GET", path, "", false, false); w.Code != 401 {
			t.Fatal(path, w.Code)
		}
	}
	if w := request("GET", "/api/v1/extension-contributions", "", true, false); w.Code != 200 ||
		w.Header().Get("Cache-Control") != "no-store" || strings.TrimSpace(w.Body.String()) != `{"items":[]}` {
		t.Fatal("extension catalog", w.Code, w.Body.String())
	}
	if w := request("GET", "/api/v1/plugin-deliveries", "", false, false); w.Code != 401 {
		t.Fatal("deliveries without session", w.Code)
	}
	if w := request("GET", "/api/v1/plugin-deliveries", "", true, false); w.Code != 200 ||
		w.Header().Get("Cache-Control") != "no-store" || strings.TrimSpace(w.Body.String()) != `{"items":[]}` {
		t.Fatal("owner deliveries", w.Code, w.Body.String())
	}
	if w := request("GET", "/api/v1/plugin-deliveries?plugin=example%2Fprivate", "", true, false); w.Code != 422 {
		t.Fatal("invalid delivery subscriber", w.Code)
	}
	const retryPath = "/api/v1/plugin-deliveries/00000000000000000000000000000001/retry"
	if w := request("POST", retryPath, "", true, false); w.Code != 403 {
		t.Fatal("retry without CSRF/origin", w.Code)
	}
	if w := request("POST", retryPath, "", true, true); w.Code != 409 {
		t.Fatal("retry for nonexistent job", w.Code)
	}
	const dashboardPath = "/api/v1/dashboard-layout"
	if w := request("GET", dashboardPath, "", false, false); w.Code != 401 {
		t.Fatal("dashboard layout without session", w.Code)
	}
	const layout = `{"scope":"personal","expected_version":0,"layout":{"home":"dashboard","appearance":{"theme":"slate"}}}`
	if w := request("PUT", dashboardPath, layout, true, false); w.Code != 403 {
		t.Fatal("dashboard layout without CSRF", w.Code)
	}
	if w := request("PUT", dashboardPath, layout, true, true); w.Code != 200 {
		t.Fatal("dashboard layout save", w.Code, w.Body.String())
	}
	if w := request("GET", dashboardPath, "", true, false); w.Code != 200 ||
		!strings.Contains(w.Body.String(), `"home":"dashboard"`) ||
		w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("private dashboard layout", w.Code, w.Body.String())
	}
	if w := request("GET", "/api/v1/plugins", "", false, false); w.Code != 401 {
		t.Fatal("list without session", w.Code)
	}
	if w := request("GET", "/api/v1/plugin-configuration/example", "", false, false); w.Code != 401 {
		t.Fatal("plugin configuration without session", w.Code)
	}
	if w := request("PUT", "/api/v1/plugin-configuration/example/secrets/token", `{"expected_version":1,"value":"test"}`, true, false); w.Code != 403 {
		t.Fatal("secret mutation without origin and CSRF", w.Code)
	}
	w := request("GET", "/api/v1/plugins", "", true, false)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"state":"available"`) {
		t.Fatal("list", w.Code, w.Body.String())
	}
	if w = request("POST", "/api/v1/plugins/example/install", `{"expected_version":0}`, true, false); w.Code != 403 {
		t.Fatal("install without CSRF/origin", w.Code)
	}
	stale()
	if w = request("POST", "/api/v1/plugins/example/install", `{"expected_version":0}`, true, true); w.Code != 403 {
		t.Fatal("install without recent reauthentication", w.Code, w.Body.String())
	}
	fresh()
	if w = request("POST", "/api/v1/plugins/example/install", `{"expected_version":0}`, true, true); w.Code != 200 {
		t.Fatal("install", w.Code, w.Body.String())
	}
	pub, priv, e := ed25519.GenerateKey(nil)
	if e != nil {
		t.Fatal(e)
	}
	folder := filepath.Join(root, "extension-catalog")
	if e = os.Mkdir(folder, 0700); e != nil {
		t.Fatal(e)
	}
	write := func(path string, data []byte) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(folder, path), data, 0600); err != nil {
			t.Fatal(err)
		}
	}
	write("trusted-keys.json", []byte(`{"keys":{"fixture":"`+base64.StdEncoding.EncodeToString(pub)+`"},"revoked":[]}`))
	const packageDigest = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	var previewImage bytes.Buffer
	if e = png.Encode(&previewImage, image.NewRGBA(image.Rect(0, 0, 2, 2))); e != nil {
		t.Fatal(e)
	}
	imageHash := sha256.Sum256(previewImage.Bytes())
	mediaDir := filepath.Join(folder, "media", packageDigest)
	if e = os.MkdirAll(mediaDir, 0700); e != nil {
		t.Fatal(e)
	}
	mediaName := filepath.Join("media", packageDigest, "inbox.png")
	write(mediaName, previewImage.Bytes())
	signedCatalog := func(expires time.Time) {
		t.Helper()
		permissions := []string{"storage"}
		entry := catalog.Entry{Kind: "plugin", ID: "calendar", Version: "1.0.0", APIVersion: 1, Bytes: 7, SHA256: packageDigest,
			Discovery: &catalog.Discovery{Purpose: map[string]string{"en": "Handle booking requests"}},
			Details: &catalog.PackageDetails{Maintainer: "Fixture publisher", License: "MIT", Permissions: &permissions,
				ReleaseNotes: map[string]string{"ar": "الإصدار الأول"}, Examples: []catalog.Example{{
					Image: &catalog.ExampleImage{Name: "inbox.png", SHA256: hex.EncodeToString(imageHash[:]), Bytes: int64(previewImage.Len()), Alt: map[string]string{"en": "Calendar inbox"}},
				}},
			}}
		index, err := json.Marshal(map[string]any{"schema": 2, "expires_at": expires.UTC().Format(time.RFC3339), "entries": []catalog.Entry{entry}})
		if err != nil {
			t.Fatal(err)
		}
		write("catalog.json", index)
		write("catalog.sig.json", []byte(`{"key_id":"fixture","signature":"`+base64.StdEncoding.EncodeToString(ed25519.Sign(priv, index))+`"}`))
	}
	checkDirectory := func(state string, count int) {
		t.Helper()
		read := request("GET", "/api/v1/plugins", "", true, false)
		var list struct {
			Items   []plugin.Status   `json:"items"`
			Catalog catalog.Directory `json:"catalog"`
		}
		if read.Code != 200 || read.Header().Get("Cache-Control") != "no-store" || json.Unmarshal(read.Body.Bytes(), &list) != nil ||
			len(list.Items) != 1 || list.Items[0].Slug != "example" || list.Items[0].State != "installed" ||
			list.Catalog.State != state || len(list.Catalog.Items) != count {
			t.Fatalf("local inventory and catalog were not projected together: %d %s", read.Code, read.Body.String())
		}
	}
	signedCatalog(now.Add(time.Hour))
	checkDirectory("verified", 1)
	const details = pluginPackagesAPI + "catalog/calendar/v-1.0.0/" + packageDigest
	for _, path := range []string{details, details + "/media/inbox.png", pluginPackagesAPI + "local/example"} {
		if read := request("GET", path, "", false, false); read.Code != 401 {
			t.Fatal("package details or media disclosed without owner session", path, read.Code)
		}
	}
	if read := request("GET", details, "", true, false); read.Code != 200 || read.Header().Get("Cache-Control") != "no-store" ||
		!strings.Contains(read.Body.String(), "Fixture publisher") || !strings.Contains(read.Body.String(), "الإصدار الأول") {
		t.Fatal("exact catalog release metadata missing", read.Code, read.Body.String())
	}
	if read := request("GET", pluginPackagesAPI+"local/example", "", true, false); read.Code != 200 ||
		!strings.Contains(read.Body.String(), `"state":"installed"`) || strings.Contains(read.Body.String(), "Fixture publisher") {
		t.Fatal("legacy package detail mixed in catalog metadata", read.Code, read.Body.String())
	}
	for _, path := range []string{strings.Replace(details, packageDigest, strings.Repeat("b", 64), 1), details + "/media/undeclared.png"} {
		if read := request("GET", path, "", true, false); read.Code != 404 {
			t.Fatal("unverified package selection resolved", path, read.Code)
		}
	}
	mediaURL := details + "/media/inbox.png"
	if read := request("GET", mediaURL, "", true, false); read.Code != 200 || read.Header().Get("Content-Type") != "image/png" || !bytes.Equal(read.Body.Bytes(), previewImage.Bytes()) {
		t.Fatal("approved media bytes did not resolve", read.Code)
	}
	write(mediaName, bytes.Repeat([]byte{'x'}, previewImage.Len()))
	if read := request("GET", mediaURL, "", true, false); read.Code != 404 {
		t.Fatal("changed media remained available", read.Code)
	}
	write(mediaName, previewImage.Bytes())
	if read := request("GET", "/api/v1/plugins", "", false, false); read.Code != 401 || strings.Contains(read.Body.String(), "calendar") {
		t.Fatal("catalog disclosed without an owner session", read.Code)
	}
	if read := request("POST", "/api/v1/plugins/calendar/install", `{"expected_version":0}`, true, true); read.Code == 200 {
		t.Fatal("catalog discovery installed a bundle without a local candidate")
	}
	requestURL := details + "/request"
	if result := request("POST", requestURL, `{}`, false, false); result.Code != 401 {
		t.Fatal("request endpoint accepted an anonymous request", result.Code)
	}
	if result := request("POST", requestURL, `{}`, true, false); result.Code != 403 {
		t.Fatal("request endpoint accepted missing CSRF", result.Code)
	}
	created := request("POST", requestURL, `{}`, true, true)
	var queued plugin.InstallRequest
	if created.Code != 200 || json.Unmarshal(created.Body.Bytes(), &queued) != nil || queued.State != "waiting" || queued.Digest != packageDigest {
		t.Fatal("valid request failed", created.Code, created.Body.String())
	}
	if again := request("POST", requestURL, `{}`, true, true); again.Code != 200 || !bytes.Equal(again.Body.Bytes(), created.Body.Bytes()) {
		t.Fatal("replayed request did not return one record", again.Code, again.Body.String())
	}
	if read := request("GET", pluginRequestsAPI, "", false, false); read.Code != 401 {
		t.Fatal("requests list disclosed anonymously", read.Code)
	}
	if read := request("GET", pluginRequestsAPI, "", true, false); read.Code != 200 || strings.Count(read.Body.String(), queued.ID) != 1 {
		t.Fatal("requests list did not contain the request", read.Code, read.Body.String())
	}
	signedCatalog(now.Add(-time.Hour))
	checkDirectory("expired", 0)
	for _, path := range []string{details, mediaURL} {
		if read := request("GET", path, "", true, false); read.Code != 404 {
			t.Fatal("expired package remained available", path, read.Code)
		}
	}
	if again := request("POST", requestURL, `{}`, true, true); again.Code != 200 || !bytes.Equal(again.Body.Bytes(), created.Body.Bytes()) {
		t.Fatal("expired catalog hid exact request replay", again.Code, again.Body.String())
	}
	if other := request("POST", strings.Replace(requestURL, packageDigest, strings.Repeat("b", 64), 1), `{}`, true, true); other.Code != 404 {
		t.Fatal("expired catalog accepted a new digest", other.Code)
	}
	var record struct {
		Enabled    bool  `json:"enabled"`
		RowVersion int64 `json:"row_version"`
	}
	if e = json.Unmarshal(w.Body.Bytes(), &record); e != nil || record.Enabled {
		t.Fatal("install response", w.Body.String())
	}
	// Approved but not enabled: nothing executes, publicly or for the owner.
	if w = request("GET", "/plugins/example/hello", "", false, false); w.Code != 404 {
		t.Fatal("disabled public route served", w.Code)
	}
	stale()
	if w = request("POST", "/api/v1/plugins/example/enable", `{"expected_version":1}`, true, true); w.Code != 403 {
		t.Fatal("enable without recent reauthentication", w.Code)
	}
	fresh()
	if w = request("POST", "/api/v1/plugins/example/enable", `{"expected_version":9}`, true, true); w.Code != 409 {
		t.Fatal("enable with stale version", w.Code, w.Body.String())
	}
	if w = request("POST", "/api/v1/plugins/example/enable", `{"expected_version":1}`, true, true); w.Code != 200 {
		t.Fatal("enable", w.Code, w.Body.String())
	}
	w = request("GET", "/plugins/example/hello", "", false, false)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"plugin":"example"`) || !strings.Contains(w.Body.String(), `"owner":false`) {
		t.Fatal("public route", w.Code, w.Body.String())
	}
	if contentType := w.Header().Get("Content-Type"); contentType != "application/json; charset=utf-8" {
		t.Fatal("public route content type", contentType)
	}
	if w = request("POST", "/plugins/example/hello", "", false, false); w.Code != 405 {
		t.Fatal("public write", w.Code)
	}
	if w = request("GET", "/api/v1/plugins/example/info", "", false, false); w.Code != 401 {
		t.Fatal("owner route without session", w.Code)
	}
	w = request("GET", "/api/v1/plugins/example/info", "", true, false)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"owner":true`) {
		t.Fatal("owner route", w.Code, w.Body.String())
	}
	w = request("POST", "/api/v1/plugins/example/info", `{"note":"hi"}`, true, true)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"body_len":13`) {
		t.Fatal("owner write route", w.Code, w.Body.String())
	}
	if w = request("POST", "/api/v1/plugins/example/info", `{"note":"hi"}`, true, false); w.Code != 403 {
		t.Fatal("owner write route without CSRF", w.Code)
	}
	if w = request("GET", "/api/v1/plugins/example/absent", "", true, false); w.Code != 404 {
		t.Fatal("unregistered owner route", w.Code)
	}
	reviewChange := func(action string) plugin.ChangeReview {
		t.Helper()
		w := request("GET", "/api/v1/plugin-change-review/example?action="+action, "", true, false)
		var review plugin.ChangeReview
		if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" ||
			json.Unmarshal(w.Body.Bytes(), &review) != nil || review.InstallID == "" {
			t.Fatal("review", action, w.Code, w.Body.String())
		}
		return review
	}
	applyChange := func(action string, review plugin.ChangeReview, status int) {
		t.Helper()
		body, err := json.Marshal(map[string]any{"install_id": review.InstallID, "expected_version": review.ExpectedVersion,
			"candidate_checksum": review.CandidateChecksum})
		if err != nil {
			t.Fatal(err)
		}
		w := request("POST", "/api/v1/plugins/example/"+action, string(body), true, true)
		if w.Code != status {
			t.Fatal("apply", action, w.Code, w.Body.String())
		}
	}
	stageVersion := func(version string) {
		t.Helper()
		candidate := bytes.Replace(manifest, []byte(`"0.1.0"`), []byte(`"`+version+`"`), 1)
		if err := os.WriteFile(filepath.Join(pluginDir, "manifest.json"), candidate, 0600); err != nil {
			t.Fatal(err)
		}
	}
	oldDisable := reviewChange("disable")
	stageVersion("0.2.0")
	update := reviewChange("install")
	if update.Current.Version != "0.1.0" || update.Candidate == nil || update.Candidate.Version != "0.2.0" ||
		update.CandidateChecksum == "" || update.CandidateChecksum == update.CurrentChecksum {
		t.Fatal("review didn't distinguish versions", update)
	}
	stageVersion("0.3.0")
	applyChange("install", update, 409)
	if got := reviewChange("install"); got.Current.Version != "0.1.0" || got.Candidate.Version != "0.3.0" {
		t.Fatal("stale change affected approval", got)
	} else {
		applyChange("install", got, 200)
	}
	applyChange("disable", oldDisable, 409)
	disable := reviewChange("disable")
	if w = request("POST", "/api/v1/plugins/example/disable", `{"expected_version":3}`, true, true); w.Code != 409 {
		t.Fatal("disable without install identity", w.Code, w.Body.String())
	}
	applyChange("disable", disable, 200)
	if disable.ExpectedVersion != 3 {
		t.Fatal("disable review used the wrong revision", disable.ExpectedVersion)
	}
	if w = request("GET", "/plugins/example/hello", "", false, false); w.Code != 404 {
		t.Fatal("disabled plugin served", w.Code)
	}
	applyChange("remove", reviewChange("remove"), 200)
	w = request("GET", "/api/v1/plugins", "", true, false)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"state":"available"`) {
		t.Fatal("list after removal", w.Code, w.Body.String())
	}
	t.Run("record workspace", func(t *testing.T) {
		const slug = "records-example"
		const path = pluginWorkspacesAPI + slug
		pack := filepath.Join(root, "plugins", slug)
		if err := os.MkdirAll(pack, 0700); err != nil {
			t.Fatal(err)
		}
		declaration := `{"schema_version":1,"host_api_version":7,"slug":"records-example","name":"Record example","version":"1","module":"plugin.wasm","capabilities":["workspace"],"workspace":{
			"version":1,"key":"requests","label":{"en":"Requests","ar":"الطلبات"},"title_field":"name","initial_state":"pending",
			"fields":[{"key":"name","type":"text","required":true,"label":{"en":"Name"}},{"key":"email","type":"email","label":{"en":"Email"}}],
			"states":[{"key":"pending","label":{"en":"Pending"}},{"key":"confirmed","label":{"en":"Confirmed"}}],
			"actions":[{"key":"confirm","from":["pending"],"to":"confirmed","label":{"en":"Confirm"}},{"key":"reopen","from":["confirmed"],"to":"pending","label":{"en":"Reopen"}}]}}`
		for _, invalid := range []string{
			strings.Replace(declaration, `"host_api_version":7`, `"host_api_version":6`, 1),
			strings.Replace(declaration, `["workspace"]`, `[]`, 1),
			strings.Replace(declaration, `"to":"confirmed"`, `"to":"unknown"`, 1),
		} {
			if _, err := plugin.ParseManifest([]byte(invalid), slug); err == nil {
				t.Fatal("invalid workspace manifest was accepted")
			}
		}
		if err := os.WriteFile(filepath.Join(pack, "manifest.json"), []byte(declaration), 0600); err != nil {
			t.Fatal(err)
		}
		// Workspace actions are host-rendered. The fixture module has no imports or exports.
		if err := os.WriteFile(filepath.Join(pack, "plugin.wasm"), []byte("\x00asm\x01\x00\x00\x00"), 0600); err != nil {
			t.Fatal(err)
		}
		ctx := context.Background()
		check := func(*sql.Tx) error { return nil }
		install, err := plugins.Approve(ctx, slug, 0, check)
		if err != nil {
			t.Fatal(err)
		}
		perform := func(method, route, body string, cookie, csrf bool, code int, retry ...string) []byte {
			t.Helper()
			response := request(method, route, body, cookie, csrf, retry...)
			if response.Code != code {
				t.Fatalf("%s %s: got %d, want %d: %s", method, route, response.Code, code, response.Body.String())
			}
			return response.Body.Bytes()
		}
		perform("GET", path, "", false, false, 401)
		perform("GET", path, "", true, false, 404)
		install, err = plugins.SetEnabled(ctx, slug, true, install.RowVersion, check)
		if err != nil {
			t.Fatal(err)
		}
		packageBody := perform("GET", pluginPackagesAPI+"local/"+slug, "", true, false, 200)
		if !bytes.Contains(packageBody, []byte(`"workspace":true`)) {
			t.Fatal("enabled package has no workspace link", string(packageBody))
		}
		create := plugin.WorkspaceInput{InstallID: install.ID, InstallVersion: install.RowVersion,
			Action: "create", Fields: map[string]string{"name": "Private owner entry", "email": "person@example.test"}}
		encode := func(in plugin.WorkspaceInput) string {
			t.Helper()
			raw, err := json.Marshal(in)
			if err != nil {
				t.Fatal(err)
			}
			return string(raw)
		}
		perform("POST", path, encode(create), true, false, 403, "create")
		invalid := create
		invalid.Fields = map[string]string{"name": "Entry", "email": "bad email", "other": "value"}
		perform("POST", path, encode(invalid), true, true, 422, "create")
		created := perform("POST", path, encode(create), true, true, 200, "create")
		if replay := perform("POST", path, encode(create), true, true, 200, "create"); !bytes.Equal(replay, created) {
			t.Fatal("create retry changed its response")
		}
		var item plugin.WorkspaceRecord
		if err := json.Unmarshal(created, &item); err != nil || item.Version != 1 || item.State != "pending" {
			t.Fatalf("unexpected record %+v: %v", item, err)
		}
		detail := path + "/" + item.ID
		perform("GET", detail, "", false, false, 401)
		perform("GET", pluginWorkspacesAPI+"example/"+item.ID, "", true, false, 404)
		pending := perform("GET", path+"?state=pending", "", true, false, 200)
		if bytes.Count(pending, []byte(item.ID)) != 1 || bytes.Contains(pending, []byte("person@example.test")) {
			t.Fatal("unexpected pending list", string(pending))
		}
		transition := plugin.WorkspaceInput{InstallID: install.ID, InstallVersion: install.RowVersion,
			Action: "confirm", RecordID: item.ID, ExpectedVersion: item.Version}
		confirmed := perform("POST", path, encode(transition), true, true, 200, "confirm")
		perform("POST", path, encode(transition), true, true, 409, "stale")
		pending = perform("GET", path+"?state=pending", "", true, false, 200)
		if bytes.Contains(pending, []byte(item.ID)) {
			t.Fatal("confirmed record stayed in pending list")
		}
		reopen := transition
		reopen.Action, reopen.ExpectedVersion = "reopen", 2
		perform("POST", path, encode(reopen), true, true, 409, "confirm")
		perform("POST", path, encode(reopen), true, true, 200, "reopen")
		if replay := perform("POST", path, encode(transition), true, true, 200, "confirm"); !bytes.Equal(replay, confirmed) {
			t.Fatal("transition replay returned a later state")
		}
		install, err = plugins.SetEnabled(ctx, slug, false, install.RowVersion, check)
		if err != nil {
			t.Fatal(err)
		}
		perform("GET", detail, "", true, false, 404)
		perform("POST", path, encode(transition), true, true, 404, "confirm")
		install, err = plugins.SetEnabled(ctx, slug, true, install.RowVersion, check)
		if err != nil {
			t.Fatal(err)
		}
		if body := perform("GET", detail, "", true, false, 200); !bytes.Contains(body, []byte(`"version":3`)) {
			t.Fatal("disabled record was lost or replayed", string(body))
		}
		perform("POST", path, encode(create), true, true, 409, "new-create")
		if _, err := d.Exec("UPDATE sessions SET revoked_at=? WHERE id=?", db.UTC(time.Now()), sid); err != nil {
			t.Fatal(err)
		}
		perform("GET", detail, "", true, false, 401)
		perform("POST", path, encode(transition), true, true, 401, "confirm")
	})
}
