CREATE TABLE plugin_block_schemas (
  slug TEXT NOT NULL,
  block_key TEXT NOT NULL,
  block_version INTEGER NOT NULL CHECK (block_version BETWEEN 1 AND 65535),
  declaration TEXT NOT NULL,
  PRIMARY KEY (slug, block_key, block_version)
) WITHOUT ROWID;
