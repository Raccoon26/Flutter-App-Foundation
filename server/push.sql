CREATE TABLE IF NOT EXISTS push_devices(
  id TEXT PRIMARY KEY,member TEXT NOT NULL REFERENCES members ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,token_box TEXT NOT NULL,platform TEXT NOT NULL,expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_devices_member ON push_devices(member,expires);
CREATE TABLE IF NOT EXISTS push_outbox(
  notice INTEGER REFERENCES notifications ON DELETE CASCADE,
  device TEXT REFERENCES push_devices ON DELETE CASCADE,
  available INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(notice,device)
);
CREATE INDEX IF NOT EXISTS push_jobs_ready ON push_outbox(done,available,lease_until);
CREATE TABLE IF NOT EXISTS push_device_sessions(
  device TEXT PRIMARY KEY REFERENCES push_devices ON DELETE CASCADE,
  session TEXT NOT NULL REFERENCES session_context(id) ON DELETE CASCADE, target_kind TEXT NOT NULL DEFAULT 'token'
);
