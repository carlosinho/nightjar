import { beforeEach, describe, expect, it, vi } from "vitest";
import { toCsv } from "./csv";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import { EXPORT_COLUMNS, exportCsv } from "./export";
import { importCsv } from "./import";
import { addMovieToWatchlist, getMovieDetail, getMovieWatchlist, saveMovieDetails, setMovieWatched } from "./movies";
import { addShowToWatchlist, getShowWatchlist, setEpisodeWatched, setEpisodesWatched } from "./shows";
import type { TmdbClient, TmdbSeason, TmdbShowWithSeasons } from "./tmdb";
import { importShow } from "./tv-import";

const TODAY = "2026-10-21";

/** A fake TMDB holding shows as season → episode count; episode ids are derived from the position. */
function fakeTmdb(shows: Record<number, Record<number, number>>) {
  const season = (tmdbId: number, n: number): TmdbSeason => ({
    season_number: n,
    episodes: Array.from({ length: shows[tmdbId][n] }, (_, i) => ({
      id: tmdbId * 10_000 + n * 100 + i + 1,
      season_number: n,
      episode_number: i + 1,
      name: `Episode ${i + 1}`,
      air_date: "2020-01-01",
    })),
  });
  const pick = (tmdbId: number, requested: number[]) =>
    requested.filter((n) => n in shows[tmdbId]).map((n) => season(tmdbId, n));
  const getShow = vi.fn(async (tmdbId: number, requested: number[] = []): Promise<TmdbShowWithSeasons> => {
    if (!(tmdbId in shows)) throw new Error(`TMDB 404 for /tv/${tmdbId}`);
    return {
      id: tmdbId,
      name: `Show ${tmdbId}`,
      first_air_date: "2020-01-01",
      poster_path: null,
      status: "Ended",
      vote_average: 8,
      number_of_seasons: Object.keys(shows[tmdbId]).length,
      seasons: Object.keys(shows[tmdbId]).map((n) => ({ season_number: Number(n), episode_count: 0, air_date: null })),
      last_episode_to_air: null,
      appendedSeasons: pick(tmdbId, requested),
    };
  });
  const getSeasons = vi.fn(async (tmdbId: number, requested: number[]) => pick(tmdbId, requested));
  return { client: { getShow, getSeasons } as unknown as TmdbClient, getShow };
}

const movie = (tmdbId: number) => ({
  tmdbId,
  title: `Movie ${tmdbId}`,
  releaseYear: 2001,
  posterPath: `/m${tmdbId}.jpg`,
  backdropPath: null,
  rating: null,
});

const episodeId = (db: Db, tmdbId: number) =>
  db.prepare("SELECT id FROM episodes WHERE tmdb_id = ?").pluck().get(tmdbId) as number;

const HEADER = [...EXPORT_COLUMNS];
const showRow = (tmdbId: number) => ["show", tmdbId, `Show ${tmdbId}`, 2020, null, "2026-01-01 10:00:00", null, null, null, null];
const episodeRow = (show: number, season: number, number: number, tmdbId: number) =>
  ["episode", show, null, null, null, null, "2026-01-02 10:00:00", season, number, tmdbId];

let source: Db;
let target: Db;

beforeEach(() => {
  source = openDb(":memory:");
  target = openDb(":memory:");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** Two shows and three movies with mixed progress, with distinct timestamps so ordering is checked too. */
async function seedSource(tmdb: ReturnType<typeof fakeTmdb>) {
  for (const [i, id] of [10, 11, 12].entries()) {
    const movieId = addMovieToWatchlist(source, USER, movie(id));
    source.prepare("UPDATE watchlist_movies SET added_at = ? WHERE movie_id = ?").run(`2026-01-0${i + 1} 10:00:00`, movieId);
  }
  // Watched out of id order: 12 first, then 10.
  for (const [id, at] of [[12, "2026-02-01 20:00:00"], [10, "2026-02-02 20:00:00"]] as const) {
    const movieId = source.prepare("SELECT id FROM movies WHERE tmdb_id = ?").pluck().get(id) as number;
    setMovieWatched(source, USER, movieId, true);
    source.prepare("UPDATE watch_events SET watched_at = ? WHERE movie_id = ?").run(at, movieId);
  }

  for (const [i, id] of [1, 2].entries()) {
    const showId = await importShow(source, id, tmdb.client);
    addShowToWatchlist(source, USER, showId);
    source.prepare("UPDATE watchlist_shows SET added_at = ? WHERE show_id = ?").run(`2026-03-0${i + 1} 10:00:00`, showId);
  }
  const show1 = source.prepare("SELECT id FROM shows WHERE tmdb_id = 1").pluck().get() as number;
  setEpisodesWatched(source, USER, { kind: "season", showId: show1, season: 1, today: TODAY }, true);
  setEpisodeWatched(source, USER, episodeId(source, 20101), true);
  source.prepare("UPDATE watch_events SET watched_at = '2026-04-01 21:00:00' WHERE episode_id IS NOT NULL").run();
}

describe("importCsv", () => {
  it("round-trips an export into an empty instance", async () => {
    const tmdb = fakeTmdb({ 1: { 1: 3, 2: 2 }, 2: { 1: 4 } });
    await seedSource(tmdb);
    tmdb.getShow.mockClear();

    const summary = await importCsv(target, USER, exportCsv(source, USER), tmdb.client);

    expect(summary).toEqual({ movies: 3, shows: 2, episodes: 4, unmatchedEpisodes: 0, failedShows: 0 });
    expect(tmdb.getShow).toHaveBeenCalledTimes(2);
    expect(exportCsv(target, USER)).toBe(exportCsv(source, USER));
    const titles = (list: { title: string }[]) => list.map((m) => m.title);
    expect(titles(getMovieWatchlist(target, USER).watched)).toEqual(["Movie 10", "Movie 12"]);
    expect(titles(getMovieWatchlist(target, USER).toWatch)).toEqual(["Movie 11"]);
    expect(getShowWatchlist(target, USER, TODAY)).toEqual(getShowWatchlist(source, USER, TODAY));
  });

  it("is a no-op the second time, without TMDB calls", async () => {
    const tmdb = fakeTmdb({ 1: { 1: 3, 2: 2 }, 2: { 1: 4 } });
    await seedSource(tmdb);
    const csv = exportCsv(source, USER);
    await importCsv(target, USER, csv, tmdb.client);
    tmdb.getShow.mockClear();

    const summary = await importCsv(target, USER, csv, tmdb.client);

    expect(summary).toEqual({ movies: 0, shows: 0, episodes: 0, unmatchedEpisodes: 0, failedShows: 0 });
    expect(tmdb.getShow).not.toHaveBeenCalled();
    expect(exportCsv(target, USER)).toBe(csv);
  });

  it("merges: existing entries keep their dates and details, and nothing is removed", async () => {
    const tmdb = fakeTmdb({ 1: { 1: 3 } });
    const kept = addMovieToWatchlist(target, USER, { ...movie(10), title: "Local title" });
    saveMovieDetails(
      target,
      kept,
      { overview: "Kept", tagline: null, runtime: 90, originalLanguage: "en", genres: [], directors: [], writers: [], cast: [] },
      { rating: 8.1, backdropPath: "/wide.jpg" },
    );
    target.prepare("UPDATE watchlist_movies SET added_at = '2025-01-01 00:00:00'").run();
    addMovieToWatchlist(target, USER, movie(99));

    const csv = toCsv([
      HEADER,
      ["movie", 10, "Movie 10", 2001, "/m10.jpg", "2026-01-01 10:00:00", "2026-02-01 10:00:00", null, null, null],
    ]);
    const summary = await importCsv(target, USER, csv, tmdb.client);

    expect(summary.movies).toBe(0);
    const detail = getMovieDetail(target, USER, kept)!;
    expect(detail).toMatchObject({ title: "Local title", rating: 8.1, watched: true });
    expect(detail.details?.overview).toBe("Kept");
    expect(target.prepare("SELECT added_at FROM watchlist_movies WHERE movie_id = ?").pluck().get(kept)).toBe(
      "2025-01-01 00:00:00",
    );
    expect(getMovieWatchlist(target, USER).toWatch.map((m) => m.tmdbId)).toEqual([99]);
  });

  it("doesn't re-fetch shows already on the watchlist, and adds missing watches to them", async () => {
    const tmdb = fakeTmdb({ 1: { 1: 3 } });
    addShowToWatchlist(target, USER, await importShow(target, 1, tmdb.client));
    setEpisodeWatched(target, USER, episodeId(target, 10101), true);
    tmdb.getShow.mockClear();

    const csv = toCsv([HEADER, showRow(1), episodeRow(1, 1, 1, 10101), episodeRow(1, 1, 2, 10102)]);
    const summary = await importCsv(target, USER, csv, tmdb.client);

    expect(tmdb.getShow).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ shows: 0, episodes: 1 });
    expect(getShowWatchlist(target, USER, TODAY).toWatch[0]).toMatchObject({ watchedCount: 2, releasedCount: 3 });
  });

  it("matches by season and number when the episode id changed, and counts episodes it can't place", async () => {
    const tmdb = fakeTmdb({ 1: { 1: 3 } });
    const csv = toCsv([HEADER, showRow(1), episodeRow(1, 1, 2, 999), episodeRow(1, 3, 1, 998)]);

    const summary = await importCsv(target, USER, csv, tmdb.client);

    expect(summary).toMatchObject({ shows: 1, episodes: 1, unmatchedEpisodes: 1 });
    const watched = target.prepare("SELECT e.tmdb_id FROM watch_events x JOIN episodes e ON e.id = x.episode_id").pluck();
    expect(watched.all()).toEqual([10102]);
  });

  it("carries on past a show TMDB can't load", async () => {
    const tmdb = fakeTmdb({ 2: { 1: 2 } });
    const csv = toCsv([HEADER, showRow(1), showRow(2), episodeRow(1, 1, 1, 10101), episodeRow(2, 1, 1, 20101)]);

    const summary = await importCsv(target, USER, csv, tmdb.client);

    expect(summary).toEqual({ movies: 0, shows: 1, episodes: 1, unmatchedEpisodes: 0, failedShows: 1 });
    expect(getShowWatchlist(target, USER, TODAY).toWatch.map((s) => s.tmdbId)).toEqual([2]);
  });

  it("rejects a malformed file before writing anything", async () => {
    const { client, getShow } = fakeTmdb({ 1: { 1: 3 } });
    const good = ["movie", 10, "Movie 10", 2001, null, "2026-01-01 10:00:00", null, null, null, null];
    const cases: [string, string][] = [
      ["type,title\r\nmovie,x\r\n", "isn't a Nightjar export"],
      [toCsv([HEADER, good, ["movie", 11, "M", 2001, null, "yesterday", null, null, null, null]]), "Row 3: Invalid timestamp"],
      [toCsv([HEADER, good, ["film", 11, "M", null, null, null, null, null, null, null]]), 'Row 3: unknown type "film"'],
      [toCsv([HEADER, good, ["movie", 11]]), "Row 3: expected 10 fields"],
      [toCsv([HEADER, good, episodeRow(1, 1, 1, 10101)]), 'Row 3: episode of a show that has no "show" row'],
      [toCsv([HEADER, showRow(1), episodeRow(1, 0, 1, 10101)]), "Row 3: invalid season"],
    ];
    for (const [csv, message] of cases) {
      await expect(importCsv(target, USER, csv, client)).rejects.toThrow(message);
    }
    expect(getShow).not.toHaveBeenCalled();
    expect(target.prepare("SELECT count(*) FROM movies").pluck().get()).toBe(0);
  });
});
