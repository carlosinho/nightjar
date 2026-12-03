import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearSearchCache, normaliseQuery, searchMovies, searchTv } from "./search";
import type { TmdbClient } from "./tmdb";

const movieResults = [
  { id: 1, title: "Street Fighter", release_date: "2026-10-16", poster_path: "/a.jpg", backdrop_path: "/a-wide.jpg", vote_average: 6.4 },
  { id: 2, title: "Street Fighter", release_date: "1994-12-23", poster_path: "/b.jpg", vote_average: 0 },
  { id: 3, title: "Street Fighter 7", release_date: "2028-01-01", poster_path: null },
  { id: 4, title: "Street Fighter: Undated", release_date: "", poster_path: null },
];

function fakeClient(results: unknown[] = movieResults) {
  const searchMovies = vi.fn(async () => results);
  const searchTv = vi.fn(async () => tvResults);
  return { client: { searchMovies, searchTv } as unknown as TmdbClient, searchMovies, searchTv };
}

const tvResults = [
  { id: 10, name: "Severance", first_air_date: "2022-02-17", poster_path: "/s.jpg", vote_average: 8.4 },
  { id: 11, name: "Severance: Next", first_air_date: "2027-01-01", poster_path: null },
];

beforeEach(() => clearSearchCache());

describe("searchMovies", () => {
  it("returns released movies with their year and rating, in TMDB order (0 votes is no rating)", async () => {
    const { client } = fakeClient();

    const results = await searchMovies("street fighter", { client, today: "2026-10-21" });

    expect(results).toEqual([
      { tmdbId: 1, title: "Street Fighter", year: 2026, posterPath: "/a.jpg", backdropPath: "/a-wide.jpg", rating: 6.4 },
      { tmdbId: 2, title: "Street Fighter", year: 1994, posterPath: "/b.jpg", backdropPath: null, rating: null },
    ]);
  });

  it("does not call TMDB for very short queries", async () => {
    const { client, searchMovies: api } = fakeClient();

    expect(await searchMovies(" s ", { client })).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });

  it("serves repeat searches from the cache, ignoring case and spacing", async () => {
    const { client, searchMovies: api } = fakeClient();

    await searchMovies("Street Fighter", { client, now: 0 });
    await searchMovies("  street   FIGHTER ", { client, now: 1000 });

    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith("Street Fighter");
  });

  it("refetches after an hour", async () => {
    const { client, searchMovies: api } = fakeClient();

    await searchMovies("street fighter", { client, now: 0 });
    await searchMovies("street fighter", { client, now: 60 * 60 * 1000 + 1 });

    expect(api).toHaveBeenCalledTimes(2);
  });

  it("applies the release filter to cached results using the current date", async () => {
    const { client } = fakeClient();

    await searchMovies("street fighter", { client, today: "2026-10-15" });
    const later = await searchMovies("street fighter", { client, today: "2026-10-16" });

    expect(later.map((r) => r.tmdbId)).toEqual([1, 2]);
  });
});

describe("result limits", () => {
  it("returns at most 10 results, counted after dropping unreleased ones", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      id: i + 1,
      title: `Movie ${i + 1}`,
      release_date: i % 2 ? "2001-01-01" : "2099-01-01",
      poster_path: null,
    }));
    const { client } = fakeClient([...many, ...many.map((m) => ({ ...m, id: m.id + 100, release_date: "2001-01-01" }))]);

    const results = await searchMovies("movie", { client, today: "2026-10-21" });

    expect(results).toHaveLength(10);
    expect(results.slice(0, 3).map((r) => r.tmdbId)).toEqual([2, 4, 6]);
  });
});

describe("searchTv", () => {
  it("returns released shows with their first-air year", async () => {
    const { client, searchTv: api } = fakeClient();

    const results = await searchTv("severance", { client, today: "2026-10-21" });

    expect(results).toEqual([{ tmdbId: 10, title: "Severance", year: 2022, posterPath: "/s.jpg", backdropPath: null, rating: 8.4 }]);
    expect(api).toHaveBeenCalledWith("severance");
  });

  it("caches TV and movie searches separately", async () => {
    const { client, searchMovies: movies, searchTv: tv } = fakeClient();

    await searchMovies("severance", { client });
    await searchTv("severance", { client });

    expect(movies).toHaveBeenCalledTimes(1);
    expect(tv).toHaveBeenCalledTimes(1);
  });
});

describe("normaliseQuery", () => {
  it("trims and collapses whitespace", () => {
    expect(normaliseQuery("  the   office ")).toBe("the office");
  });
});
