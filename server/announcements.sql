CREATE TABLE IF NOT EXISTS announcements(
  id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL,
  publish_at INTEGER NOT NULL,created INTEGER NOT NULL,revision INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS announcements_visible ON announcements(state,publish_at,id);
