"use server";

import { refresh } from "next/cache";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { addMovieToWatchlist, removeMovieFromWatchlist, setMovieWatched, type MovieInput } from "@/lib/movies";
import { assertBoolean, assertId, assertImagePath, assertTitle, assertYear } from "@/lib/validate";

/** Saves the movie from its search result, so adding costs no TMDB calls. */
export async function addMovie(movie: MovieInput) {
  addMovieToWatchlist(getDb(), DEFAULT_USER_ID, {
    tmdbId: assertId(movie?.tmdbId),
    title: assertTitle(movie?.title),
    releaseYear: assertYear(movie?.releaseYear),
    posterPath: assertImagePath(movie?.posterPath),
  });
  refresh();
}

export async function removeMovie(movieId: number) {
  removeMovieFromWatchlist(getDb(), DEFAULT_USER_ID, assertId(movieId));
  refresh();
}

export async function markMovieWatched(movieId: number, watched: boolean) {
  setMovieWatched(getDb(), DEFAULT_USER_ID, assertId(movieId), assertBoolean(watched));
  refresh();
}
