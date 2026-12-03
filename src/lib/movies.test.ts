import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import {
  addMovieToWatchlist,
  getMovieDetail,
  getMovieWatchlist,
  moviesToFetch,
  removeMovieFromWatchlist,
  saveMovieDetails,
  setMovieWatched,
  watchlistMovieTmdbIds,
} from "./movies";

const streetFighter1994 = { tmdbId: 11667, title: "Street Fighter", releaseYear: 1994, posterPath: "/sf94.jpg", rating: 4.4 };
const streetFighter2026 = { tmdbId: 9000, title: "Street Fighter", releaseYear: 2026, posterPath: null, rating: null };

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
});

const titles = (list: { releaseYear: number | null }[]) => list.map((m) => m.releaseYear);

describe("movie watchlist", () => {
  it("adds movies to To watch, newest first", () => {
    addMovieToWatchlist(db, USER, streetFighter1994);
    addMovieToWatchlist(db, USER, streetFighter2026);

    const { toWatch, watched } = getMovieWatchlist(db, USER);
    expect(titles(toWatch)).toEqual([2026, 1994]);
    expect(toWatch[1]).toMatchObject({ ...streetFighter1994, watched: false });
    expect(watched).toEqual([]);
  });

  it("adding twice keeps one entry and refreshes the stored details", () => {
    addMovieToWatchlist(db, USER, streetFighter1994);
    const id = addMovieToWatchlist(db, USER, { ...streetFighter1994, posterPath: "/new.jpg", rating: 4.6 });

    const { toWatch } = getMovieWatchlist(db, USER);
    expect(toWatch).toHaveLength(1);
    expect(toWatch[0]).toMatchObject({ id, posterPath: "/new.jpg", rating: 4.6 });
  });

  it("moves movies between To watch and Watched", () => {
    const id = addMovieToWatchlist(db, USER, streetFighter1994);

    setMovieWatched(db, USER, id, true);
    setMovieWatched(db, USER, id, true); // idempotent
    expect(getMovieWatchlist(db, USER).watched.map((m) => m.id)).toEqual([id]);
    expect(db.prepare("SELECT count(*) FROM watch_events").pluck().get()).toBe(1);

    setMovieWatched(db, USER, id, false);
    expect(getMovieWatchlist(db, USER).toWatch.map((m) => m.id)).toEqual([id]);
  });

  it("orders Watched by most recently watched", () => {
    const a = addMovieToWatchlist(db, USER, streetFighter1994);
    const b = addMovieToWatchlist(db, USER, streetFighter2026);

    setMovieWatched(db, USER, b, true);
    setMovieWatched(db, USER, a, true);

    expect(getMovieWatchlist(db, USER).watched.map((m) => m.id)).toEqual([a, b]);
  });

  it("removing keeps watch history, so re-adding restores Watched", () => {
    const id = addMovieToWatchlist(db, USER, streetFighter1994);
    setMovieWatched(db, USER, id, true);

    removeMovieFromWatchlist(db, USER, id);
    expect(getMovieWatchlist(db, USER)).toEqual({ toWatch: [], watched: [] });

    addMovieToWatchlist(db, USER, streetFighter1994);
    expect(getMovieWatchlist(db, USER).watched.map((m) => m.id)).toEqual([id]);
  });

  it("reports which TMDB ids are on the watchlist", () => {
    addMovieToWatchlist(db, USER, streetFighter1994);

    expect(watchlistMovieTmdbIds(db, USER)).toEqual(new Set([11667]));
  });
});

describe("movie detail", () => {
  const details = {
    overview: "A street fight.",
    runtime: 102,
    genres: ["Action", "Thriller"],
    cast: [{ name: "Jean-Claude Van Damme", character: "Guile" }, { name: "Extra", character: null }],
  };

  it("returns the movie with no details until they're saved, then the saved details", () => {
    const id = addMovieToWatchlist(db, USER, streetFighter1994);
    setMovieWatched(db, USER, id, true);

    expect(getMovieDetail(db, USER, id)).toEqual({ id, ...streetFighter1994, watched: true, details: null });

    saveMovieDetails(db, id, details, 4.5);
    expect(getMovieDetail(db, USER, id)).toMatchObject({ rating: 4.5, details });
  });

  it("keeps saved details when the movie is added again from search", () => {
    const id = addMovieToWatchlist(db, USER, streetFighter1994);
    saveMovieDetails(db, id, details, 4.4);

    addMovieToWatchlist(db, USER, { ...streetFighter1994, posterPath: "/new.jpg" });

    expect(getMovieDetail(db, USER, id)).toMatchObject({ posterPath: "/new.jpg", details });
  });

  it("lists watchlisted movies with neither details nor a rating for the sync to fetch", () => {
    addMovieToWatchlist(db, USER, streetFighter1994);
    const unrated = addMovieToWatchlist(db, USER, streetFighter2026);
    const removed = addMovieToWatchlist(db, USER, { ...streetFighter2026, tmdbId: 9001 });
    removeMovieFromWatchlist(db, USER, removed);

    expect(moviesToFetch(db)).toEqual([{ id: unrated, tmdbId: 9000 }]);

    saveMovieDetails(db, unrated, details, null);
    expect(moviesToFetch(db)).toEqual([]);
  });

  it("is null for movies that aren't on the watchlist", () => {
    const id = addMovieToWatchlist(db, USER, streetFighter1994);
    removeMovieFromWatchlist(db, USER, id);

    expect(getMovieDetail(db, USER, id)).toBeNull();
    expect(getMovieDetail(db, USER, 999)).toBeNull();
  });
});
