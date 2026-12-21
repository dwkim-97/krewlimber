BEGIN;
CREATE TABLE IF NOT EXISTS contentMigrations (id TEXT PRIMARY KEY);
ALTER TABLE contentMigrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE contentMigrations FROM anon, authenticated;
COMMIT;
