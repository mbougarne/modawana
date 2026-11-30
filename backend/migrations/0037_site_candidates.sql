CREATE TABLE site_candidates (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES owner(id),
 proposal TEXT NOT NULL CHECK(json_valid(proposal)),
 expires_at INTEGER NOT NULL,
 applied INTEGER NOT NULL DEFAULT 0 CHECK(applied IN (0,1))
) STRICT;
CREATE INDEX site_candidates_expiry ON site_candidates(expires_at);
