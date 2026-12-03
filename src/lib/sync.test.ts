import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import { addMovieToWatchlist, getMovieDetail, saveMovieDetails } from "./movies";
import { addShowToWatchlist, getShowWatchlist, setEpisodesWatched } from "./shows";
import { getLastSyncAt, isSyncDue, showsToSync, syncAll, syncShow, SYNC_INTERVAL_MS } from "./sync";
import type { TmdbClient, TmdbMovie, TmdbSeason, TmdbShowWithSeasons } from "./tmdb";
import { importShow } from "./tv-import";

const TODAY = "2026-10-21";

/** A fake TMDB holding one show per id; tests edit `shows` to simulate changes upstream. */
function fakeTmdb() {
  const shows = new Map<number, { status: string; seasons: Map<number, string[]> }>();
  const episodesOf = (tmdbId: number, season: number, dates: string[]): TmdbSeason => ({
    season_number: season,
    episodes: dates.map((air_date, i) => ({
      id: tmdbId * 10_000 + season * 100 + i + 1,
      season_number: season,
      episode_number: i + 1,
      name: `Episode ${i + 1}`,
      air_date,
    })),
  });
  const pick = (tmdbId: number, requested: number[]) => {
    const show = shows.get(tmdbId)!;
    return requested.filter((n) => show.seasons.has(n)).map((n) => episodesOf(tmdbId, n, show.seasons.get(n)!));
  };
  const getShow = vi.fn(async (tmdbId: number, requested: number[] = []): Promise<TmdbShowWithSeasons> => {
    const show = shows.get(tmdbId);
    if (!show) throw new Error(`TMDB 404 for /tv/${tmdbId}`);
    return {
      id: tmdbId,
      name: `Show ${tmdbId}`,
      first_air_date: "2020-01-01",
      poster_path: null,
      status: show.status,
      vote_average: 7.5,
      backdrop_path: "/show-wide.jpg",
      overview: `About show ${tmdbId}`,
      number_of_seasons: show.seasons.size,
      seasons: [...show.seasons.keys()].map((n) => ({ season_number: n, episode_count: 0, air_date: null })),
      last_episode_to_air: null,
      appendedSeasons: pick(tmdbId, requested),
    };
  });
  const getSeasons = vi.fn(async (tmdbId: number, requested: number[]) => pick(tmdbId, requested));
  const getMovie = vi.fn(
    async (tmdbId: number): Promise<TmdbMovie> => ({
      id: tmdbId,
      title: `Movie ${tmdbId}`,
      overview: null,
      runtime: 100,
      genres: [],
      vote_average: 6.9,
      backdrop_path: "/wide.jpg",
      credits: { cast: [] },
    }),
  );
  const client = { getShow, getSeasons, getMovie } as unknown as TmdbClient;
  const calls = () => getShow.mock.calls.length + getSeasons.mock.calls.length;
  return { shows, client, getShow, getSeasons, getMovie, calls };
}

let db: Db;
let tmdb: ReturnType<typeof fakeTmdb>;

beforeEach(() => {
  db = openDb(":memory:");
  tmdb = fakeTmdb();
});

async function watch(tmdbId: number, status: string, seasons: Record<number, string[]>) {
  tmdb.shows.set(tmdbId, { status, seasons: new Map(Object.entries(seasons).map(([n, d]) => [Number(n), d])) });
  const id = await importShow(db, tmdbId, tmdb.client);
  addShowToWatchlist(db, USER, id);
  tmdb.getShow.mockClear();
  tmdb.getSeasons.mockClear();
  return id;
}

describe("syncShow", () => {
  it("costs one call when nothing changed, asking for the latest season and the next", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"], 2: ["2021-01-01"] });

    await syncShow(db, 1, tmdb.client);

    expect(tmdb.calls()).toBe(1);
    expect(tmdb.getShow.mock.calls[0][1]).toEqual([2, 3]);
  });

  it("picks up a new episode in the current season in that same call", async () => {
    const id = await watch(1, "Returning Series", { 1: ["2026-10-14"] });
    setEpisodesWatched(db, USER, { kind: "show", showId: id, today: TODAY }, true);
    expect(getShowWatchlist(db, USER, TODAY).watched).toHaveLength(1);

    tmdb.shows.get(1)!.seasons.set(1, ["2026-10-14", "2026-10-21"]);
    await syncShow(db, 1, tmdb.client);

    expect(tmdb.calls()).toBe(1);
    const { toWatch } = getShowWatchlist(db, USER, TODAY);
    expect(toWatch[0]).toMatchObject({ releasedCount: 2, watchedCount: 1, next: { season: 1, number: 2 } });
  });

  it("picks up a new season in that same call", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });

    tmdb.shows.get(1)!.seasons.set(2, ["2026-10-20"]);
    await syncShow(db, 1, tmdb.client);

    expect(tmdb.calls()).toBe(1);
    expect(getShowWatchlist(db, USER, TODAY).toWatch[0].releasedCount).toBe(2);
  });

  it("makes a second call only when seasons appear beyond the next one", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });

    tmdb.shows.get(1)!.seasons.set(2, ["2025-01-01"]).set(3, ["2026-01-01"]).set(4, ["2026-10-01"]);
    await syncShow(db, 1, tmdb.client);

    expect(tmdb.getSeasons).toHaveBeenCalledWith(1, [3, 4]);
    expect(getShowWatchlist(db, USER, TODAY).toWatch[0].releasedCount).toBe(4);
  });

  it("refreshes the show's status", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });

    tmdb.shows.get(1)!.status = "Ended";
    await syncShow(db, 1, tmdb.client);

    expect(db.prepare("SELECT tmdb_status, rating, backdrop_path, overview FROM shows").get()).toEqual({
      tmdb_status: "Ended",
      rating: 7.5,
      backdrop_path: "/show-wide.jpg",
      overview: "About show 1",
    });
  });
});

describe("showsToSync", () => {
  it("includes running shows and skips finished ones until they're due a recheck", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });
    await watch(2, "Ended", { 1: ["2020-01-01"] });
    await watch(3, "Canceled", { 1: ["2020-01-01"] });
    db.prepare("UPDATE shows SET synced_at = datetime('now', '-31 days') WHERE tmdb_id = 3").run();

    expect(showsToSync(db)).toEqual([1, 3]);
  });

  it("skips shows that are no longer on the watchlist", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });
    db.prepare("DELETE FROM watchlist_shows").run();

    expect(showsToSync(db)).toEqual([]);
  });
});

describe("syncAll", () => {
  it("syncs each show with one call and records when it ran", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });
    await watch(2, "In Production", { 1: ["2020-01-01"] });
    await watch(3, "Ended", { 1: ["2020-01-01"] });
    tmdb.shows.get(1)!.seasons.set(1, ["2020-01-01", "2026-10-20"]);

    const result = await syncAll(db, { client: tmdb.client, now: 5000 });

    expect(result).toEqual({ checked: 2, movies: 0, failed: 0, newEpisodes: 1 });
    expect(tmdb.calls()).toBe(2);
    expect(getLastSyncAt(db)).toBe(5000);
  });

  it("fetches details once for movies that don't have them, refreshing rating and backdrop", async () => {
    const movie = { releaseYear: 2020, posterPath: null, backdropPath: null };
    const added = addMovieToWatchlist(db, USER, { ...movie, tmdbId: 1, title: "New", rating: 8 });
    const fetched = addMovieToWatchlist(db, USER, { ...movie, tmdbId: 2, title: "Seen", rating: null });
    const empty = { overview: null, tagline: null, runtime: null, originalLanguage: null, genres: [], directors: [], writers: [], cast: [] };
    saveMovieDetails(db, fetched, empty, { rating: null, backdropPath: null });

    const result = await syncAll(db, { client: tmdb.client, now: 5000 });

    expect(result).toMatchObject({ movies: 1, failed: 0 });
    expect(tmdb.getMovie).toHaveBeenCalledTimes(1);
    expect(tmdb.getMovie).toHaveBeenCalledWith(1);
    expect(getMovieDetail(db, USER, added)).toMatchObject({ rating: 6.9, backdropPath: "/wide.jpg", details: { runtime: 100 } });

    await syncAll(db, { client: tmdb.client, now: 5000 + SYNC_INTERVAL_MS });
    expect(tmdb.getMovie).toHaveBeenCalledTimes(1);
  });

  it("carries on past a failing show", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });
    await watch(2, "Returning Series", { 1: ["2020-01-01"] });
    tmdb.shows.delete(1);
    vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await syncAll(db, { client: tmdb.client, now: 5000 });

    expect(result).toMatchObject({ checked: 2, failed: 1 });
    expect(getLastSyncAt(db)).toBe(5000);
  });

  it("does not record the run when every show failed, so it retries at the next check", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });
    tmdb.shows.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});

    await syncAll(db, { client: tmdb.client, now: 5000 });

    expect(getLastSyncAt(db)).toBeNull();
    expect(isSyncDue(db, 5000)).toBe(true);
  });

  it("refuses to run while another sync holds the lock, and releases it afterwards", async () => {
    await watch(1, "Returning Series", { 1: ["2020-01-01"] });
    let release!: () => void;
    tmdb.getShow.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve(undefined as never))));

    const first = syncAll(db, { client: tmdb.client, now: 5000 }).catch(() => null);
    expect(await syncAll(db, { client: tmdb.client, now: 5000 })).toBeNull();
    release();
    await first;

    expect(await syncAll(db, { client: tmdb.client, now: 6000 })).not.toBeNull();
  });

  it("takes over a lock left behind by a crashed run after an hour", async () => {
    db.prepare("INSERT INTO app_state (key, value) VALUES ('sync_lock', '0')").run();

    expect(await syncAll(db, { client: tmdb.client, now: 30 * 60 * 1000 })).toBeNull();
    expect(await syncAll(db, { client: tmdb.client, now: 61 * 60 * 1000 })).not.toBeNull();
  });
});

describe("isSyncDue", () => {
  it("is due when never run, and again a day after the last run", async () => {
    expect(isSyncDue(db, 0)).toBe(true);

    await syncAll(db, { client: tmdb.client, now: 1000 });

    expect(isSyncDue(db, 1000 + SYNC_INTERVAL_MS - 1)).toBe(false);
    expect(isSyncDue(db, 1000 + SYNC_INTERVAL_MS)).toBe(true);
  });
});
