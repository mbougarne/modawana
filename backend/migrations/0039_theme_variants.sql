CREATE TABLE theme_variants (
 id TEXT PRIMARY KEY,
 definition TEXT NOT NULL CHECK(json_valid(definition))
) STRICT;
