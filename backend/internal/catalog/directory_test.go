package catalog

import (
	"crypto/ed25519"
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/mbougarne/modawana/backend/internal/plugin"
)

func TestPluginDirectoryRequiresCurrentVerifiedIndex(t *testing.T) {
	root := t.TempDir()
	now := time.Date(2026, 12, 2, 12, 0, 0, 0, time.UTC)
	if got := PluginDirectory(root, now); got.State != "unconfigured" || len(got.Items) != 0 {
		t.Fatalf("unexpected directory before configuration: %+v", got)
	}
	pub, priv, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	folder := filepath.Join(root, "extension-catalog")
	if err := os.Mkdir(folder, 0700); err != nil {
		t.Fatal(err)
	}
	keys := keyring{Keys: map[string]string{"fixture": base64.StdEncoding.EncodeToString(pub)}}
	trustedFile := filepath.Join(folder, "trusted-keys.json")
	trusted := writeJSON(t, trustedFile, keys)
	indexFile := filepath.Join(folder, "catalog.json")
	signatureFile := filepath.Join(folder, "catalog.sig.json")
	entry := Entry{Kind: "plugin", ID: "calendar", Version: "1.0.0", APIVersion: 1, Bytes: 7, SHA256: digest([]byte("fixture")),
		Discovery: &Discovery{
			Title:      map[string]string{"en": "Calendar inbox", "ar": "صندوق المواعيد"},
			Purpose:    map[string]string{"en": "Organize booking requests"},
			Categories: map[string][]string{"fr": {"Réservations"}},
		}}
	future := entry
	future.Version, future.APIVersion = "2.0.0", plugin.HostAPIVersion+1
	reserved := entry
	reserved.ID = "store"
	theme := entry
	theme.Kind, theme.ID, theme.Discovery = "theme", "pack-example", nil
	current := index{Schema: 2, ExpiresAt: now.Add(time.Hour).Format(time.RFC3339), Entries: []Entry{entry, future, reserved, theme}}
	writeIndex := func(value index) ([]byte, []byte) {
		t.Helper()
		raw := writeJSON(t, indexFile, value)
		sig := writeJSON(t, signatureFile, signature{KeyID: "fixture", Signature: base64.StdEncoding.EncodeToString(ed25519.Sign(priv, raw))})
		return raw, sig
	}
	raw, sig := writeIndex(current)
	got := PluginDirectory(root, now)
	if got.State != "verified" || got.KeyID != "fixture" || len(got.Items) != 3 || !got.Items[0].Compatible || got.Items[1].Compatible || got.Items[2].Compatible ||
		got.Items[0].Discovery.Purpose["en"] != "Organize booking requests" || got.Items[0].Discovery.Title["ar"] != "صندوق المواعيد" {
		t.Fatalf("incorrect verified plugin projection: %+v", got)
	}
	if got := PluginDirectory(root, now.Add(time.Hour)); got.State != "expired" || got.ExpiresAt != current.ExpiresAt || len(got.Items) != 0 {
		t.Fatalf("expired directory exposed package entries: %+v", got)
	}
	if _, _, err := verify(raw, sig, trusted, now.Add(time.Hour)); err == nil {
		t.Fatal("the offline installer accepted an expired catalog")
	}
	if err := os.WriteFile(indexFile, append(raw, ' '), 0600); err != nil {
		t.Fatal(err)
	}
	if got := PluginDirectory(root, now); got.State != "invalid" || len(got.Items) != 0 {
		t.Fatalf("tampered catalog exposed entries: %+v", got)
	}
	legacy := entry
	legacy.Discovery = nil
	writeIndex(index{Schema: 1, ExpiresAt: current.ExpiresAt, Entries: []Entry{legacy}})
	if got := PluginDirectory(root, now); got.State != "verified" || len(got.Items) != 1 || got.Items[0].Discovery != nil {
		t.Fatalf("legacy index no longer works: %+v", got)
	}
	keys.Revoked = []string{"fixture"}
	writeJSON(t, trustedFile, keys)
	if got := PluginDirectory(root, now); got.State != "invalid" || len(got.Items) != 0 {
		t.Fatalf("revoked signer exposed entries: %+v", got)
	}
	keys.Revoked = nil
	writeJSON(t, trustedFile, keys)
	entry.Discovery.Title["invalid-locale"] = "Invalid locale"
	writeIndex(index{Schema: 2, ExpiresAt: current.ExpiresAt, Entries: []Entry{entry}})
	if got := PluginDirectory(root, now); got.State != "invalid" || len(got.Items) != 0 {
		t.Fatalf("invalid presentation metadata was accepted: %+v", got)
	}
}
