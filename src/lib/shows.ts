import type { Db } from "./db";
import { parseCast, parseList, type CastMember } from "./movies";

export type ShowInput = {
  tmdbId: number;
  name: string;
  firstAirYear: number | null;
  posterPath: string | null;
  tmdbStatus: string | null;
  lastEpisodeTmdbId: number | null;
  /** TMDB user rating, 0–10; null when nobody has voted. */
  rating: number | null;
  backdropPath: string | null;
  overview: string | null;
  tagline: string | null;
  genres: string[];
  creators: string[];
};

export type EpisodeInput = {
  tmdbId: number;
  season: number;
  number: number;
  name: string | null;
  airDate: string | null;
};

export type NextEpisode = { episodeId: number; season: number; number: number };

export type WatchlistShow = {
  id: number;
  tmdbId: number;
  name: string;
  firstAirYear: number | null;
  posterPath: string | null;
  rating: number | null;
  releasedCount: number;
  watchedCount: number;
  next: NextEpisode | null;
};

export type ShowEpisode = { id: number; number: number; name: string | null; airDate: string; watched: boolean };

/** Stored by every import and sync. `status` is TMDB's, e.g. "Ended". */
export type ShowInfo = {
  status: string | null;
  backdropPath: string | null;
  overview: string | null;
  tagline: string | null;
  genres: string[];
  creators: string[];
};

/** `cast` is null until it's been fetched, on the first visit to the show page. */
export type ShowDetail = WatchlistShow &
  ShowInfo & { seasons: { season: number; episodes: ShowEpisode[] }[]; cast: CastMember[] | null };

/** Inserts or refreshes a show and its episodes. Specials (season 0) are skipped. */
export function saveShow(db: Db, show: ShowInput, episodes: EpisodeInput[]): number {
  return db.transaction(() => {
    const showId = db
      .prepare(
        `INSERT INTO shows (tmdb_id, name, first_air_year, poster_path, tmdb_status, last_episode_tmdb_id, rating,
                            backdrop_path, overview, tagline, genres, creators, synced_at)
         VALUES (:tmdbId, :name, :firstAirYear, :posterPath, :tmdbStatus, :lastEpisodeTmdbId, :rating,
                 :backdropPath, :overview, :tagline, :genres, :creators, datetime('now'))
         ON CONFLICT (tmdb_id) DO UPDATE SET
           name = excluded.name, first_air_year = excluded.first_air_year, poster_path = excluded.poster_path,
           tmdb_status = excluded.tmdb_status, last_episode_tmdb_id = excluded.last_episode_tmdb_id,
           rating = excluded.rating, backdrop_path = excluded.backdrop_path, overview = excluded.overview,
           tagline = excluded.tagline, genres = excluded.genres, creators = excluded.creators,
           synced_at = excluded.synced_at
         RETURNING id`,
      )
      .pluck()
      .get({ ...show, genres: JSON.stringify(show.genres), creators: JSON.stringify(show.creators) }) as number;

    // Episodes are matched on TMDB's id, so renumbering upstream keeps watch history.
    // Episodes TMDB stops listing are kept rather than deleted, for the same reason.
    const upsert = db.prepare(
      `INSERT INTO episodes (tmdb_id, show_id, season, number, name, air_date) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (tmdb_id) DO UPDATE SET
         show_id = excluded.show_id, season = excluded.season, number = excluded.number,
         name = excluded.name, air_date = excluded.air_date`,
    );
    for (const e of episodes) {
      if (e.season > 0) upsert.run(e.tmdbId, showId, e.season, e.number, e.name, e.airDate || null);
    }
    return showId;
  })();
}

export function addShowToWatchlist(db: Db, userId: number, showId: number): void {
  db.prepare("INSERT OR IGNORE INTO watchlist_shows (user_id, show_id) VALUES (?, ?)").run(userId, showId);
}

/** Watch history is kept, so re-adding a show restores its progress. */
export function removeShowFromWatchlist(db: Db, userId: number, showId: number): void {
  db.prepare("DELETE FROM watchlist_shows WHERE user_id = ? AND show_id = ?").run(userId, showId);
}

export function watchlistShowTmdbIds(db: Db, userId: number): Set<number> {
  const ids = db
    .prepare("SELECT s.tmdb_id FROM watchlist_shows w JOIN shows s ON s.id = w.show_id WHERE w.user_id = ?")
    .pluck()
    .all(userId) as number[];
  return new Set(ids);
}

// Shared by the list and detail queries: one row per watchlisted show with progress
// over released episodes and the earliest released episode not yet watched.
const SHOW_PROGRESS_SQL = `
  WITH released AS (
    SELECT e.id, e.show_id, e.season, e.number, e.air_date,
           EXISTS (SELECT 1 FROM watch_events x WHERE x.user_id = :user AND x.episode_id = e.id) AS watched
    FROM episodes e
    JOIN watchlist_shows w ON w.show_id = e.show_id AND w.user_id = :user
    WHERE e.air_date <= :today
  ),
  next AS (
    SELECT show_id, id, season, number,
           row_number() OVER (PARTITION BY show_id ORDER BY season, number) AS rn
    FROM released WHERE NOT watched
  )
  SELECT s.id, s.tmdb_id AS tmdbId, s.name, s.first_air_year AS firstAirYear, s.poster_path AS posterPath, s.rating,
         (SELECT count(*) FROM released r WHERE r.show_id = s.id) AS releasedCount,
         (SELECT count(*) FROM released r WHERE r.show_id = s.id AND r.watched) AS watchedCount,
         n.id AS nextEpisodeId, n.season AS nextSeason, n.number AS nextNumber,
         -- Activity used for ordering: watching, adding, or a new episode airing.
         max(
           w.added_at,
           coalesce((SELECT max(r.air_date) FROM released r WHERE r.show_id = s.id), ''),
           coalesce((SELECT max(x.watched_at) FROM watch_events x JOIN episodes e ON e.id = x.episode_id
                     WHERE x.user_id = :user AND e.show_id = s.id), '')
         ) AS activity
  FROM watchlist_shows w
  JOIN shows s ON s.id = w.show_id
  LEFT JOIN next n ON n.show_id = s.id AND n.rn = 1
  WHERE w.user_id = :user`;

type ProgressRow = Omit<WatchlistShow, "next"> & {
  nextEpisodeId: number | null;
  nextSeason: number | null;
  nextNumber: number | null;
  activity: string;
};

function toWatchlistShow(row: ProgressRow): WatchlistShow {
  return {
    id: row.id,
    tmdbId: row.tmdbId,
    name: row.name,
    firstAirYear: row.firstAirYear,
    posterPath: row.posterPath,
    rating: row.rating,
    releasedCount: row.releasedCount,
    watchedCount: row.watchedCount,
    next:
      row.nextEpisodeId === null
        ? null
        : { episodeId: row.nextEpisodeId, season: row.nextSeason!, number: row.nextNumber! },
  };
}

export function isShowWatched(show: Pick<WatchlistShow, "releasedCount" | "watchedCount">): boolean {
  return show.releasedCount > 0 && show.watchedCount === show.releasedCount;
}

/**
 * A show is Watched once every released episode is; it returns to To watch when a new
 * one airs. Both lists put the most recent activity first.
 */
export function getShowWatchlist(
  db: Db,
  userId: number,
  today: string,
): { toWatch: WatchlistShow[]; watched: WatchlistShow[] } {
  const rows = db
    .prepare(`${SHOW_PROGRESS_SQL} ORDER BY activity DESC, s.id DESC`)
    .all({ user: userId, today }) as ProgressRow[];
  const shows = rows.map(toWatchlistShow);
  return {
    toWatch: shows.filter((s) => !isShowWatched(s)),
    watched: shows.filter(isShowWatched),
  };
}

/** Released episodes of a watchlisted show, grouped by season; null if not on the watchlist. */
export function getShowDetail(db: Db, userId: number, showId: number, today: string): ShowDetail | null {
  const row = db.prepare(`${SHOW_PROGRESS_SQL} AND s.id = :show`).get({ user: userId, today, show: showId }) as
    | ProgressRow
    | undefined;
  if (!row) return null;

  const episodes = db
    .prepare(
      `SELECT e.id, e.season, e.number, e.name, e.air_date AS airDate,
              EXISTS (SELECT 1 FROM watch_events x WHERE x.user_id = ? AND x.episode_id = e.id) AS watched
       FROM episodes e
       WHERE e.show_id = ? AND e.air_date <= ?
       ORDER BY e.season, e.number`,
    )
    .all(userId, showId, today) as (Omit<ShowEpisode, "watched"> & { season: number; watched: 0 | 1 })[];

  const seasons: ShowDetail["seasons"] = [];
  for (const { season, watched, ...episode } of episodes) {
    if (seasons.at(-1)?.season !== season) seasons.push({ season, episodes: [] });
    seasons.at(-1)!.episodes.push({ ...episode, watched: watched === 1 });
  }

  const info = db
    .prepare(
      `SELECT tmdb_status AS status, backdrop_path AS backdropPath, overview, tagline, genres, creators,
              cast_members AS castMembers, cast_fetched_at AS castFetchedAt
       FROM shows WHERE id = ?`,
    )
    .get(showId) as Omit<ShowInfo, "genres" | "creators"> & {
    genres: string | null;
    creators: string | null;
    castMembers: string | null;
    castFetchedAt: string | null;
  };
  const { genres, creators, castMembers, castFetchedAt, ...rest } = info;
  return {
    ...toWatchlistShow(row),
    ...rest,
    genres: parseList(genres),
    creators: parseList(creators),
    seasons,
    cast: castFetchedAt ? parseCast(castMembers) : null,
  };
}

export function saveShowCast(db: Db, showId: number, cast: CastMember[]): void {
  db.prepare("UPDATE shows SET cast_members = ?, cast_fetched_at = datetime('now') WHERE id = ?").run(
    JSON.stringify(cast),
    showId,
  );
}

export function setEpisodeWatched(db: Db, userId: number, episodeId: number, watched: boolean): void {
  if (watched) {
    db.prepare(
      `INSERT INTO watch_events (user_id, episode_id)
       SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM watch_events WHERE user_id = ? AND episode_id = ?)`,
    ).run(userId, episodeId, userId, episodeId);
  } else {
    db.prepare("DELETE FROM watch_events WHERE user_id = ? AND episode_id = ?").run(userId, episodeId);
  }
}

// Bulk marking only ever touches released episodes.
type Scope = { showId: number; today: string } & (
  | { kind: "show" }
  | { kind: "season"; season: number }
  | { kind: "upTo"; season: number; number: number }
);

function scopeFilter(scope: Scope): { sql: string; params: Record<string, number | string> } {
  const params: Record<string, number | string> = { show: scope.showId, today: scope.today };
  let sql = "e.show_id = :show AND e.air_date <= :today";
  if (scope.kind === "season") {
    sql += " AND e.season = :season";
    params.season = scope.season;
  } else if (scope.kind === "upTo") {
    sql += " AND (e.season < :season OR (e.season = :season AND e.number <= :number))";
    Object.assign(params, { season: scope.season, number: scope.number });
  }
  return { sql, params };
}

export function setEpisodesWatched(db: Db, userId: number, scope: Scope, watched: boolean): void {
  const { sql, params } = scopeFilter(scope);
  if (watched) {
    db.prepare(
      `INSERT INTO watch_events (user_id, episode_id)
       SELECT :user, e.id FROM episodes e
       WHERE ${sql} AND NOT EXISTS (SELECT 1 FROM watch_events x WHERE x.user_id = :user AND x.episode_id = e.id)
       ORDER BY e.season, e.number`,
    ).run({ ...params, user: userId });
  } else {
    db.prepare(
      `DELETE FROM watch_events WHERE user_id = :user AND episode_id IN (SELECT e.id FROM episodes e WHERE ${sql})`,
    ).run({ ...params, user: userId });
  }
}

/** The episode's position, for "mark up to here". */
export function episodePosition(db: Db, episodeId: number): { showId: number; season: number; number: number } | null {
  return (
    (db.prepare("SELECT show_id AS showId, season, number FROM episodes WHERE id = ?").get(episodeId) as
      | { showId: number; season: number; number: number }
      | undefined) ?? null
  );
}

/** "S2E05" style label. */
export function episodeCode({ season, number }: { season: number; number: number }): string {
  return `S${season}E${String(number).padStart(2, "0")}`;
}
