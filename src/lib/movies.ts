import type { Db } from "./db";

export type MovieInput = {
  tmdbId: number;
  title: string;
  releaseYear: number | null;
  posterPath: string | null;
};

export type WatchlistMovie = MovieInput & { id: number; watched: boolean };

/** Saves the movie (refreshing its details if already known) and adds it to the watchlist. */
export function addMovieToWatchlist(db: Db, userId: number, movie: MovieInput): number {
  return db.transaction(() => {
    const id = db
      .prepare(
        `INSERT INTO movies (tmdb_id, title, release_year, poster_path) VALUES (?, ?, ?, ?)
         ON CONFLICT (tmdb_id) DO UPDATE SET
           title = excluded.title, release_year = excluded.release_year, poster_path = excluded.poster_path
         RETURNING id`,
      )
      .pluck()
      .get(movie.tmdbId, movie.title, movie.releaseYear, movie.posterPath) as number;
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

export function watchlistMovieTmdbIds(db: Db, userId: number): Set<number> {
  const ids = db
    .prepare(
      `SELECT m.tmdb_id FROM watchlist_movies w JOIN movies m ON m.id = w.movie_id WHERE w.user_id = ?`,
    )
    .pluck()
    .all(userId) as number[];
  return new Set(ids);
}
