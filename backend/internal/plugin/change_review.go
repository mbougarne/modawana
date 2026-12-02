package plugin

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
)

type ChangeReview struct {
	InstallID         string    `json:"install_id"`
	ExpectedVersion   int64     `json:"expected_version"`
	Current           Manifest  `json:"current"`
	CurrentChecksum   string    `json:"current_checksum"`
	Candidate         *Manifest `json:"candidate,omitempty"`
	CandidateChecksum string    `json:"candidate_checksum,omitempty"`
	SettingsRevisions []int64   `json:"settings_revisions"`
	AppliedMigrations int       `json:"applied_migrations"`
	MigrationConflict bool      `json:"migration_conflict"`
	RequiresBackup    bool      `json:"requires_backup"`
}

// ReviewChange reads the approval and its settings and migration history from
// the same database snapshot. Staged files are reviewed by their full digest.
func (s *Service) ReviewChange(ctx context.Context, slug, action string) (ChangeReview, error) {
	var out ChangeReview
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	record, err := readInstall(ctx, tx, slug)
	if err != nil {
		return out, err
	}
	if action == "disable" && !record.Enabled {
		return out, sql.ErrNoRows
	}
	out.InstallID = record.ID
	out.ExpectedVersion = record.RowVersion
	out.CurrentChecksum = fileSetChecksum(record.Files)
	if err := json.Unmarshal(record.Manifest, &out.Current); err != nil {
		return out, err
	}
	out.SettingsRevisions, err = settingsHistory(ctx, tx, record.ID)
	if err != nil {
		return out, err
	}
	out.AppliedMigrations, err = appliedMigrations(ctx, tx, record.ID, out.Current.Migrations)
	if err != nil {
		return out, err
	}
	if action != "install" {
		return out, nil
	}
	dir, err := ReadDirectory(s.Dir, slug)
	if err != nil {
		return out, err
	}
	if SameFiles(record.Files, dir.Files) {
		return out, sql.ErrNoRows
	}
	out.Candidate = &dir.Manifest
	out.CandidateChecksum = fileSetChecksum(dir.Files)
	if err := checkMigrationHistory(ctx, tx, record.ID, dir.Manifest.Migrations); err != nil {
		if !errors.Is(err, ErrMigration) {
			return out, err
		}
		out.MigrationConflict = true
		return out, nil
	}
	out.RequiresBackup = requiresMigrationBackup(out.Current.Migrations, dir.Manifest.Migrations, out.AppliedMigrations)
	return out, nil
}
