CREATE TABLE revision_resource_links (
 revision_id TEXT NOT NULL REFERENCES revisions(id),
 block_id TEXT NOT NULL,
 target_kind TEXT NOT NULL CHECK(target_kind IN ('page','article','doc','lesson')),
 target_key TEXT NOT NULL,
 PRIMARY KEY(revision_id,block_id)
) STRICT;
CREATE INDEX revision_resource_targets ON revision_resource_links(target_kind,target_key,revision_id,block_id);
