import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import { addMovieToWatchlist, removeMovieFromWatchlist, setMovieWatched } from "./movies";
import { getUserRating, setUserRating } from "./user-ratings";

const movie = { tmdbId: 11667, title: "Street Fighter", releaseYear: 1994, posterPath: null, backdropPath: null, rating: 4.4 };

let db: Db;
let movieId: number;
beforeEach(() => {
  db = openDb(":memory:");
  movieId = addMovieToWatchlist(db, USER, movie);
});

describe("user ratings", () => {
  it("saves, replaces and clears a movie's rating", () => {
    expect(getUserRating(db, USER, "movie", movieId)).toBeNull();

    setUserRating(db, USER, "movie", movieId, 4);
    expect(getUserRating(db, USER, "movie", movieId)).toBe(4);

    setUserRating(db, USER, "movie", movieId, 2);
    expect(getUserRating(db, USER, "movie", movieId)).toBe(2);
    expect(db.prepare("SELECT count(*) FROM user_ratings").pluck().get()).toBe(1);

    setUserRating(db, USER, "movie", movieId, null);
    expect(getUserRating(db, USER, "movie", movieId)).toBeNull();
  });

  it("is kept when the movie is unwatched or removed from the watchlist", () => {
    setMovieWatched(db, USER, movieId, true);
    setUserRating(db, USER, "movie", movieId, 5);

    setMovieWatched(db, USER, movieId, false);
    removeMovieFromWatchlist(db, USER, movieId);
    expect(getUserRating(db, USER, "movie", movieId)).toBe(5);
  });

  it("keeps each user's ratings, and shows and movies with the same id, apart", () => {
    db.prepare("INSERT INTO users (id, name) VALUES (2, 'other')").run();
    db.prepare("INSERT INTO shows (id, tmdb_id, name) VALUES (?, 1399, 'Show')").run(movieId);

    setUserRating(db, USER, "movie", movieId, 3);
    setUserRating(db, USER, "show", movieId, 5);
    setUserRating(db, 2, "movie", movieId, 1);

    expect(getUserRating(db, USER, "movie", movieId)).toBe(3);
    expect(getUserRating(db, USER, "show", movieId)).toBe(5);
    expect(getUserRating(db, 2, "movie", movieId)).toBe(1);
    expect(getUserRating(db, 2, "show", movieId)).toBeNull();
  });
});
