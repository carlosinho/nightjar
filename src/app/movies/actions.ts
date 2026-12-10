"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { assertSignedIn } from "@/app/session";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { addMovieToWatchlist, getMovieDetail, removeMovieFromWatchlist, setMovieWatched, type MovieInput } from "@/lib/movies";
import { setUserRating } from "@/lib/user-ratings";
import {
  assertBoolean,
  assertId,
  assertImagePath,
  assertRating,
  assertStars,
  assertTitle,
  assertYear,
} from "@/lib/validate";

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

/** The user's own 1–5 stars, or null to clear them. Only a watched movie on the watchlist can be rated. */
export async function rateMovie(movieId: number, stars: number | null) {
  await assertSignedIn();
  const id = assertId(movieId);
  const value = assertStars(stars);
  const db = getDb();
  if (!getMovieDetail(db, DEFAULT_USER_ID, id)?.watched) throw new Error("Only watched movies can be rated");
  setUserRating(db, DEFAULT_USER_ID, "movie", id, value);
  refresh();
}
