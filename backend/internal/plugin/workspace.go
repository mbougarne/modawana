package plugin

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"time"

	"github.com/mbougarne/modawana/backend/internal/db"
)

const workspacePageSize = 30
const maxWorkspaceRecords = 2048
const maxWorkspaceReplays = 4096

var ErrWorkspaceReplay = errors.New("plugin workspace: retry key already used")
var workspaceID = regexp.MustCompile(`^[a-f0-9]{32}$`)

type WorkspacePage struct {
	Schema         Workspace          `json:"schema"`
	InstallID      string             `json:"install_id"`
	InstallVersion int64              `json:"install_version"`
	Items          []WorkspaceSummary `json:"items"`
	Next           string             `json:"next_cursor,omitempty"`
}

type WorkspaceSummary struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	State string `json:"state"`
}

type WorkspaceRecord struct {
	ID      string            `json:"id"`
	State   string            `json:"state"`
	Fields  map[string]string `json:"fields"`
	Version int64             `json:"version"`
	Updated string            `json:"updated_at"`
}

type WorkspaceInput struct {
	InstallID       string            `json:"install_id"`
	InstallVersion  int64             `json:"install_version"`
	Action          string            `json:"action"`
	RecordID        string            `json:"record_id,omitempty"`
	ExpectedVersion int64             `json:"expected_version,omitempty"`
	Fields          map[string]string `json:"fields,omitempty"`
}

func (s *Service) activeWorkspace(ctx context.Context, tx *sql.Tx, slug string) (Install, Workspace, error) {
	var manifest Manifest
	install, err := readInstall(ctx, tx, slug)
	if err != nil {
		return install, Workspace{}, err
	}
	if !install.Enabled || !s.running(slug) {
		return install, Workspace{}, sql.ErrNoRows
	}
	if err := json.Unmarshal(install.Manifest, &manifest); err != nil {
		return install, Workspace{}, err
	}
	if manifest.Workspace == nil {
		return install, Workspace{}, sql.ErrNoRows
	}
	return install, *manifest.Workspace, nil
}

func (s *Service) WorkspaceList(ctx context.Context, slug, state, after string) (WorkspacePage, error) {
	var out WorkspacePage
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	install, schema, err := s.activeWorkspace(ctx, tx, slug)
	if err != nil {
		return out, err
	}
	if (after != "" && !workspaceID.MatchString(after)) ||
		(state != "" && !slices.ContainsFunc(schema.States, func(item WorkspaceState) bool { return item.Key == state })) {
		return out, ErrStorageInvalid
	}
	out = WorkspacePage{Schema: schema, InstallID: install.ID, InstallVersion: install.RowVersion, Items: []WorkspaceSummary{}}
	rows, err := tx.QueryContext(ctx, `SELECT id,state,fields FROM plugin_workspace_records
		WHERE plugin_id=? AND workspace=? AND id>? AND (?='' OR state=?) ORDER BY id LIMIT ?`,
		install.ID, schema.Key, after, state, state, workspacePageSize+1)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(out.Items) == workspacePageSize {
			out.Next = out.Items[len(out.Items)-1].ID
			break
		}
		var item WorkspaceSummary
		var raw []byte
		var fields map[string]string
		if err := rows.Scan(&item.ID, &item.State, &raw); err != nil {
			return out, err
		}
		if err := json.Unmarshal(raw, &fields); err != nil {
			return out, err
		}
		item.Title = fields[schema.TitleField]
		out.Items = append(out.Items, item)
	}
	return out, rows.Err()
}

func workspaceRecord(ctx context.Context, tx *sql.Tx, pluginID, workspace, id string) (WorkspaceRecord, error) {
	out := WorkspaceRecord{ID: id}
	var raw []byte
	err := tx.QueryRowContext(ctx, `SELECT state,fields,version,updated_at FROM plugin_workspace_records
		WHERE plugin_id=? AND workspace=? AND id=?`, pluginID, workspace, id).Scan(&out.State, &raw, &out.Version, &out.Updated)
	if err != nil {
		return out, err
	}
	err = json.Unmarshal(raw, &out.Fields)
	return out, err
}

func (s *Service) WorkspaceDetail(ctx context.Context, slug, id string) (WorkspaceRecord, error) {
	if !workspaceID.MatchString(id) {
		return WorkspaceRecord{}, sql.ErrNoRows
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return WorkspaceRecord{}, err
	}
	defer tx.Rollback()
	install, schema, err := s.activeWorkspace(ctx, tx, slug)
	if err != nil {
		return WorkspaceRecord{}, err
	}
	return workspaceRecord(ctx, tx, install.ID, schema.Key, id)
}

func workspaceHash(value []byte) string {
	sum := sha256.Sum256(value)
	return hex.EncodeToString(sum[:])
}

func (s *Service) WorkspaceWrite(ctx context.Context, owner, slug, retry string, in WorkspaceInput, check func(*sql.Tx) error) (WorkspaceRecord, error) {
	var out WorkspaceRecord
	if !kvKeyPattern.MatchString(retry) || !workspaceID.MatchString(in.InstallID) || in.InstallVersion < 1 ||
		!capabilityName.MatchString(in.Action) {
		return out, ErrStorageInvalid
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return out, err
	}
	defer tx.Rollback()
	if err := check(tx); err != nil {
		return out, err
	}
	install, schema, err := s.activeWorkspace(ctx, tx, slug)
	if err != nil {
		return out, err
	}
	if in.InstallID != install.ID {
		return out, db.ErrVersionConflict
	}
	now := time.Now()
	raw, err := json.Marshal(in)
	if err != nil {
		return out, err
	}
	keyHash := workspaceHash([]byte(owner + "\x00" + retry))
	requestHash := workspaceHash(append([]byte(schema.Key+"\x00"), raw...))
	var prior string
	var response []byte
	err = tx.QueryRowContext(ctx, `SELECT request_hash,response FROM plugin_workspace_replays
		WHERE plugin_id=? AND key_hash=? AND expires_at>?`, install.ID, keyHash, db.UTC(now)).Scan(&prior, &response)
	switch {
	case err == nil:
		if prior != requestHash {
			return out, ErrWorkspaceReplay
		}
		err := json.Unmarshal(response, &out)
		return out, err
	case !errors.Is(err, sql.ErrNoRows):
		return out, err
	}
	if in.InstallVersion != install.RowVersion {
		return out, db.ErrVersionConflict
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM plugin_workspace_replays WHERE plugin_id=? AND expires_at<=?", install.ID, db.UTC(now)); err != nil {
		return out, err
	}
	var replays int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM plugin_workspace_replays WHERE plugin_id=?", install.ID).Scan(&replays); err != nil {
		return out, err
	}
	if replays >= maxWorkspaceReplays {
		return out, ErrQuota
	}
	if in.Action == "create" {
		out, err = workspaceCreate(ctx, tx, install.ID, schema, in, db.UTC(now))
	} else {
		out, err = workspaceTransition(ctx, tx, install.ID, schema, in, db.UTC(now))
	}
	if err != nil {
		return out, err
	}
	response, err = json.Marshal(out)
	if err != nil {
		return out, err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO plugin_workspace_replays(plugin_id,key_hash,request_hash,response,expires_at)
		VALUES(?,?,?,?,?)`, install.ID, keyHash, requestHash, string(response), db.UTC(now.Add(7*24*time.Hour))); err != nil {
		return out, err
	}
	return out, tx.Commit()
}

func workspaceCreate(ctx context.Context, tx *sql.Tx, pluginID string, schema Workspace, in WorkspaceInput, now string) (WorkspaceRecord, error) {
	var out WorkspaceRecord
	fields, valid := schema.normalize(in.Fields)
	if !valid || in.RecordID != "" || in.ExpectedVersion != 0 {
		return out, ErrStorageInvalid
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM plugin_workspace_records WHERE plugin_id=?", pluginID).Scan(&count); err != nil {
		return out, err
	}
	if count >= maxWorkspaceRecords {
		return out, ErrQuota
	}
	id, err := db.NewID()
	if err != nil {
		return out, err
	}
	body, err := json.Marshal(fields)
	if err != nil {
		return out, err
	}
	out = WorkspaceRecord{ID: id, State: schema.InitialState, Fields: fields, Version: 1, Updated: now}
	_, err = tx.ExecContext(ctx, `INSERT INTO plugin_workspace_records(plugin_id,workspace,id,state,fields,version,updated_at)
		VALUES(?,?,?,?,?,?,?)`, pluginID, schema.Key, id, out.State, string(body), out.Version, now)
	return out, err
}

func workspaceTransition(ctx context.Context, tx *sql.Tx, pluginID string, schema Workspace, in WorkspaceInput, now string) (WorkspaceRecord, error) {
	if !workspaceID.MatchString(in.RecordID) || in.ExpectedVersion < 1 || in.Fields != nil {
		return WorkspaceRecord{}, ErrStorageInvalid
	}
	out, err := workspaceRecord(ctx, tx, pluginID, schema.Key, in.RecordID)
	if err != nil {
		return out, err
	}
	if in.ExpectedVersion != out.Version {
		return out, db.ErrVersionConflict
	}
	state, valid := schema.transition(in.Action, out.State)
	if !valid {
		return out, ErrStorageInvalid
	}
	out.Version++
	out.State, out.Updated = state, now
	_, err = tx.ExecContext(ctx, `UPDATE plugin_workspace_records SET state=?,version=?,updated_at=?
		WHERE plugin_id=? AND workspace=? AND id=?`, state, out.Version, now, pluginID, schema.Key, out.ID)
	return out, err
}
