package operations

import (
	"encoding/json"
	"github.com/mbougarne/modawana/backend/internal/db"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestBackupReceiptSeparatesCopiesFromRestoreDrills(t *testing.T) {
	ctx := t.Context()
	root := t.TempDir()
	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}
	d, err := db.Open(ctx, root)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	makeFile := func(name, body string) string {
		t.Helper()
		p := filepath.Join(root, name)
		if err := os.WriteFile(p, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
		return p
	}
	const header = "age-encryption.org/v1\n"
	older := makeFile("private-location.zip.age", header+"older")
	newer := makeFile("newer.zip.age", header+"newer")
	commits := []string{strings.Repeat("a", 40), strings.Repeat("b", 40)}
	start := time.Unix(2000000000, 0)
	done := start.Add(time.Hour)
	old := start.Add(-48 * time.Hour)
	copyVerified := old.Add(time.Minute)
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	status := func(now time.Time) BackupStatus {
		t.Helper()
		value, err := ReadBackupStatus(ctx, d, now)
		check(err)
		return value
	}
	if value := status(start); value.Latest != nil || value.LastRestore != nil {
		t.Fatal("empty site has a receipt")
	}
	check(RecordBackupVerification(ctx, d, older, commits[0], old, copyVerified))
	check(RecordBackupVerification(ctx, d, older, commits[0], old, start))
	if r := status(start).Latest; !r.Stale || r.Restore != nil || r.VerifiedAt != copyVerified.Unix() {
		t.Fatal("stale copy must be untested and keep its original verification time")
	}
	for _, invalid := range []error{
		RecordBackupVerification(ctx, d, older, commits[1], old, start),
		RecordBackupVerification(ctx, d, makeFile("plain.zip", "unencrypted"), commits[0], old, start),
		RecordRestoreVerification(ctx, d, older, commits[1], start, done, ""),
		RecordRestoreVerification(ctx, d, newer, commits[0], start, done, ""),
		RecordRestoreVerification(ctx, d, older, commits[0], start, done, "private-location"),
		RecordRestoreVerification(ctx, d, older, commits[0], old, start, ""),
	} {
		if invalid == nil {
			t.Fatal("accepted invalid backup or restore evidence")
		}
	}
	check(RecordRestoreVerification(ctx, d, older, commits[0], start, done, "staff,paypal"))
	check(RecordRestoreVerification(ctx, d, older, commits[0], start, done.Add(time.Hour), "staff,paypal"))
	check(RecordBackupVerification(ctx, d, newer, commits[1], start, done))
	value := status(done)
	if value.Latest.Stale || value.Latest.Restore != nil || value.Latest.Release != commits[1] ||
		value.Latest.Age != 3600 || value.LastRestore.Release != commits[0] {
		t.Fatal("the latest copy must keep its own status alongside the older restore")
	}
	drill := value.LastRestore.Restore
	if drill.Elapsed != 3600 || drill.VerifiedAt != done.Unix() || drill.LossWindow != 172800 ||
		strings.Join(drill.Reconnect, ",") != "owner,staff,paypal" {
		t.Fatalf("incorrect restore details: %+v", drill)
	}
	raw, err := json.Marshal(value)
	check(err)
	digest, err := encryptedDigest(older)
	check(err)
	if strings.Contains(string(raw), digest) || strings.Contains(string(raw), older) {
		t.Fatal("receipt exposed evidence used for archive matching")
	}
	if status(start.Add(24*time.Hour)).Latest.Stale || !status(start.Add(24*time.Hour+time.Second)).Latest.Stale {
		t.Fatal("wrong stale backup threshold")
	}
}
