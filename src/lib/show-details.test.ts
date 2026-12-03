import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import { CAST_LIMIT } from "./movie-details";
import { ensureShowCast } from "./show-details";
import { addShowToWatchlist, getShowDetail, saveShow } from "./shows";
import type { TmdbClient, TmdbShowCredits } from "./tmdb";

const TODAY = "2026-10-21";

const credits: TmdbShowCredits = {
  cast: [
    { name: "Guest", order: 0, profile_path: null, total_episode_count: 1, roles: [{ character: "Cop", episode_count: 1 }] },
    {
      name: "Lead",
      order: 3,
      profile_path: "/lead.jpg",
      total_episode_count: 32,
      roles: [
        { character: "Young Lead", episode_count: 2 },
        { character: "Lead", episode_count: 30 },
      ],
    },
    { name: "Extra", order: 5, total_episode_count: 1, roles: [{ character: "", episode_count: 1 }] },
  ],
};

function fakeClient(getShowCredits: (id: number) => Promise<TmdbShowCredits>) {
  const fn = vi.fn(getShowCredits);
  return { client: { getShowCredits: fn } as unknown as TmdbClient, getShowCredits: fn };
}

let db: Db;
let showId: number;
beforeEach(() => {
  db = openDb(":memory:");
  showId = saveShow(
    db,
    {
      tmdbId: 108978,
      name: "Reacher",
      firstAirYear: 2022,
      posterPath: null,
      tmdbStatus: "Returning Series",
      lastEpisodeTmdbId: null,
      rating: null,
      backdropPath: null,
      overview: null,
      tagline: null,
      genres: [],
      creators: [],
    },
    [],
  );
  addShowToWatchlist(db, USER, showId);
});

const detail = () => getShowDetail(db, USER, showId, TODAY)!;

describe("ensureShowCast", () => {
  it("fetches and saves the cast on the first visit, regulars first, then makes no more calls", async () => {
    const { client, getShowCredits } = fakeClient(async () => credits);

    const first = await ensureShowCast(db, detail(), client);
    const second = await ensureShowCast(db, detail(), client);

    expect(getShowCredits).toHaveBeenCalledTimes(1);
    expect(getShowCredits).toHaveBeenCalledWith(108978);
    expect(first).toEqual([
      { name: "Lead", character: "Lead", profilePath: "/lead.jpg" },
      { name: "Guest", character: "Cop", profilePath: null },
      { name: "Extra", character: null, profilePath: null },
    ]);
    expect(second).toEqual(first);
  });

  it(`keeps only ${CAST_LIMIT} actors`, async () => {
    const cast = Array.from({ length: CAST_LIMIT + 5 }, (_, i) => ({
      name: `Actor ${i}`,
      order: i,
      total_episode_count: 100 - i,
      roles: [],
    }));
    const { client } = fakeClient(async () => ({ cast }));

    expect(await ensureShowCast(db, detail(), client)).toHaveLength(CAST_LIMIT);
  });

  it("stores nothing when TMDB fails, so the next visit tries again", async () => {
    const { client: failing } = fakeClient(async () => {
      throw new Error("offline");
    });
    await expect(ensureShowCast(db, detail(), failing)).rejects.toThrow("offline");
    expect(detail().cast).toBeNull();
  });
});
