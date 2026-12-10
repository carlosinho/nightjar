import type { Db } from "./db";

export type MovieInput = {
  tmdbId: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
  /** Wide image for page headers; from the search result, refreshed by the details fetch. */
  backdropPath: string | null;
  /** TMDB user rating, 0–10; null when nobody has voted. */
  rating: number | null;
};

export type WatchlistMovie = MovieInput & { id: number; watched: boolean };

/** Shared by movie and show casts. */
export type CastMember = { name: string; character: string | null; profilePath: string | null };

/** Shown on the movie page; fetched from TMDB once, by the sync or on the first visit. */
export type MovieDetails = {
  overview: string | null;
  tagline: string | null;
  runtime: number | null;
  /** ISO 639-1 code, e.g. "en". */
  originalLanguage: string | null;
  genres: string[];
  directors: string[];
  writers: string[];
  cast: CastMember[];
};

/** 136 → "2h 16m", 45 → "45m". */
export function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
}

/** `details` is null until they've been fetched. `userRating` is the user's own 1–5 stars, null if unrated. */
export type MovieDetail = WatchlistMovie & { details: MovieDetails | null; userRating: number | null };

/** Saves the movie (refreshing its details if already known) and adds it to the watchlist. */
export function addMovieToWatchlist(db: Db, userId: number, movie: MovieInput): number {
  return db.transaction(() => {
    const id = db
      .prepare(
        `INSERT INTO movies (tmdb_id, title, release_year, poster_path, backdrop_path, rating) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (tmdb_id) DO UPDATE SET
           title = excluded.title, release_year = excluded.release_year, poster_path = excluded.poster_path,
           backdrop_path = excluded.backdrop_path, rating = excluded.rating
         RETURNING id`,
      )
      .pluck()
      .get(movie.tmdbId, movie.title, movie.releaseYear, movie.posterPath, movie.backdropPath, movie.rating) as number;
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
      `SELECT m.id, m.tmdb_id AS tmdbId, m.title, m.release_year AS releaseYear, m.poster_path AS posterPath,
              m.backdrop_path AS backdropPath, m.rating,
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
      `SELECT m.id, m.tmdb_id AS tmdbId, m.title, m.release_year AS releaseYear, m.poster_path AS posterPath,
              m.backdrop_path AS backdropPath, m.rating, m.overview, m.tagline, m.runtime,
              m.original_language AS originalLanguage, m.genres, m.directors, m.writers,
              m.cast_members AS castMembers, m.details_fetched_at AS detailsFetchedAt,
              EXISTS (SELECT 1 FROM watch_events e WHERE e.user_id = w.user_id AND e.movie_id = m.id) AS watched,
              (SELECT r.stars FROM user_ratings r WHERE r.user_id = w.user_id AND r.movie_id = m.id) AS userRating
       FROM watchlist_movies w
       JOIN movies m ON m.id = w.movie_id
       WHERE w.user_id = ? AND m.id = ?`,
    )
    .get(userId, movieId) as
    | (MovieInput & {
        id: number;
        overview: string | null;
        tagline: string | null;
        runtime: number | null;
        originalLanguage: string | null;
        genres: string | null;
        directors: string | null;
        writers: string | null;
        castMembers: string | null;
        detailsFetchedAt: string | null;
        watched: number;
        userRating: number | null;
      })
    | undefined;
  if (!row) return null;

  const {
    overview,
    tagline,
    runtime,
    originalLanguage,
    genres,
    directors,
    writers,
    castMembers,
    detailsFetchedAt,
    watched,
    ...movie
  } = row;
  return {
    ...movie,
    watched: watched === 1,
    details: detailsFetchedAt
      ? {
          overview,
          tagline,
          runtime,
          originalLanguage,
          genres: parseList(genres),
          directors: parseList(directors),
          writers: parseList(writers),
          cast: parseCast(castMembers),
        }
      : null,
  };
}

/** JSON array column; NULL reads as empty. */
export function parseList(json: string | null): string[] {
  return JSON.parse(json ?? "[]");
}

/** JSON cast column; NULL reads as empty. */
export function parseCast(json: string | null): CastMember[] {
  return JSON.parse(json ?? "[]");
}

/** Saves the movie page details, plus the rating and backdrop that come with them. */
export function saveMovieDetails(
  db: Db,
  movieId: number,
  details: MovieDetails,
  { rating, backdropPath }: { rating: number | null; backdropPath: string | null },
): void {
  db.prepare(
    `UPDATE movies SET overview = :overview, tagline = :tagline, runtime = :runtime,
       original_language = :originalLanguage, genres = :genres, directors = :directors, writers = :writers,
       cast_members = :cast, rating = :rating, backdrop_path = :backdropPath, details_fetched_at = datetime('now')
     WHERE id = :id`,
  ).run({
    id: movieId,
    overview: details.overview,
    tagline: details.tagline,
    runtime: details.runtime,
    originalLanguage: details.originalLanguage,
    genres: JSON.stringify(details.genres),
    directors: JSON.stringify(details.directors),
    writers: JSON.stringify(details.writers),
    cast: JSON.stringify(details.cast),
    rating,
    backdropPath,
  });
}

/**
 * Watchlisted movies whose details haven't been fetched: added since the last sync
 * and not opened yet. The daily sync fetches
 * each once, so movie pages and the home banner rarely need TMDB.
 */
export function moviesToFetch(db: Db): { id: number; tmdbId: number }[] {
  return db
    .prepare(
      `SELECT DISTINCT m.id, m.tmdb_id AS tmdbId FROM movies m
       JOIN watchlist_movies w ON w.movie_id = m.id
       WHERE m.details_fetched_at IS NULL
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
