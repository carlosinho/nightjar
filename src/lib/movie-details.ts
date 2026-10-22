import type { Db } from "./db";
import { saveMovieDetails, type MovieDetail, type MovieDetails } from "./movies";
import { tmdb, type TmdbClient, type TmdbMovie } from "./tmdb";

/** How many top-billed actors the movie page lists. */
export const CAST_LIMIT = 10;

/**
 * The movie's stored details, fetching and saving them first if this is the
 * first time they're needed (1 TMDB call; 0 on every later visit).
 * A failed fetch throws and stores nothing, so the next visit tries again.
 */
export async function ensureMovieDetails(db: Db, movie: MovieDetail, client: TmdbClient = tmdb): Promise<MovieDetails> {
  if (movie.details) return movie.details;
  const details = toMovieDetails(await client.getMovie(movie.tmdbId));
  saveMovieDetails(db, movie.id, details);
  return details;
}

export function toMovieDetails(movie: TmdbMovie): MovieDetails {
  return {
    overview: movie.overview || null,
    runtime: movie.runtime || null,
    genres: (movie.genres ?? []).map((g) => g.name),
    cast: [...(movie.credits?.cast ?? [])]
      .sort((a, b) => a.order - b.order)
      .slice(0, CAST_LIMIT)
      .map((c) => ({ name: c.name, character: c.character || null })),
  };
}
