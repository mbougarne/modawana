CREATE TABLE plugin_workspace_records (
 plugin_id TEXT NOT NULL REFERENCES plugin_installs(id) ON DELETE CASCADE,
 workspace TEXT NOT NULL,
 id TEXT NOT NULL,
 state TEXT NOT NULL,
 fields TEXT NOT NULL CHECK(json_valid(fields)),
 version INTEGER NOT NULL CHECK(version >= 1),
 updated_at TEXT NOT NULL,
 PRIMARY KEY(plugin_id, workspace, id)
) STRICT;

CREATE INDEX plugin_workspace_records_state ON plugin_workspace_records(plugin_id, workspace, state, id);

CREATE TABLE plugin_workspace_replays (
 plugin_id TEXT NOT NULL REFERENCES plugin_installs(id) ON DELETE CASCADE,
 key_hash TEXT NOT NULL,
 request_hash TEXT NOT NULL,
 response TEXT NOT NULL CHECK(json_valid(response)),
 expires_at TEXT NOT NULL,
 PRIMARY KEY(plugin_id, key_hash)
) STRICT;

CREATE INDEX plugin_workspace_replays_expiry ON plugin_workspace_replays(plugin_id, expires_at);
