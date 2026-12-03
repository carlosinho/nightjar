import type { Db } from "./db";
import { yearOf } from "./dates";
import { fetchMovieDetails } from "./movie-details";
import { moviesToFetch } from "./movies";
import { saveShow } from "./shows";
import { tmdb, toRating, type TmdbClient } from "./tmdb";
import { importShow, toEpisodes } from "./tv-import";

export const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Ended or canceled shows are re-checked this often, in case they're revived. */
const FINISHED_RECHECK_DAYS = 30;
/** A lock older than this is assumed to belong to a crashed run. */
const LOCK_TIMEOUT_MS = 60 * 60 * 1000;

const LAST_SYNC_KEY = "last_sync_at";
const LOCK_KEY = "sync_lock";

/** `movies` counts movies whose details and rating were fetched (see moviesToFetch). */
export type SyncResult = { checked: number; movies: number; failed: number; newEpisodes: number };

/**
 * Refreshes one show in a single TMDB call: details plus its latest stored season
 * and the one after (TMDB omits seasons that don't exist). Only if TMDB lists
 * seasons beyond those is a second call made.
 */
export async function syncShow(db: Db, tmdbId: number, client: TmdbClient = tmdb): Promise<void> {
  const latest = db
    .prepare("SELECT max(e.season) FROM episodes e JOIN shows s ON s.id = e.show_id WHERE s.tmdb_id = ?")
    .pluck()
    .get(tmdbId) as number | null;
  if (latest === null) {
    await importShow(db, tmdbId, client);
    return;
  }

  const show = await client.getShow(tmdbId, [latest, latest + 1]);
  const fetched = new Set(show.appendedSeasons.map((s) => s.season_number));
  const newer = show.seasons.map((s) => s.season_number).filter((n) => n > latest && !fetched.has(n));
  const seasons = [...show.appendedSeasons, ...(newer.length ? await client.getSeasons(tmdbId, newer) : [])];

  saveShow(
    db,
    {
      tmdbId: show.id,
      name: show.name,
      firstAirYear: yearOf(show.first_air_date),
      posterPath: show.poster_path,
      tmdbStatus: show.status ?? null,
      lastEpisodeTmdbId: show.last_episode_to_air?.id ?? null,
      rating: toRating(show.vote_average),
    },
    seasons.flatMap(toEpisodes),
  );
}

/** Watchlisted shows that may still get episodes, plus finished ones due a recheck. */
export function showsToSync(db: Db): number[] {
  return db
    .prepare(
      `SELECT DISTINCT s.tmdb_id FROM shows s
       JOIN watchlist_shows w ON w.show_id = s.id
       WHERE coalesce(s.tmdb_status, '') NOT IN ('Ended', 'Canceled')
          OR s.synced_at IS NULL
          OR s.synced_at < datetime('now', '-${FINISHED_RECHECK_DAYS} days')
       ORDER BY s.id`,
    )
    .pluck()
    .all() as number[];
}

/**
 * Syncs every show that needs it, one at a time, then fetches any movies still
 * missing a rating. Returns null if another run holds the lock. The run is recorded
 * as done unless every fetch failed (e.g. offline), so a failed day is retried at
 * the next check.
 */
export async function syncAll(
  db: Db,
  { client = tmdb, now = Date.now() }: { client?: TmdbClient; now?: number } = {},
): Promise<SyncResult | null> {
  if (!acquireLock(db, now)) return null;
  try {
    const countEpisodes = () => db.prepare("SELECT count(*) FROM episodes").pluck().get() as number;
    const before = countEpisodes();
    const ids = showsToSync(db);
    const movies = moviesToFetch(db);
    let failed = 0;
    for (const id of ids) {
      try {
        await syncShow(db, id, client);
      } catch (error) {
        failed++;
        console.error(`[sync] show ${id} failed:`, error instanceof Error ? error.message : error);
      }
    }
    for (const movie of movies) {
      try {
        await fetchMovieDetails(db, movie, client);
      } catch (error) {
        failed++;
        console.error(`[sync] movie ${movie.tmdbId} failed:`, error instanceof Error ? error.message : error);
      }
    }
    const total = ids.length + movies.length;
    if (total === 0 || failed < total) setLastSyncAt(db, now);
    return { checked: ids.length, movies: movies.length, failed, newEpisodes: countEpisodes() - before };
  } finally {
    db.prepare("DELETE FROM app_state WHERE key = ?").run(LOCK_KEY);
  }
}

export function getLastSyncAt(db: Db): number | null {
  const value = db.prepare("SELECT value FROM app_state WHERE key = ?").pluck().get(LAST_SYNC_KEY) as
    | string
    | undefined;
  return value ? Number(value) : null;
}

function setLastSyncAt(db: Db, now: number): void {
  db.prepare(
    "INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  ).run(LAST_SYNC_KEY, String(now));
}

export function isSyncDue(db: Db, now = Date.now()): boolean {
  const last = getLastSyncAt(db);
  return last === null || now - last >= SYNC_INTERVAL_MS;
}

/** Stored in the database so it also guards against a second server process. */
function acquireLock(db: Db, now: number): boolean {
  const result = db
    .prepare(
      `INSERT INTO app_state (key, value) VALUES (?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value
       WHERE CAST(app_state.value AS INTEGER) < ?`,
    )
    .run(LOCK_KEY, String(now), now - LOCK_TIMEOUT_MS);
  return result.changes === 1;
}
