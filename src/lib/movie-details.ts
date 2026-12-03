import type { Db } from "./db";
import { saveMovieDetails, type MovieDetail, type MovieDetails } from "./movies";
import { tmdb, toRating, type TmdbClient, type TmdbMovie } from "./tmdb";

/** How many top-billed actors the movie and show pages list. */
export const CAST_LIMIT = 10;
/** Writers listed on the movie page; long credit lists add little. */
const WRITERS_LIMIT = 4;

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
  saveMovieDetails(db, movie.id, details, {
    rating: toRating(data.vote_average),
    backdropPath: data.backdrop_path ?? null,
  });
  return details;
}

export function toMovieDetails(movie: TmdbMovie): MovieDetails {
  const crew = movie.credits?.crew ?? [];
  const names = (members: { name: string }[]) => [...new Set(members.map((m) => m.name))];
  return {
    overview: movie.overview || null,
    tagline: movie.tagline || null,
    runtime: movie.runtime || null,
    originalLanguage: movie.original_language || null,
    genres: (movie.genres ?? []).map((g) => g.name),
    directors: names(crew.filter((c) => c.job === "Director")),
    writers: names(crew.filter((c) => c.department === "Writing")).slice(0, WRITERS_LIMIT),
    cast: [...(movie.credits?.cast ?? [])]
      .sort((a, b) => a.order - b.order)
      .slice(0, CAST_LIMIT)
      .map((c) => ({ name: c.name, character: c.character || null, profilePath: c.profile_path ?? null })),
  };
}
