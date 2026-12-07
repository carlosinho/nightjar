"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { assertSignedIn } from "@/app/session";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { addMovieToWatchlist, removeMovieFromWatchlist, setMovieWatched, type MovieInput } from "@/lib/movies";
import { assertBoolean, assertId, assertImagePath, assertRating, assertTitle, assertYear } from "@/lib/validate";

/** Saves the movie from its search result, so adding costs no TMDB calls. */
export async function addMovie(movie: MovieInput) {
  await assertSignedIn();
  addMovieToWatchlist(getDb(), DEFAULT_USER_ID, {
    tmdbId: assertId(movie?.tmdbId),
    title: assertTitle(movie?.title),
    releaseYear: assertYear(movie?.releaseYear),
    posterPath: assertImagePath(movie?.posterPath),
    backdropPath: assertImagePath(movie?.backdropPath),
    rating: assertRating(movie?.rating),
  });
  refresh();
}

/** From the movie's own page (`leavePage`), returns to /movies; elsewhere stays put so a search in ?q= is kept. */
export async function removeMovie(movieId: number, leavePage: boolean) {
  await assertSignedIn();
  const leave = assertBoolean(leavePage);
  removeMovieFromWatchlist(getDb(), DEFAULT_USER_ID, assertId(movieId));
  if (leave) redirect("/movies");
  refresh();
}

export async function markMovieWatched(movieId: number, watched: boolean) {
  await assertSignedIn();
  setMovieWatched(getDb(), DEFAULT_USER_ID, assertId(movieId), assertBoolean(watched));
  refresh();
}
