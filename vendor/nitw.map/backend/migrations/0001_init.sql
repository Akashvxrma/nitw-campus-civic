CREATE TABLE submissions (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL,
  status          TEXT NOT NULL,
  payload         TEXT NOT NULL,
  submitter_email TEXT,
  submitter_name  TEXT,
  ip_hash         TEXT NOT NULL,
  event_id        TEXT,
  edit_token_hash TEXT,
  poster_key      TEXT,
  created_at      TEXT NOT NULL,
  reviewed_at     TEXT,
  review_note     TEXT,
  commit_sha      TEXT
);
CREATE TABLE events (
  id          TEXT PRIMARY KEY,
  data        TEXT NOT NULL,
  status      TEXT NOT NULL,
  starts_at   TEXT NOT NULL,
  ends_at     TEXT NOT NULL,
  poster_key  TEXT,
  updated_at  TEXT NOT NULL
);
CREATE TABLE counters (
  key   TEXT PRIMARY KEY,
  hits  INTEGER NOT NULL,
  day   TEXT NOT NULL
);
CREATE INDEX submissions_status ON submissions (status, kind, created_at);
CREATE INDEX submissions_token ON submissions (edit_token_hash);
CREATE INDEX submissions_event ON submissions (event_id);
CREATE INDEX events_ends ON events (ends_at);
