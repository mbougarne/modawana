CREATE TABLE recovery_checklist (
 id INTEGER PRIMARY KEY CHECK(id=1),
 staff INTEGER NOT NULL CHECK(staff IN (0,1)),
 publisher INTEGER NOT NULL CHECK(publisher IN (0,1)),
 social INTEGER NOT NULL CHECK(social IN (0,1)),
 editorial INTEGER NOT NULL CHECK(editorial IN (0,1)),
 plugins INTEGER NOT NULL CHECK(plugins IN (0,1)),
 store INTEGER NOT NULL CHECK(store IN (0,1))
) STRICT;
