// Each entry is applied once, in order; the database's `user_version` records
// how many have run. Append new migrations, never edit an applied one.
// Entry 1 is the full schema as of v0.2 (earlier migrations were squashed into it).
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
    synced_at            TEXT,
    rating               REAL,     -- TMDB vote_average (0–10); NULL when nobody has voted
    -- Everything below but the cast is rewritten by every import and sync (no extra call).
    backdrop_path        TEXT,
    overview             TEXT,
    tagline              TEXT,
    genres               TEXT,     -- JSON array of names
    creators             TEXT,     -- JSON array of names
    -- Fetched the first time the show's page is opened; cast_fetched_at stays NULL until then.
    cast_members         TEXT,     -- JSON array of {name, character, profilePath}, most episodes first
    cast_fetched_at      TEXT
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
    poster_path  TEXT,
    -- Movie page details, from one TMDB call made by the daily sync or the first page
    -- visit, whichever comes first. details_fetched_at stays NULL until then.
    overview           TEXT,
    runtime            INTEGER,  -- minutes; NULL when TMDB doesn't know
    genres             TEXT,     -- JSON array of names
    cast_members       TEXT,     -- JSON array of {name, character, profilePath}, top billed first
    details_fetched_at TEXT,
    rating             REAL,     -- TMDB vote_average (0–10); NULL when nobody has voted
    backdrop_path      TEXT,
    tagline            TEXT,
    original_language  TEXT,     -- ISO 639-1 code, e.g. "en"
    directors          TEXT,     -- JSON array of names
    writers            TEXT      -- JSON array of names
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
  // 2: the user's own 1–5 star ratings. Kept apart from the watchlist, like watch
  // history, so removing a title keeps its rating. Only movies are rated in the UI so far.
  `
  CREATE TABLE user_ratings (
    id       INTEGER PRIMARY KEY,
    user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    movie_id INTEGER REFERENCES movies(id) ON DELETE CASCADE,
    show_id  INTEGER REFERENCES shows(id) ON DELETE CASCADE,
    stars    INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    rated_at TEXT NOT NULL DEFAULT (datetime('now')),
    CHECK ((movie_id IS NULL) <> (show_id IS NULL)),
    -- NULLs are distinct in SQLite, so each holds only for rows of its own kind.
    UNIQUE (user_id, movie_id),
    UNIQUE (user_id, show_id)
  );
  `,
];
