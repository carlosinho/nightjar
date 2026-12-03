import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import { CAST_LIMIT, ensureMovieDetails } from "./movie-details";
import { addMovieToWatchlist, getMovieDetail } from "./movies";
import type { TmdbClient, TmdbMovie } from "./tmdb";

const tmdbMovie: TmdbMovie = {
  id: 603,
  title: "The Matrix",
  overview: "A hacker learns the truth.",
  tagline: "Welcome to the Real World.",
  runtime: 136,
  original_language: "en",
  genres: [
    { id: 28, name: "Action" },
    { id: 878, name: "Science Fiction" },
  ],
  vote_average: 8.2,
  backdrop_path: "/matrix-wide.jpg",
  credits: {
    cast: [
      { name: "Laurence Fishburne", character: "Morpheus", order: 1, profile_path: "/lf.jpg" },
      { name: "Keanu Reeves", character: "Neo", order: 0, profile_path: "/kr.jpg" },
      { name: "Uncredited", character: "", order: 2, profile_path: null },
    ],
    crew: [
      { name: "Lana Wachowski", job: "Director", department: "Directing" },
      { name: "Lilly Wachowski", job: "Director", department: "Directing" },
      { name: "Lana Wachowski", job: "Writer", department: "Writing" },
      { name: "Lilly Wachowski", job: "Writer", department: "Writing" },
      { name: "Bill Pope", job: "Director of Photography", department: "Camera" },
    ],
  },
};

function fakeClient(getMovie: (id: number) => Promise<TmdbMovie>) {
  const fn = vi.fn(getMovie);
  return { client: { getMovie: fn } as unknown as TmdbClient, getMovie: fn };
}

let db: Db;
let movieId: number;
beforeEach(() => {
  db = openDb(":memory:");
  movieId = addMovieToWatchlist(db, USER, { tmdbId: 603, title: "The Matrix", releaseYear: 1999, posterPath: null, backdropPath: null, rating: null });
});

const detail = () => getMovieDetail(db, USER, movieId)!;

describe("ensureMovieDetails", () => {
  it("fetches and saves details on the first visit, then makes no more calls", async () => {
    const { client, getMovie } = fakeClient(async () => tmdbMovie);

    const first = await ensureMovieDetails(db, detail(), client);
    const second = await ensureMovieDetails(db, detail(), client);

    expect(getMovie).toHaveBeenCalledTimes(1);
    expect(getMovie).toHaveBeenCalledWith(603);
    expect(first).toEqual({
      overview: "A hacker learns the truth.",
      tagline: "Welcome to the Real World.",
      runtime: 136,
      originalLanguage: "en",
      genres: ["Action", "Science Fiction"],
      directors: ["Lana Wachowski", "Lilly Wachowski"],
      writers: ["Lana Wachowski", "Lilly Wachowski"],
      cast: [
        { name: "Keanu Reeves", character: "Neo", profilePath: "/kr.jpg" },
        { name: "Laurence Fishburne", character: "Morpheus", profilePath: "/lf.jpg" },
        { name: "Uncredited", character: null, profilePath: null },
      ],
    });
    expect(second).toEqual(first);
    expect(detail()).toMatchObject({ rating: 8.2, backdropPath: "/matrix-wide.jpg" });
  });

  it(`keeps only the top ${CAST_LIMIT} billed actors and treats empty values as missing`, async () => {
    const cast = Array.from({ length: CAST_LIMIT + 5 }, (_, i) => ({ name: `Actor ${i}`, character: "X", order: i }));
    const { client } = fakeClient(async () => ({ ...tmdbMovie, overview: "", tagline: "", runtime: 0, credits: { cast } }));

    const details = await ensureMovieDetails(db, detail(), client);

    expect(details.cast.map((c) => c.name)).toEqual(cast.slice(0, CAST_LIMIT).map((c) => c.name));
    expect(details).toMatchObject({ overview: null, tagline: null, runtime: null, directors: [], writers: [] });
  });

  it("stores nothing when TMDB fails, so the next visit tries again", async () => {
    const { client: failing } = fakeClient(async () => {
      throw new Error("offline");
    });
    await expect(ensureMovieDetails(db, detail(), failing)).rejects.toThrow("offline");
    expect(detail().details).toBeNull();

    const { client, getMovie } = fakeClient(async () => tmdbMovie);
    await ensureMovieDetails(db, detail(), client);
    expect(getMovie).toHaveBeenCalledTimes(1);
    expect(detail().details?.runtime).toBe(136);
  });
});
