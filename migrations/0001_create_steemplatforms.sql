-- Do2Earn Reports Generator: Steem Platforms
-- One row per platform. posts/authors and period_* describe the latest
-- successfully completed, on-demand rolling 24-hour report.
-- All timestamps are stored as UTC ISO-8601 text.

CREATE TABLE IF NOT EXISTS steemplatforms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  -- JSON array of Steem post metadata app identifiers.
  -- Do not make this unique: identifiers can be shared or ambiguous.
  pids TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(pids) AND json_type(pids) = 'array'),

  name TEXT NOT NULL,
  logo TEXT,
  url TEXT,

  -- NULL until the first successful report; never reset on a failed run.
  posts INTEGER DEFAULT NULL
    CHECK (posts IS NULL OR posts >= 0),
  authors INTEGER DEFAULT NULL
    CHECK (authors IS NULL OR authors >= 0),

  type TEXT,

  features TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(features) AND json_type(features) = 'array'),
  developers TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(developers) AND json_type(developers) = 'array'),
  curators TEXT NOT NULL DEFAULT '[]'
    CHECK (json_valid(curators) AND json_type(curators) = 'array'),

  -- A platform has at most one Steem community; NULL means none.
  community TEXT UNIQUE,

  socials TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(socials) AND json_type(socials) = 'object'),

  is_active INTEGER NOT NULL DEFAULT 1
    CHECK (is_active IN (0, 1)),

  period_start TEXT,
  period_end TEXT,

  -- Mirrors the table created manually in the shared D1 database.
  updated_at TEXT,

  CHECK (
    (period_start IS NULL AND period_end IS NULL)
    OR
    (period_start IS NOT NULL AND period_end IS NOT NULL AND period_end > period_start)
  )
);

CREATE INDEX IF NOT EXISTS idx_steemplatforms_is_active
  ON steemplatforms (is_active);
