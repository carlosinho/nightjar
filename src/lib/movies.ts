import type { Db } from "./db";

export type MovieInput = {
  tmdbId: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
  /** TMDB user rating, 0–10; null when nobody has voted. */
  rating: number | null;
};

export type WatchlistMovie = MovieInput & { id: number; watched: boolean };

export type CastMember = { name: string; character: string | null };

/** Shown on the movie page; fetched from TMDB once, on the first visit. */
export type MovieDetails = {
  overview: string | null;
  runtime: number | null;
  genres: string[];
  cast: CastMember[];
};

/** 136 → "2h 16m", 45 → "45m". */
export function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
}

/** `details` is null until they've been fetched. */
export type MovieDetail = WatchlistMovie & { details: MovieDetails | null };

/** Saves the movie (refreshing its details if already known) and adds it to the watchlist. */
export function addMovieToWatchlist(db: Db, userId: number, movie: MovieInput): number {
  return db.transaction(() => {
    const id = db
      .prepare(
        `INSERT INTO movies (tmdb_id, title, release_year, poster_path, rating) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (tmdb_id) DO UPDATE SET
           title = excluded.title, release_year = excluded.release_year, poster_path = excluded.poster_path,
           rating = excluded.rating
         RETURNING id`,
      )
      .pluck()
      .get(movie.tmdbId, movie.title, movie.releaseYear, movie.posterPath, movie.rating) as number;
    db.prepare("INSERT OR IGNORE INTO watchlist_movies (user_id, movie_id) VALUES (?, ?)").run(userId, id);
    return id;
  })();
}

/** Watch history is kept, so re-adding a movie remembers that it was watched. */
export function removeMovieFromWatchlist(db: Db, userId: number, movieId: number): void {
  db.prepare("DELETE FROM watchlist_movies WHERE user_id = ? AND movie_id = ?").run(userId, movieId);
}

export function setMovieWatched(db: Db, userId: number, movieId: number, watched: boolean): void {
  if (watched) {
    db.prepare(
      `INSERT INTO watch_events (user_id, movie_id)
       SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM watch_events WHERE user_id = ? AND movie_id = ?)`,
    ).run(userId, movieId, userId, movieId);
  } else {
    db.prepare("DELETE FROM watch_events WHERE user_id = ? AND movie_id = ?").run(userId, movieId);
  }
}

/** To watch: most recently added first. Watched: most recently watched first. */
export function getMovieWatchlist(db: Db, userId: number): { toWatch: WatchlistMovie[]; watched: WatchlistMovie[] } {
  const rows = db
    .prepare(
      `SELECT m.id, m.tmdb_id AS tmdbId, m.title, m.release_year AS releaseYear, m.poster_path AS posterPath, m.rating,
              (SELECT max(e.id) FROM watch_events e WHERE e.user_id = w.user_id AND e.movie_id = m.id) AS lastWatchId
       FROM watchlist_movies w
       JOIN movies m ON m.id = w.movie_id
       WHERE w.user_id = ?
       ORDER BY lastWatchId DESC, w.added_at DESC, w.rowid DESC`,
    )
    .all(userId) as (MovieInput & { id: number; lastWatchId: number | null })[];

  const movies = rows.map(({ lastWatchId, ...movie }) => ({ ...movie, watched: lastWatchId !== null }));
  return {
    toWatch: movies.filter((m) => !m.watched),
    watched: movies.filter((m) => m.watched),
  };
}

/** One movie on the user's watchlist, or null if it isn't on it. */
export function getMovieDetail(db: Db, userId: number, movieId: number): MovieDetail | null {
  const row = db
    .prepare(
      `SELECT m.id, m.tmdb_id AS tmdbId, m.title, m.release_year AS releaseYear, m.poster_path AS posterPath, m.rating,
              m.overview, m.runtime, m.genres, m.cast_members AS castMembers, m.details_fetched_at AS detailsFetchedAt,
              EXISTS (SELECT 1 FROM watch_events e WHERE e.user_id = w.user_id AND e.movie_id = m.id) AS watched
       FROM watchlist_movies w
       JOIN movies m ON m.id = w.movie_id
       WHERE w.user_id = ? AND m.id = ?`,
    )
    .get(userId, movieId) as
    | (MovieInput & {
        id: number;
        overview: string | null;
        runtime: number | null;
        genres: string | null;
        castMembers: string | null;
        detailsFetchedAt: string | null;
        watched: number;
      })
    | undefined;
  if (!row) return null;

  const { overview, runtime, genres, castMembers, detailsFetchedAt, watched, ...movie } = row;
  return {
    ...movie,
    watched: watched === 1,
    details: detailsFetchedAt
      ? { overview, runtime, genres: JSON.parse(genres ?? "[]"), cast: JSON.parse(castMembers ?? "[]") }
      : null,
  };
}

/** Saves the movie page details, plus the rating that comes with them. */
export function saveMovieDetails(db: Db, movieId: number, details: MovieDetails, rating: number | null): void {
  db.prepare(
    `UPDATE movies SET overview = ?, runtime = ?, genres = ?, cast_members = ?, rating = ?,
       details_fetched_at = datetime('now')
     WHERE id = ?`,
  ).run(
    details.overview,
    details.runtime,
    JSON.stringify(details.genres),
    JSON.stringify(details.cast),
    rating,
    movieId,
  );
}

/**
 * Watchlisted movies with neither details nor a rating: added without one, or
 * from before ratings were stored. The daily sync fetches each once.
 */
export function moviesToFetch(db: Db): { id: number; tmdbId: number }[] {
  return db
    .prepare(
      `SELECT DISTINCT m.id, m.tmdb_id AS tmdbId FROM movies m
       JOIN watchlist_movies w ON w.movie_id = m.id
       WHERE m.details_fetched_at IS NULL AND m.rating IS NULL
       ORDER BY m.id`,
    )
    .all() as { id: number; tmdbId: number }[];
}

export function watchlistMovieTmdbIds(db: Db, userId: number): Set<number> {
  const ids = db
    .prepare(
      `SELECT m.tmdb_id FROM watchlist_movies w JOIN movies m ON m.id = w.movie_id WHERE w.user_id = ?`,
    )
    .pluck()
    .all(userId) as number[];
  return new Set(ids);
}
