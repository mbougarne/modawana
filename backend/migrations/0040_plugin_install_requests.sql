CREATE TABLE plugin_install_requests (
 id TEXT PRIMARY KEY,
 slug TEXT NOT NULL,
 package_version TEXT NOT NULL,
 bundle_digest TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('waiting','failed','declined','installed')),
 failure TEXT NOT NULL DEFAULT '' CHECK(failure IN ('','review_required','installation_failed')),
 candidate_checksum TEXT NOT NULL DEFAULT '',
 review_sha256 TEXT NOT NULL DEFAULT '',
 receipt TEXT NOT NULL DEFAULT '' CHECK(receipt = '' OR json_valid(receipt)),
 requested_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(slug, package_version, bundle_digest)
) STRICT;

CREATE UNIQUE INDEX one_pending_staged_plugin_request ON plugin_install_requests(slug)
WHERE candidate_checksum <> '' AND state IN ('waiting','failed');
