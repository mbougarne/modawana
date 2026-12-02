package plugin

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"regexp"
	"time"

	"github.com/mbougarne/modawana/backend/internal/db"
)

var packageDigest = regexp.MustCompile(`^[a-f0-9]{64}$`)

type InstallRequest struct {
	ID                string          `json:"id"`
	Slug              string          `json:"slug"`
	Version           string          `json:"version"`
	Digest            string          `json:"sha256"`
	State             string          `json:"state"`
	Failure           string          `json:"failure,omitempty"`
	CandidateChecksum string          `json:"candidate_checksum,omitempty"`
	RequestedAt       string          `json:"requested_at"`
	UpdatedAt         string          `json:"updated_at"`
	ReviewSHA256      string          `json:"-"`
	Receipt           json.RawMessage `json:"-"`
}

const requestFields = `id,slug,package_version,bundle_digest,state,failure,candidate_checksum,requested_at,updated_at,review_sha256,receipt`

func readInstallRequest(scanner interface{ Scan(...any) error }) (InstallRequest, error) {
	var item InstallRequest
	var receipt string
	err := scanner.Scan(&item.ID, &item.Slug, &item.Version, &item.Digest, &item.State, &item.Failure,
		&item.CandidateChecksum, &item.RequestedAt, &item.UpdatedAt, &item.ReviewSHA256, &receipt)
	item.Receipt = json.RawMessage(receipt)
	return item, err
}

func (s *Service) InstallRequest(ctx context.Context, id string) (InstallRequest, error) {
	return readInstallRequest(s.DB.QueryRowContext(ctx, `SELECT `+requestFields+` FROM plugin_install_requests WHERE id=?`, id))
}

func (s *Service) RequestForPackage(ctx context.Context, slug, version, digest string) (InstallRequest, error) {
	return readInstallRequest(s.DB.QueryRowContext(ctx, `SELECT `+requestFields+` FROM plugin_install_requests
WHERE slug=? AND package_version=? AND bundle_digest=?`, slug, version, digest))
}

func (s *Service) InstallRequests(ctx context.Context) ([]InstallRequest, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT `+requestFields+` FROM plugin_install_requests ORDER BY requested_at DESC, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []InstallRequest{}
	for rows.Next() {
		item, err := readInstallRequest(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// QueueInstallRequest records one owner intent per exact catalog artifact. The
// caller verifies the signed catalog before queuing a new artifact.
func (s *Service) QueueInstallRequest(ctx context.Context, slug, version, digest string) (InstallRequest, error) {
	if !slugPattern.MatchString(slug) || !versionPattern.MatchString(version) || !packageDigest.MatchString(digest) {
		return InstallRequest{}, ErrManifest
	}
	id, err := db.NewID()
	if err != nil {
		return InstallRequest{}, err
	}
	now := db.UTC(time.Now())
	if _, err := s.DB.ExecContext(ctx, `INSERT INTO plugin_install_requests
(id,slug,package_version,bundle_digest,state,requested_at,updated_at) VALUES(?,?,?,?,'waiting',?,?)
ON CONFLICT(slug,package_version,bundle_digest) DO NOTHING`, id, slug, version, digest, now, now); err != nil {
		return InstallRequest{}, err
	}
	return s.RequestForPackage(ctx, slug, version, digest)
}

func (s *Service) DeclineInstallRequest(ctx context.Context, id string) (InstallRequest, error) {
	if _, err := s.DB.ExecContext(ctx, `UPDATE plugin_install_requests SET state='declined',failure='',candidate_checksum='',updated_at=?
WHERE id=? AND state IN ('waiting','failed')`, db.UTC(time.Now()), id); err != nil {
		return InstallRequest{}, err
	}
	item, err := s.InstallRequest(ctx, id)
	if err == nil && item.State != "declined" {
		return InstallRequest{}, db.ErrVersionConflict
	}
	return item, err
}

func (s *Service) FailInstallRequest(ctx context.Context, id, reason string) error {
	_, err := s.DB.ExecContext(ctx, `UPDATE plugin_install_requests SET state='failed',failure=?,updated_at=?
WHERE id=? AND state IN ('waiting','failed')`, reason, db.UTC(time.Now()), id)
	return err
}

// LinkStagedRequest matches the operator's deliberately staged directory
// against the exact verified bundle before offering checksum approval.
func (s *Service) LinkStagedRequest(ctx context.Context, id string, verified Directory, reviewSHA string, receipt []byte) error {
	local, err := ReadDirectory(s.Dir, verified.Manifest.Slug)
	if err != nil {
		return err
	}
	if !SameFiles(verified.Files, local.Files) {
		return ErrChecksum
	}
	result, err := s.DB.ExecContext(ctx, `UPDATE plugin_install_requests
SET state='waiting',failure='',candidate_checksum=?,review_sha256=?,receipt=?,updated_at=?
WHERE id=? AND slug=? AND state IN ('waiting','failed') AND NOT EXISTS (
 SELECT 1 FROM plugin_install_requests other WHERE other.slug=plugin_install_requests.slug
 AND other.id<>plugin_install_requests.id AND other.candidate_checksum<>'' AND other.state IN ('waiting','failed')
)`, fileSetChecksum(local.Files), reviewSHA, string(receipt), db.UTC(time.Now()), id, local.Manifest.Slug)
	return requireRequestUpdate(result, err)
}

func CompleteInstallRequest(ctx context.Context, tx *sql.Tx, item InstallRequest, reviewSHA string, receipt []byte) error {
	result, err := tx.ExecContext(ctx, `UPDATE plugin_install_requests
SET state='installed',failure='',candidate_checksum='',review_sha256=?,receipt=?,updated_at=?
WHERE id=? AND slug=? AND package_version=? AND bundle_digest=? AND state IN ('waiting','failed')`,
		reviewSHA, string(receipt), db.UTC(time.Now()), item.ID, item.Slug, item.Version, item.Digest)
	return requireRequestUpdate(result, err)
}

func requireRequestUpdate(result sql.Result, err error) error {
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err == nil && n != 1 {
		return db.ErrVersionConflict
	}
	return err
}

func completeStagedRequest(ctx context.Context, tx *sql.Tx, directory Directory) error {
	_, err := tx.ExecContext(ctx, `UPDATE plugin_install_requests SET state='installed',failure='',updated_at=?
WHERE slug=? AND package_version=? AND candidate_checksum=? AND state IN ('waiting','failed')`,
		db.UTC(time.Now()), directory.Manifest.Slug, directory.Manifest.Version, fileSetChecksum(directory.Files))
	return err
}

func (r InstallRequest) Pending() bool {
	return r.State == "waiting" || r.State == "failed"
}

func (r InstallRequest) ReadReceipt(dst any) error {
	if r.State != "installed" || len(r.Receipt) == 0 {
		return errors.New("extension installation receipt unavailable")
	}
	return json.Unmarshal(r.Receipt, dst)
}
