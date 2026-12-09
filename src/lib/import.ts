import { parseCsv } from "./csv";
import type { Db } from "./db";
import { EXPORT_COLUMNS } from "./export";
import { tmdb, type TmdbClient } from "./tmdb";
import { importShow } from "./tv-import";
import { assertId, assertImagePath, assertTimestamp, assertTitle, assertYear } from "./validate";

/** Far above any real watchlist; keeps a crafted upload from running unbounded. */
export const MAX_IMPORT_ROWS = 100_000;

type MovieRow = {
  tmdbId: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
  addedAt: string;
  watchedAt: string | null;
};
type ShowRow = { tmdbId: number; addedAt: string };
type EpisodeRow = { showTmdbId: number; season: number; number: number; tmdbId: number; watchedAt: string };

export type ImportSummary = {
  /** Movies, shows and episode watches that weren't already here. */
  movies: number;
  shows: number;
  episodes: number;
  /** Watched episodes the show no longer lists on TMDB. */
  unmatchedEpisodes: number;
  /** Shows TMDB couldn't load; importing the file again retries them. */
  failedShows: number;
};

/**
 * Merges a file written by `exportCsv` into the user's data. It only adds: existing
 * watchlist entries keep their dates and nothing is removed, so importing twice is a
 * no-op. The whole file is validated before anything is written.
 *
 * Movies are saved from the file (no TMDB call; the next sync fetches their details).
 * Shows not already on the watchlist are loaded with `importShow` (1–2 calls each),
 * then watched episodes are matched by TMDB episode id, or by season and number.
 */
export async function importCsv(db: Db, userId: number, text: string, client: TmdbClient = tmdb): Promise<ImportSummary> {
  const { movies, shows, episodes } = parseRows(text);
  const summary: ImportSummary = { movies: 0, shows: 0, episodes: 0, unmatchedEpisodes: 0, failedShows: 0 };

  summary.movies = importMovies(db, userId, movies);

  const onWatchlist = db.prepare(
    "SELECT s.id FROM shows s JOIN watchlist_shows w ON w.show_id = s.id AND w.user_id = ? WHERE s.tmdb_id = ?",
  );
  const addToWatchlist = db.prepare(
    "INSERT OR IGNORE INTO watchlist_shows (user_id, show_id, added_at) VALUES (?, ?, ?)",
  );
  const byTmdbId = db.prepare("SELECT id FROM episodes WHERE tmdb_id = ?");
  const byPosition = db.prepare("SELECT id FROM episodes WHERE show_id = ? AND season = ? AND number = ?");
  const markWatched = db.prepare(
    `INSERT INTO watch_events (user_id, episode_id, watched_at)
     SELECT :user, :episode, :watchedAt
     WHERE NOT EXISTS (SELECT 1 FROM watch_events WHERE user_id = :user AND episode_id = :episode)`,
  );

  for (const show of shows.values()) {
    // Shows already on the watchlist are kept current by the sync; anything else is
    // (re)imported, as adding it by hand would.
    let showId = onWatchlist.pluck().get(userId, show.tmdbId) as number | undefined;
    if (showId === undefined) {
      try {
        showId = await importShow(db, show.tmdbId, client);
      } catch (error) {
        console.error(`[import] show ${show.tmdbId} failed:`, error instanceof Error ? error.message : error);
        summary.failedShows++;
        continue;
      }
    }

    db.transaction((id: number) => {
      summary.shows += addToWatchlist.run(userId, id, show.addedAt).changes;
      for (const e of episodes.get(show.tmdbId) ?? []) {
        const episodeId = (byTmdbId.pluck().get(e.tmdbId) ?? byPosition.pluck().get(id, e.season, e.number)) as
          | number
          | undefined;
        if (episodeId === undefined) summary.unmatchedEpisodes++;
        else summary.episodes += markWatched.run({ user: userId, episode: episodeId, watchedAt: e.watchedAt }).changes;
      }
    })(showId);
  }
  return summary;
}

function importMovies(db: Db, userId: number, movies: MovieRow[]): number {
  const save = db.prepare(
    "INSERT INTO movies (tmdb_id, title, release_year, poster_path) VALUES (?, ?, ?, ?) ON CONFLICT (tmdb_id) DO NOTHING",
  );
  const idOf = db.prepare("SELECT id FROM movies WHERE tmdb_id = ?").pluck();
  const addToWatchlist = db.prepare(
    "INSERT OR IGNORE INTO watchlist_movies (user_id, movie_id, added_at) VALUES (?, ?, ?)",
  );
  const markWatched = db.prepare(
    `INSERT INTO watch_events (user_id, movie_id, watched_at)
     SELECT :user, :movie, :watchedAt
     WHERE NOT EXISTS (SELECT 1 FROM watch_events WHERE user_id = :user AND movie_id = :movie)`,
  );

  return db.transaction(() => {
    let added = 0;
    const ids = new Map<number, number>();
    for (const m of movies) {
      // A movie already stored keeps its row, including details fetched from TMDB.
      save.run(m.tmdbId, m.title, m.releaseYear, m.posterPath);
      const id = idOf.get(m.tmdbId) as number;
      ids.set(m.tmdbId, id);
      added += addToWatchlist.run(userId, id, m.addedAt).changes;
    }
    // The Watched list is ordered by event id, so events go in in the order they were watched.
    const watched = movies.filter((m) => m.watchedAt !== null);
    watched.sort((a, b) => (a.watchedAt! < b.watchedAt! ? -1 : a.watchedAt! > b.watchedAt! ? 1 : 0));
    for (const m of watched) markWatched.run({ user: userId, movie: ids.get(m.tmdbId), watchedAt: m.watchedAt });
    return added;
  })();
}

function parseRows(text: string): {
  movies: MovieRow[];
  shows: Map<number, ShowRow>;
  episodes: Map<number, EpisodeRow[]>;
} {
  const [header, ...rows] = parseCsv(text);
  if (header?.join(",") !== EXPORT_COLUMNS.join(",")) {
    throw new Error("This isn't a Nightjar export: the first row doesn't match.");
  }
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`The file has more than ${MAX_IMPORT_ROWS} rows.`);

  const movies: MovieRow[] = [];
  const shows = new Map<number, ShowRow>();
  const episodes = new Map<number, EpisodeRow[]>();
  const episodeRows: { row: number; showTmdbId: number }[] = [];

  rows.forEach((cells, i) => {
    const row = i + 2; // 1-based, after the header
    try {
      if (cells.length !== EXPORT_COLUMNS.length) {
        throw new Error(`expected ${EXPORT_COLUMNS.length} fields, found ${cells.length}`);
      }
      const [type, tmdbId, title, year, posterPath, addedAt, watchedAt, season, number, episodeTmdbId] = cells;
      if (type === "movie") {
        movies.push({
          tmdbId: assertId(num(tmdbId)),
          title: assertTitle(title),
          releaseYear: assertYear(num(year)),
          posterPath: assertImagePath(posterPath || null),
          addedAt: assertTimestamp(addedAt),
          watchedAt: watchedAt ? assertTimestamp(watchedAt) : null,
        });
      } else if (type === "show") {
        assertTitle(title);
        const id = assertId(num(tmdbId));
        shows.set(id, { tmdbId: id, addedAt: assertTimestamp(addedAt) });
      } else if (type === "episode") {
        const episode = {
          showTmdbId: assertId(num(tmdbId)),
          season: assertCount(num(season), 1, "season"),
          number: assertCount(num(number), 0, "episode number"),
          tmdbId: assertId(num(episodeTmdbId)),
          watchedAt: assertTimestamp(watchedAt),
        };
        if (!episodes.has(episode.showTmdbId)) episodes.set(episode.showTmdbId, []);
        episodes.get(episode.showTmdbId)!.push(episode);
        episodeRows.push({ row, showTmdbId: episode.showTmdbId });
      } else {
        throw new Error(`unknown type "${type.slice(0, 20)}"`);
      }
    } catch (error) {
      throw new Error(`Row ${row}: ${(error as Error).message}`);
    }
  });

  const orphan = episodeRows.find((e) => !shows.has(e.showTmdbId));
  if (orphan) throw new Error(`Row ${orphan.row}: episode of a show that has no "show" row`);
  return { movies, shows, episodes };
}

/** Empty fields are null; anything else must be a number to pass the asserts. */
function num(value: string): number | null {
  return value === "" ? null : Number(value);
}

function assertCount(value: number | null, min: number, what: string): number {
  if (value === null || !Number.isSafeInteger(value) || value < min) throw new Error(`invalid ${what}`);
  return value;
}
