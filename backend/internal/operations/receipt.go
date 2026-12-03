package operations

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"github.com/mbougarne/modawana/backend/internal/bundle"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const backupTargetSeconds = 24 * 60 * 60

var releaseCommit = regexp.MustCompile(`^[0-9a-f]{40}$`)

type RestoreReceipt struct {
	VerifiedAt int64    `json:"verified_at"`
	Elapsed    int64    `json:"elapsed_seconds"`
	LossWindow int64    `json:"data_loss_window_seconds"`
	Reconnect  []string `json:"reconnect"`
}

type BackupReceipt struct {
	Release           string          `json:"release"`
	SnapshotStartedAt int64           `json:"snapshot_started_at"`
	VerifiedAt        int64           `json:"verified_at"`
	Age               int64           `json:"age_seconds"`
	Stale             bool            `json:"stale"`
	Restore           *RestoreReceipt `json:"restore,omitempty"`
}

type BackupStatus struct {
	Latest      *BackupReceipt `json:"latest"`
	LastRestore *BackupReceipt `json:"last_restore"`
}

func encryptedDigest(path string) (string, error) {
	invalid := errors.New("expected a private binary age archive")
	if !filepath.IsAbs(path) {
		return "", invalid
	}
	st, err := os.Lstat(path)
	const maxEncryptedBytes = bundle.MaxBytes + 64<<20
	if err != nil || !st.Mode().IsRegular() || st.Mode().Perm()&0077 != 0 || st.Size() > maxEncryptedBytes {
		return "", invalid
	}
	f, err := os.Open(path)
	if err != nil {
		return "", invalid
	}
	defer f.Close()
	current, err := f.Stat()
	if err != nil || !os.SameFile(st, current) {
		return "", invalid
	}
	var header [len("age-encryption.org/v1\n")]byte
	if _, err = io.ReadFull(f, header[:]); err != nil || string(header[:]) != "age-encryption.org/v1\n" {
		return "", invalid
	}
	h := sha256.New()
	h.Write(header[:])
	n, err := io.Copy(h, io.LimitReader(f, maxEncryptedBytes))
	if err != nil || n == 0 || n+int64(len(header)) != st.Size() {
		return "", invalid
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// RecordBackupVerification records the operator's attestation after encrypted transfer.
func RecordBackupVerification(ctx context.Context, d *sql.DB, archive, release string, started, verified time.Time) error {
	if !releaseCommit.MatchString(release) || started.Unix() <= 0 || started.After(verified) {
		return errors.New("expected an exact release commit and a snapshot start no later than verification")
	}
	digest, err := encryptedDigest(archive)
	if err != nil {
		return err
	}
	var recordedRelease string
	var recordedStart int64
	err = d.QueryRowContext(ctx, `INSERT INTO backup_receipts(digest,release,snapshot_started_at,backup_verified_at)
		VALUES(?,?,?,?) ON CONFLICT(digest) DO UPDATE SET digest=excluded.digest
		RETURNING release,snapshot_started_at`, digest, release, started.Unix(), verified.Unix()).Scan(&recordedRelease, &recordedStart)
	if err != nil {
		return err
	}
	if recordedRelease != release || recordedStart != started.Unix() {
		return errors.New("backup verification already recorded with different metadata")
	}
	return nil
}

// RecordRestoreVerification accepts only a previously recorded encrypted copy
// and the same release, after the operator has completed the isolated drill.
func RecordRestoreVerification(ctx context.Context, d *sql.DB, archive, release string, started, verified time.Time, reconnect string) error {
	if !releaseCommit.MatchString(release) || started.Unix() <= 0 || started.After(verified) {
		return errors.New("expected an exact release commit and a drill start no later than verification")
	}
	seen := map[string]bool{"owner": true}
	services := []string{"owner"}
	if reconnect != "" {
		for _, service := range strings.Split(reconnect, ",") {
			switch service {
			case "staff", "publisher", "social", "editorial", "plugin-secrets", "paypal":
				if !seen[service] {
					services = append(services, service)
					seen[service] = true
				}
			default:
				return errors.New("unknown reconnect service")
			}
		}
	}
	digest, err := encryptedDigest(archive)
	if err != nil {
		return err
	}
	servicesValue := strings.Join(services, ",")
	result, err := d.ExecContext(ctx, `UPDATE backup_receipts SET restore_started_at=?,
		restore_verified_at=CASE WHEN restore_started_at=? THEN restore_verified_at ELSE ? END,reconnect=?
		WHERE digest=? AND release=? AND backup_verified_at<=? AND
		      (restore_started_at IS NULL OR restore_started_at<? OR (restore_started_at=? AND reconnect=?))`,
		started.Unix(), started.Unix(), verified.Unix(), servicesValue, digest, release,
		started.Unix(), started.Unix(), started.Unix(), servicesValue)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return errors.New("no matching verified backup or a drill with this start time or later is already recorded")
	}
	return nil
}

func ReadBackupStatus(ctx context.Context, d *sql.DB, now time.Time) (BackupStatus, error) {
	rows, err := d.QueryContext(ctx, `WITH latest AS (
		SELECT * FROM backup_receipts ORDER BY snapshot_started_at DESC, backup_verified_at DESC, digest DESC LIMIT 1
	), last_restore AS (
		SELECT * FROM backup_receipts WHERE restore_verified_at IS NOT NULL
		ORDER BY restore_verified_at DESC, digest DESC LIMIT 1
	)
	SELECT 0,release,snapshot_started_at,backup_verified_at,restore_started_at,restore_verified_at,reconnect FROM latest
	UNION ALL
	SELECT 1,release,snapshot_started_at,backup_verified_at,restore_started_at,restore_verified_at,reconnect FROM last_restore
	WHERE digest NOT IN (SELECT digest FROM latest)`)
	if err != nil {
		return BackupStatus{}, err
	}
	defer rows.Close()
	var status BackupStatus
	for rows.Next() {
		r := &BackupReceipt{}
		var previous bool
		var started, verified sql.NullInt64
		var reconnect string
		if err = rows.Scan(&previous, &r.Release, &r.SnapshotStartedAt, &r.VerifiedAt, &started, &verified, &reconnect); err != nil {
			return BackupStatus{}, err
		}
		r.Age = max(0, now.Unix()-r.SnapshotStartedAt)
		r.Stale = r.Age > backupTargetSeconds
		if verified.Valid {
			r.Restore = &RestoreReceipt{verified.Int64, verified.Int64 - started.Int64, started.Int64 - r.SnapshotStartedAt, strings.Split(reconnect, ",")}
		}
		if previous {
			status.LastRestore = r
		} else {
			status.Latest = r
		}
	}
	return status, rows.Err()
}
