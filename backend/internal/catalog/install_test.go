package catalog

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/ed25519"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/operations"
	"github.com/mbougarne/modawana/backend/internal/plugin"
	"github.com/mbougarne/modawana/backend/internal/storage"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

func TestCatalogApprovalAndRecovery(t *testing.T) {
	ctx := context.Background()
	root, inputs := filepath.Join(t.TempDir(), "data"), t.TempDir()
	database, err := db.Open(ctx, root)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	runtime, err := plugin.NewRuntime(ctx, database)
	if err != nil {
		t.Fatal(err)
	}
	defer runtime.Close(ctx)
	host := extension.NewHost(nil)
	plugins := &plugin.Service{DB: database, Dir: filepath.Join(root, "plugins"), Host: host, Runtime: runtime}
	themes := &theme.Service{DB: database, DataRoot: root}
	installer := Installer{Root: root, Plugins: plugins, Themes: themes}
	files, err := storage.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	defer files.Close()

	wasm := filepath.Join(inputs, "example.wasm")
	build := exec.Command("go", "build", "-trimpath", "-o", wasm, "../plugin/testdata/example")
	build.Env = append(os.Environ(), "GOOS=wasip1", "GOARCH=wasm", "CGO_ENABLED=0")
	if out, err := build.CombinedOutput(); err != nil {
		t.Fatalf("compile example: %s: %v", out, err)
	}
	module, err := os.ReadFile(wasm)
	if err != nil {
		t.Fatal(err)
	}
	pub, priv, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	req := Request{Index: filepath.Join(inputs, "index.json"), Signature: filepath.Join(inputs, "signature.json"),
		Keyring: filepath.Join(inputs, "keys.json"), Bundle: filepath.Join(inputs, "bundle.zip"),
		Kind: "plugin", ID: "example", Version: "1"}
	trusted := keyring{Keys: map[string]string{"test": base64.StdEncoding.EncodeToString(pub)}}
	writeJSON(t, req.Keyring, trusted)
	signBundle := func(payload []byte, api int, expires time.Time, details ...PackageDetails) {
		t.Helper()
		if err := os.WriteFile(req.Bundle, payload, 0600); err != nil {
			t.Fatal(err)
		}
		spec := index{Schema: 1, ExpiresAt: expires.Format(time.RFC3339), Entries: []Entry{{
			Kind: req.Kind, ID: req.ID, Version: req.Version, APIVersion: api, Bytes: int64(len(payload)), SHA256: digest(payload),
		}}}
		if len(details) > 0 {
			spec.Schema, spec.Entries[0].Details = 2, &details[0]
		}
		raw := writeJSON(t, req.Index, spec)
		writeJSON(t, req.Signature, signature{KeyID: "test", Signature: base64.StdEncoding.EncodeToString(ed25519.Sign(priv, raw))})
	}

	first := plugin.Manifest{SchemaVersion: 1, HostAPIVersion: 1, Slug: "example", Name: "Example", Version: "1",
		Module: "plugin.wasm", Capabilities: []string{"storage", "routes"}, Routes: []plugin.ManifestRoute{{Method: "GET", Path: "/hello", Public: true}}}
	firstZIP := pluginZIP(t, first, module)
	misleading := []string{"storage"}
	signBundle(firstZIP, 1, now.Add(time.Hour), PackageDetails{Permissions: &misleading})
	if _, err := installer.Run(ctx, req, "", now); err == nil {
		t.Fatal("installer accepted a signed access claim that differed from the bundle manifest")
	}
	exact := []string{"routes", "storage"}
	signBundle(firstZIP, 1, now.Add(time.Hour), PackageDetails{Permissions: &exact})
	if _, err := installer.Run(ctx, req, "", now); err != nil {
		t.Fatal("installer rejected matching schema 2 permissions", err)
	}
	signBundle(firstZIP, 1, now.Add(time.Hour))
	queued, err := plugins.QueueInstallRequest(ctx, req.ID, req.Version, digest(firstZIP))
	if err != nil {
		t.Fatal(err)
	}
	tracked := req
	tracked.RequestID = queued.ID
	review, err := installer.Run(ctx, tracked, "", now)
	if err != nil || review.Plugin.Candidate.Version != "1" || review.Plugin.Enabled {
		t.Fatal(review, err)
	}
	if _, err := installer.Run(ctx, tracked, strings.Repeat("a", 64), now); err == nil {
		t.Fatal("unreviewed install succeeded")
	}
	if failed, err := plugins.InstallRequest(ctx, queued.ID); err != nil || failed.State != "failed" || failed.Failure != "review_required" {
		t.Fatal("missing tracked review failure", failed, err)
	}
	if _, err := installer.Run(ctx, tracked, review.ReviewSHA256, now); err != nil {
		t.Fatal(err)
	}
	if replay, err := installer.Run(ctx, tracked, review.ReviewSHA256, now.Add(2*time.Hour)); err != nil || replay.ReviewSHA256 != review.ReviewSHA256 || replay.RequestID != queued.ID {
		t.Fatal("completed install did not replay exactly", replay, err)
	}
	if installed, err := plugins.InstallRequest(ctx, queued.ID); err != nil || installed.State != "installed" {
		t.Fatal("installed request was not committed", installed, err)
	}
	if status, err := plugins.Status(ctx, req.ID); err != nil || status.Enabled || status.RowVersion != 1 {
		t.Fatal("replayed install changed the first approval or enabled the plugin", status, err)
	}
	pass := func(tx *sql.Tx) error { return nil }
	record, err := plugins.SetEnabled(ctx, "example", true, 1, pass)
	if err != nil || !host.Installed("example") {
		t.Fatal(record, err)
	}
	// A real offline install uses a fresh host with no serving process.
	offline := &plugin.Service{DB: database, Dir: plugins.Dir, Host: extension.NewHost(nil), Runtime: runtime}
	installer.Plugins = offline

	req.Version = "2"
	next := first
	next.HostAPIVersion, next.Version = 2, req.Version
	next.Migrations = []plugin.Migration{{Name: "fail", Checksum: strings.Repeat("a", 64)}}
	nextZIP := pluginZIP(t, next, module)
	signBundle(nextZIP, 2, now.Add(time.Hour))
	upgradeRequest, err := offline.QueueInstallRequest(ctx, req.ID, req.Version, digest(nextZIP))
	if err != nil {
		t.Fatal(err)
	}
	tracked = req
	tracked.RequestID = upgradeRequest.ID
	review, err = installer.Run(ctx, tracked, "", now)
	if err != nil || !review.Plugin.Enabled || !review.Plugin.RequiresBackup || len(review.Plugin.Candidate.Migrations) != 1 || len(review.Plugin.Current.Migrations) != 0 {
		t.Fatal(review, err)
	}
	signBundle(append(bytes.Clone(nextZIP), 0), 2, now.Add(time.Hour))
	if _, err := installer.Run(ctx, tracked, review.ReviewSHA256, now); !errors.Is(err, errReviewChanged) {
		t.Fatal("different digest could use the original request", err)
	}
	signBundle(nextZIP, 2, now.Add(time.Hour))
	if _, err := installer.Run(ctx, tracked, review.ReviewSHA256, now); !errors.Is(err, plugin.ErrMigrationBackup) {
		t.Fatal("offline approval bypassed the migration backup", err)
	}
	var preUpgrade bytes.Buffer
	installer.BackupPluginUpgrade = func(ctx context.Context, reviewed plugin.CatalogReview) error {
		return operations.BackupPluginUpgrade(ctx, database, files, root, &preUpgrade, reviewed)
	}
	yetToApply := func() error {
		_, err := installer.Run(ctx, tracked, review.ReviewSHA256, now)
		return err
	}
	if err := files.Exclusive(ctx, yetToApply); !errors.Is(err, plugin.ErrMigration) {
		t.Fatal("failing migration accepted")
	}
	upgradeArchive, err := zip.NewReader(bytes.NewReader(preUpgrade.Bytes()), int64(preUpgrade.Len()))
	if err != nil {
		t.Fatal("upgrade did not preserve a recovery archive", err)
	}
	approvedManifest, err := upgradeArchive.Open("plugins/example/manifest.json")
	if err != nil {
		t.Fatal("backup omitted the installed plugin", err)
	}
	var backedUp plugin.Manifest
	err = json.NewDecoder(approvedManifest).Decode(&backedUp)
	approvedManifest.Close()
	if err != nil || backedUp.Version != "1" {
		t.Fatal("backup did not contain the pre-upgrade package", backedUp.Version, err)
	}
	if result, err := offline.InstallRequest(ctx, upgradeRequest.ID); err != nil || result.State != "failed" || result.Failure != "installation_failed" {
		t.Fatal("plugin approval rollback lost the failure status", result, err)
	}

	signBundle(nextZIP, plugin.HostAPIVersion+1, now.Add(time.Hour))
	if _, err := installer.Run(ctx, req, "", now); err == nil {
		t.Fatal("unsupported host API accepted")
	}
	signBundle(nextZIP, 2, now.Add(-time.Hour))
	if _, err := installer.Run(ctx, req, "", now); err == nil {
		t.Fatal("expired catalog accepted")
	}
	signBundle(nextZIP, 2, now.Add(time.Hour))
	trusted.Revoked = []string{"test"}
	writeJSON(t, req.Keyring, trusted)
	if _, err := installer.Run(ctx, req, "", now); err == nil {
		t.Fatal("revoked key accepted")
	}
	trusted.Revoked = nil
	writeJSON(t, req.Keyring, trusted)
	if err := os.WriteFile(req.Bundle, append(nextZIP, 0), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := installer.Run(ctx, req, "", now); err == nil {
		t.Fatal("tampered package accepted")
	}
	signBundle(nextZIP, 2, now.Add(time.Hour))
	raw, err := os.ReadFile(req.Index)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(req.Index, append(raw, ' '), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := installer.Run(ctx, req, "", now); err == nil {
		t.Fatal("tampered catalog accepted")
	}
	if err := offline.LoadEnabled(ctx); err != nil {
		t.Fatal(err)
	}
	status, err := offline.List(ctx)
	if err != nil || len(status) != 1 || status[0].Version != "1" || !status[0].Running {
		t.Fatal(status, err)
	}
	if _, err := database.Exec("INSERT INTO plugin_kv(plugin_id,key,value,updated_at) VALUES(?,?,?,?)", record.ID, "example", []byte("retained"), db.UTC(now)); err != nil {
		t.Fatal(err)
	}
	req.Version = "3"
	next.Version, next.Migrations = req.Version, nil
	signBundle(pluginZIP(t, next, module), 2, now.Add(time.Hour))
	offline = &plugin.Service{DB: database, Dir: plugins.Dir, Host: extension.NewHost(nil), Runtime: runtime}
	installer.Plugins = offline
	review, err = installer.Run(ctx, req, "", now)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := installer.Run(ctx, req, review.ReviewSHA256, now); err != nil {
		t.Fatal(err)
	}
	if err := offline.LoadEnabled(ctx); err != nil || !offline.Host.Installed("example") {
		t.Fatal("upgraded plugin failed to load", err)
	}
	if _, err := offline.SetEnabled(ctx, "example", false, record.RowVersion+1, pass); err != nil || offline.Host.Installed("example") {
		t.Fatal("disable failed", err)
	}

	req.Kind, req.ID, req.Version = "theme", "pack-example", "1"
	themeBytes := []byte(`{"api_version":1,"name":"Pack","layout":"{{template \"header\" .}}{{template \"content\" .}}{{template \"footer\" .}}","css":""}`)
	signBundle(themeBytes, 1, now.Add(time.Hour))
	review, err = installer.Run(ctx, req, "", now)
	if err != nil || review.CandidateTheme != "Pack" {
		t.Fatal(review, err)
	}
	if _, err := installer.Run(ctx, req, review.ReviewSHA256, now); err != nil {
		t.Fatal(err)
	}
	if _, err := themes.ApprovedPack(ctx, database, "pack-example"); err != nil {
		t.Fatal(err)
	}

	archive := filepath.Join(inputs, "backup.zip")
	out, err := os.Create(archive)
	if err != nil {
		t.Fatal(err)
	}
	err = operations.Backup(ctx, database, files, root, out)
	closeErr := out.Close()
	if err != nil || closeErr != nil {
		t.Fatal(err, closeErr)
	}
	restored := filepath.Join(t.TempDir(), "restored")
	if err := operations.Restore(ctx, archive, restored); err != nil {
		t.Fatal(err)
	}
	reopened, err := db.Open(ctx, restored)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	restoredPlugins := &plugin.Service{DB: reopened, Dir: filepath.Join(restored, "plugins")}
	status, err = restoredPlugins.List(ctx)
	if err != nil || len(status) != 1 || status[0].Version != "3" || status[0].Enabled || status[0].State != "installed" {
		t.Fatal(status, err)
	}
	var preserved string
	if err := reopened.QueryRow("SELECT value FROM plugin_kv WHERE plugin_id=? AND key='example'", record.ID).Scan(&preserved); err != nil || preserved != "retained" {
		t.Fatal(preserved, err)
	}
	if _, err := (&theme.Service{DB: reopened, DataRoot: restored}).ApprovedPack(ctx, reopened, "pack-example"); err != nil {
		t.Fatal(err)
	}
	if result, err := (&plugin.Service{DB: reopened}).InstallRequest(ctx, queued.ID); err != nil || result.State != "installed" {
		t.Fatal("restored database missed the tracked install", result, err)
	}

	req.Kind, req.ID, req.Version = "plugin", "example", "4"
	next.Version = req.Version
	stagedZIP := pluginZIP(t, next, module)
	signBundle(stagedZIP, 2, now.Add(time.Hour))
	staged, err := offline.QueueInstallRequest(ctx, req.ID, req.Version, digest(stagedZIP))
	if err != nil {
		t.Fatal(err)
	}
	tracked = req
	tracked.RequestID = staged.ID
	review, err = installer.Run(ctx, tracked, "", now)
	if err != nil {
		t.Fatal(err)
	}
	local := filepath.Join(offline.Dir, req.ID)
	if err := os.Mkdir(local, 0700); err != nil {
		t.Fatal(err)
	}
	writeJSON(t, filepath.Join(local, "manifest.json"), next)
	if err := os.WriteFile(filepath.Join(local, "plugin.wasm"), module, 0600); err != nil {
		t.Fatal(err)
	}
	tracked.LinkStaged = true
	if _, err := installer.Run(ctx, tracked, review.ReviewSHA256, now); err != nil {
		t.Fatal("could not link the prepared local directory", err)
	}
	linked, err := offline.InstallRequest(ctx, staged.ID)
	if err != nil || linked.State != "waiting" || linked.CandidateChecksum == "" {
		t.Fatal(linked, err)
	}
	if _, err := offline.ApproveCandidate(ctx, req.ID, linked.CandidateChecksum, review.Plugin.ExpectedVersion, pass); err != nil {
		t.Fatal("owner could not approve the linked candidate", err)
	}
	if result, err := offline.InstallRequest(ctx, staged.ID); err != nil || result.State != "installed" {
		t.Fatal("local approval did not complete the linked request", result, err)
	}
	if item, err := offline.DeclineInstallRequest(ctx, upgradeRequest.ID); err != nil || item.State != "declined" {
		t.Fatal("operator could not decline failed request", item, err)
	}
	tracked.RequestID = upgradeRequest.ID
	if _, err := installer.Run(ctx, tracked, "", now); !errors.Is(err, db.ErrVersionConflict) {
		t.Fatal("declined request could be reviewed again", err)
	}
}

func writeJSON(t *testing.T, file string, value any) []byte {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, raw, 0600); err != nil {
		t.Fatal(err)
	}
	return raw
}

func pluginZIP(t *testing.T, manifest plugin.Manifest, wasm []byte) []byte {
	t.Helper()
	raw, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	archive := zip.NewWriter(&output)
	for _, file := range []struct {
		name string
		data []byte
	}{{"manifest.json", raw}, {"plugin.wasm", wasm}} {
		entry, err := archive.Create(file.name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write(file.data); err != nil {
			t.Fatal(err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	return output.Bytes()
}
