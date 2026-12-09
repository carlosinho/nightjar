import { toCsv, type CsvValue } from "./csv";
import type { Db } from "./db";

/**
 * One file, one row per watchlisted movie, watchlisted show and watched episode of
 * a watchlisted show. Unwatched episodes aren't listed: the importing instance gets
 * the episode list from TMDB, and watched status is derived from the events.
 */
export const EXPORT_COLUMNS = [
  "type",
  "tmdb_id",
  "title",
  "year",
  "poster_path",
  "added_at",
  "watched_at",
  "season",
  "episode",
  "episode_tmdb_id",
] as const;

export function exportCsv(db: Db, userId: number): string {
  // Earliest event per item; the app keeps at most one, so it's the only one.
  const movies = db
    .prepare(
      `SELECT 'movie', m.tmdb_id, m.title, m.release_year, m.poster_path, w.added_at,
              (SELECT min(e.watched_at) FROM watch_events e WHERE e.user_id = w.user_id AND e.movie_id = m.id),
              NULL, NULL, NULL
       FROM watchlist_movies w JOIN movies m ON m.id = w.movie_id
       WHERE w.user_id = ?
       ORDER BY w.added_at, w.rowid`,
    )
    .raw()
    .all(userId) as CsvValue[][];

  const shows = db
    .prepare(
      `SELECT 'show', s.tmdb_id, s.name, s.first_air_year, s.poster_path, w.added_at, NULL, NULL, NULL, NULL
       FROM watchlist_shows w JOIN shows s ON s.id = w.show_id
       WHERE w.user_id = ?
       ORDER BY w.added_at, w.rowid`,
    )
    .raw()
    .all(userId) as CsvValue[][];

  const episodes = db
    .prepare(
      `SELECT 'episode', s.tmdb_id, NULL, NULL, NULL, NULL, min(x.watched_at), e.season, e.number, e.tmdb_id
       FROM watch_events x
       JOIN episodes e ON e.id = x.episode_id
       JOIN shows s ON s.id = e.show_id
       JOIN watchlist_shows w ON w.show_id = s.id AND w.user_id = x.user_id
       WHERE x.user_id = ?
       GROUP BY e.id
       ORDER BY w.added_at, w.rowid, e.season, e.number`,
    )
    .raw()
    .all(userId) as CsvValue[][];

  return toCsv([[...EXPORT_COLUMNS], ...movies, ...shows, ...episodes]);
}
