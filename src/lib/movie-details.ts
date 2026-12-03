import type { Db } from "./db";
import { saveMovieDetails, type MovieDetail, type MovieDetails } from "./movies";
import { tmdb, toRating, type TmdbClient, type TmdbMovie } from "./tmdb";

/** How many top-billed actors the movie page lists. */
export const CAST_LIMIT = 10;

/**
 * The movie's stored details, fetching and saving them first if this is the
 * first time they're needed (1 TMDB call; 0 on every later visit).
 * A failed fetch throws and stores nothing, so the next visit tries again.
 */
export async function ensureMovieDetails(db: Db, movie: MovieDetail, client: TmdbClient = tmdb): Promise<MovieDetails> {
  return movie.details ?? fetchMovieDetails(db, movie, client);
}

/** Fetches and saves the movie's details and rating (1 TMDB call). */
export async function fetchMovieDetails(
  db: Db,
  movie: { id: number; tmdbId: number },
  client: TmdbClient = tmdb,
): Promise<MovieDetails> {
  const data = await client.getMovie(movie.tmdbId);
  const details = toMovieDetails(data);
  saveMovieDetails(db, movie.id, details, toRating(data.vote_average));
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
