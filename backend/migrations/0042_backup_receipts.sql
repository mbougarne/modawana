CREATE TABLE backup_receipts (
 digest TEXT PRIMARY KEY,
 release TEXT NOT NULL,
 snapshot_started_at INTEGER NOT NULL,
 backup_verified_at INTEGER NOT NULL CHECK(backup_verified_at >= snapshot_started_at),
 restore_started_at INTEGER,
 restore_verified_at INTEGER,
 reconnect TEXT NOT NULL DEFAULT '',
 CHECK((restore_started_at IS NULL AND restore_verified_at IS NULL) OR
       (restore_started_at IS NOT NULL AND restore_verified_at IS NOT NULL AND
        restore_started_at >= backup_verified_at AND restore_verified_at >= restore_started_at))
) STRICT;

CREATE INDEX backup_receipts_snapshot ON backup_receipts(snapshot_started_at DESC, backup_verified_at DESC);
CREATE INDEX backup_receipts_restore ON backup_receipts(restore_verified_at DESC) WHERE restore_verified_at IS NOT NULL;
