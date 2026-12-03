import { describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_ID, openDb } from "./db";
import { getShowWatchlist, addShowToWatchlist } from "./shows";
import type { TmdbClient, TmdbSeason, TmdbShowWithSeasons } from "./tmdb";
import { importShow } from "./tv-import";

function season(n: number, count = 2): TmdbSeason {
  return {
    season_number: n,
    episodes: Array.from({ length: count }, (_, i) => ({
      id: n * 100 + i + 1,
      season_number: n,
      episode_number: i + 1,
      name: `Episode ${i + 1}`,
      air_date: "2020-01-01",
    })),
  };
}

/** A fake TMDB where the show has the given season numbers. */
function fakeClient(seasonNumbers: number[]) {
  const all = new Map(seasonNumbers.map((n) => [n, season(n)]));
  const pick = (requested: number[]) => requested.flatMap((n) => (all.has(n) ? [all.get(n)!] : []));
  const getShow = vi.fn(async (id: number, requested: number[] = []): Promise<TmdbShowWithSeasons> => ({
    id,
    name: "Long Show",
    first_air_date: "1989-12-17",
    poster_path: "/p.jpg",
    backdrop_path: "/wide.jpg",
    overview: "A long show.",
    tagline: "",
    genres: [{ id: 1, name: "Animation" }],
    created_by: [{ name: "Creator" }],
    status: "Returning Series",
    number_of_seasons: seasonNumbers.filter((n) => n > 0).length,
    seasons: [0, ...seasonNumbers].map((n) => ({ season_number: n, episode_count: 2, air_date: null })),
    last_episode_to_air: null,
    appendedSeasons: pick(requested),
  }));
  const getSeasons = vi.fn(async (_id: number, requested: number[]) => pick(requested));
  return { client: { getShow, getSeasons } as unknown as TmdbClient, getShow, getSeasons };
}

describe("importShow", () => {
  it("fetches a show of up to 20 seasons in a single call", async () => {
    const db = openDb(":memory:");
    const { client, getShow, getSeasons } = fakeClient([1, 2, 3]);

    const id = await importShow(db, 42, client);

    expect(getShow).toHaveBeenCalledTimes(1);
    expect(getShow.mock.calls[0][1]).toHaveLength(20);
    expect(getSeasons).not.toHaveBeenCalled();
    expect(db.prepare("SELECT count(*) FROM episodes WHERE show_id = ?").pluck().get(id)).toBe(6);
    expect(
      db.prepare("SELECT name, first_air_year, poster_path, backdrop_path, overview, tagline, genres, creators FROM shows").get(),
    ).toEqual({
      name: "Long Show",
      first_air_year: 1989,
      poster_path: "/p.jpg",
      backdrop_path: "/wide.jpg",
      overview: "A long show.",
      tagline: null,
      genres: '["Animation"]',
      creators: '["Creator"]',
    });
  });

  it("fetches seasons beyond 20, and any with unusual numbers, in follow-up calls", async () => {
    const db = openDb(":memory:");
    const numbers = [...Array.from({ length: 38 }, (_, i) => i + 1), 2024];
    const { client, getSeasons } = fakeClient(numbers);

    await importShow(db, 456, client);

    expect(getSeasons).toHaveBeenCalledTimes(1);
    expect(getSeasons.mock.calls[0][1]).toEqual([...Array.from({ length: 18 }, (_, i) => i + 21), 2024]);
    expect(db.prepare("SELECT count(DISTINCT season) FROM episodes").pluck().get()).toBe(39);
  });

  it("produces a show the watchlist can use", async () => {
    const db = openDb(":memory:");
    const { client } = fakeClient([1]);

    const id = await importShow(db, 7, client);
    addShowToWatchlist(db, DEFAULT_USER_ID, id);

    expect(getShowWatchlist(db, DEFAULT_USER_ID, "2026-10-21").toWatch[0]).toMatchObject({
      name: "Long Show",
      releasedCount: 2,
      next: { season: 1, number: 1 },
    });
  });
});
