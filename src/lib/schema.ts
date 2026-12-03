// Each entry is applied once, in order; the database's `user_version` records
// how many have run. Append new migrations, never edit an applied one.
export const migrations: string[] = [
  `
  CREATE TABLE users (
    id         INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE shows (
    id                   INTEGER PRIMARY KEY,
    tmdb_id              INTEGER NOT NULL UNIQUE,
    name                 TEXT NOT NULL,
    first_air_year       INTEGER,
    poster_path          TEXT,
    tmdb_status          TEXT,     -- "Returning Series", "Ended", "Canceled", ...
    last_episode_tmdb_id INTEGER,  -- TMDB's last aired episode as of the last save; informational, not read
    synced_at            TEXT
  );

  -- Holds every episode TMDB knows about, including future ones; the UI only
  -- shows episodes whose air_date has passed. Specials (season 0) are not stored.
  CREATE TABLE episodes (
    id       INTEGER PRIMARY KEY,
    tmdb_id  INTEGER NOT NULL UNIQUE,
    show_id  INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
    season   INTEGER NOT NULL,
    number   INTEGER NOT NULL,
    name     TEXT,
    air_date TEXT  -- YYYY-MM-DD; NULL means unknown and is treated as unreleased
  );
  CREATE INDEX episodes_by_show ON episodes(show_id, season, number);

  CREATE TABLE movies (
    id           INTEGER PRIMARY KEY,
    tmdb_id      INTEGER NOT NULL UNIQUE,
    title        TEXT NOT NULL,
    release_year INTEGER,
    poster_path  TEXT
  );

  CREATE TABLE watchlist_shows (
    user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    show_id  INTEGER NOT NULL REFERENCES shows(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, show_id)
  );

  CREATE TABLE watchlist_movies (
    user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    added_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, movie_id)
  );

  -- An item counts as watched when it has at least one event. Keeping events
  -- (rather than a flag) leaves room for rewatches later.
  CREATE TABLE watch_events (
    id         INTEGER PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    episode_id INTEGER REFERENCES episodes(id) ON DELETE CASCADE,
    movie_id   INTEGER REFERENCES movies(id) ON DELETE CASCADE,
    watched_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((episode_id IS NULL) <> (movie_id IS NULL))
  );
  CREATE INDEX watch_events_by_episode ON watch_events(user_id, episode_id);
  CREATE INDEX watch_events_by_movie ON watch_events(user_id, movie_id);

  CREATE TABLE app_state (
    key   TEXT PRIMARY KEY,
    value TEXT
  );

  INSERT INTO users (id, name) VALUES (1, 'me');
  `,
  // Movie page details, fetched from TMDB the first time the page is opened.
  // details_fetched_at stays NULL until then.
  `
  ALTER TABLE movies ADD COLUMN overview TEXT;
  ALTER TABLE movies ADD COLUMN runtime INTEGER;      -- minutes; NULL when TMDB doesn't know
  ALTER TABLE movies ADD COLUMN genres TEXT;          -- JSON array of names
  ALTER TABLE movies ADD COLUMN cast_members TEXT;    -- JSON array of {name, character}, top billed first
  ALTER TABLE movies ADD COLUMN details_fetched_at TEXT;
  `,
  // TMDB user rating (vote_average, 0–10), used to pick the Top 5. NULL when TMDB
  // has no votes or it hasn't been fetched yet. Existing rows are backfilled by
  // the next sync: every show is due again, and every movie's details refetch once.
  // Forgetting the last sync time makes that sync run at startup, not up to a day later.
  `
  ALTER TABLE shows ADD COLUMN rating REAL;
  ALTER TABLE movies ADD COLUMN rating REAL;
  UPDATE shows SET synced_at = NULL;
  UPDATE movies SET details_fetched_at = NULL;
  DELETE FROM app_state WHERE key = 'last_sync_at';
  `,
  // Backdrops and richer details. Shows get everything but the cast from every import
  // and sync (no extra call); the cast is fetched the first time the show's page is
  // opened, and cast_fetched_at stays NULL until then. Movies get the rest from their
  // details fetch. As in migration 3, the next sync (at startup) refetches everything once.
  `
  ALTER TABLE shows ADD COLUMN backdrop_path TEXT;
  ALTER TABLE shows ADD COLUMN overview TEXT;
  ALTER TABLE shows ADD COLUMN tagline TEXT;
  ALTER TABLE shows ADD COLUMN genres TEXT;            -- JSON array of names
  ALTER TABLE shows ADD COLUMN creators TEXT;          -- JSON array of names
  ALTER TABLE shows ADD COLUMN cast_members TEXT;      -- JSON array of {name, character, profilePath}, most episodes first
  ALTER TABLE shows ADD COLUMN cast_fetched_at TEXT;
  ALTER TABLE movies ADD COLUMN backdrop_path TEXT;
  ALTER TABLE movies ADD COLUMN tagline TEXT;
  ALTER TABLE movies ADD COLUMN original_language TEXT; -- ISO 639-1 code, e.g. "en"
  ALTER TABLE movies ADD COLUMN directors TEXT;         -- JSON array of names
  ALTER TABLE movies ADD COLUMN writers TEXT;           -- JSON array of names
  UPDATE shows SET synced_at = NULL;
  UPDATE movies SET details_fetched_at = NULL;
  DELETE FROM app_state WHERE key = 'last_sync_at';
  `,
];
