import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import {
  addShowToWatchlist,
  episodePosition,
  getShowDetail,
  getShowWatchlist,
  removeShowFromWatchlist,
  saveShow,
  saveShowCast,
  setEpisodeWatched,
  setEpisodesWatched,
  watchlistShowTmdbIds,
  type EpisodeInput,
} from "./shows";

const TODAY = "2026-10-21";
const noInfo = { rating: null, backdropPath: null, overview: null, tagline: null, genres: [], creators: [] };

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
});

let nextEpisodeTmdbId = 1000;
function episodes(season: number, count: number, firstAirDate = "2020-01-01"): EpisodeInput[] {
  return Array.from({ length: count }, (_, i) => ({
    tmdbId: nextEpisodeTmdbId++,
    season,
    number: i + 1,
    name: `S${season}E${i + 1}`,
    airDate: firstAirDate,
  }));
}

function addShow(tmdbId: number, name: string, eps: EpisodeInput[]) {
  const id = saveShow(
    db,
    { tmdbId, name, firstAirYear: 2020, posterPath: null, tmdbStatus: "Returning Series", lastEpisodeTmdbId: null, ...noInfo },
    eps,
  );
  addShowToWatchlist(db, USER, id);
  return id;
}

const episodeId = (showId: number, season: number, number: number) =>
  db
    .prepare("SELECT id FROM episodes WHERE show_id = ? AND season = ? AND number = ?")
    .pluck()
    .get(showId, season, number) as number;

describe("saveShow", () => {
  it("skips specials and refreshes existing episodes in place", () => {
    const eps = [...episodes(0, 2), ...episodes(1, 2)];
    const id = addShow(1, "Show", eps);
    const before = episodeId(id, 1, 2);

    // TMDB renames and renumbers an episode: same TMDB id, so same row.
    saveShow(
      db,
      {
        tmdbId: 1,
        name: "Show (renamed)",
        firstAirYear: 2020,
        posterPath: null,
        tmdbStatus: "Ended",
        lastEpisodeTmdbId: 9,
        rating: 8.1,
        backdropPath: "/wide.jpg",
        overview: "About it.",
        tagline: null,
        genres: ["Comedy"],
        creators: ["Someone"],
      },
      [{ ...eps[3], number: 3, name: "Moved" }],
    );

    expect(db.prepare("SELECT count(*) FROM episodes").pluck().get()).toBe(2);
    expect(episodeId(id, 1, 3)).toBe(before);
    expect(db.prepare("SELECT name, tmdb_status, rating FROM shows").get()).toEqual({
      name: "Show (renamed)",
      tmdb_status: "Ended",
      rating: 8.1,
    });
  });

  it("stores empty air dates as unknown", () => {
    const id = addShow(1, "Show", [{ tmdbId: 1, season: 1, number: 1, name: null, airDate: "" }]);

    expect(db.prepare("SELECT air_date FROM episodes WHERE show_id = ?").pluck().get(id)).toBeNull();
  });
});

describe("getShowWatchlist", () => {
  it("counts only released episodes and finds the next unwatched one", () => {
    const id = addShow(1, "Show", [...episodes(1, 3), ...episodes(2, 2, "2026-10-21"), ...episodes(3, 2, "2026-12-01")]);
    db.prepare("UPDATE episodes SET air_date = NULL WHERE season = 3 AND number = 2").run();
    setEpisodeWatched(db, USER, episodeId(id, 1, 1), true);

    const [show] = getShowWatchlist(db, USER, TODAY).toWatch;

    expect(show).toMatchObject({ releasedCount: 5, watchedCount: 1, next: { season: 1, number: 2 } });
  });

  it("moves a show to Watched when every released episode is watched, and back when a new one airs", () => {
    const id = addShow(1, "Show", [...episodes(1, 2), ...episodes(2, 1, "2026-10-22")]);
    setEpisodesWatched(db, USER, { kind: "show", showId: id, today: TODAY }, true);

    let list = getShowWatchlist(db, USER, TODAY);
    expect(list.watched.map((s) => s.id)).toEqual([id]);
    expect(list.watched[0].next).toBeNull();

    list = getShowWatchlist(db, USER, "2026-10-22");
    expect(list.toWatch.map((s) => s.id)).toEqual([id]);
    expect(list.toWatch[0].next).toMatchObject({ season: 2, number: 1 });
  });

  it("keeps shows with no released episodes in To watch", () => {
    addShow(1, "Show", episodes(1, 2, "2027-01-01"));

    expect(getShowWatchlist(db, USER, TODAY).toWatch[0]).toMatchObject({ releasedCount: 0, next: null });
  });

  it("puts the show with the most recent activity first", () => {
    const quiet = addShow(1, "Quiet", episodes(1, 2, "2019-01-01"));
    const newEpisode = addShow(2, "New episode", [...episodes(1, 1, "2019-01-01"), ...episodes(2, 1, "2026-10-20")]);
    db.prepare("UPDATE watchlist_shows SET added_at = '2020-01-01 00:00:00'").run();
    expect(getShowWatchlist(db, USER, TODAY).toWatch.map((s) => s.id)).toEqual([newEpisode, quiet]);

    setEpisodeWatched(db, USER, episodeId(quiet, 1, 1), true); // watched "now"
    expect(getShowWatchlist(db, USER, TODAY).toWatch.map((s) => s.id)).toEqual([quiet, newEpisode]);
  });

  it("only lists shows on the user's watchlist", () => {
    const id = addShow(1, "Show", episodes(1, 1));
    removeShowFromWatchlist(db, USER, id);

    expect(getShowWatchlist(db, USER, TODAY)).toEqual({ toWatch: [], watched: [] });
    expect(watchlistShowTmdbIds(db, USER).size).toBe(0);
  });
});

describe("marking episodes", () => {
  it("toggles a single episode, idempotently", () => {
    const id = addShow(1, "Show", episodes(1, 2));
    const ep = episodeId(id, 1, 1);

    setEpisodeWatched(db, USER, ep, true);
    setEpisodeWatched(db, USER, ep, true);
    expect(db.prepare("SELECT count(*) FROM watch_events").pluck().get()).toBe(1);

    setEpisodeWatched(db, USER, ep, false);
    expect(db.prepare("SELECT count(*) FROM watch_events").pluck().get()).toBe(0);
  });

  it("marks up to an episode across seasons, without touching later or unreleased ones", () => {
    const id = addShow(1, "Show", [...episodes(1, 3), ...episodes(2, 3), ...episodes(3, 1, "2027-01-01")]);
    const position = episodePosition(db, episodeId(id, 2, 2))!;

    setEpisodesWatched(db, USER, { kind: "upTo", ...position, today: TODAY }, true);

    expect(getShowDetail(db, USER, id, TODAY)).toMatchObject({ watchedCount: 5, next: { season: 2, number: 3 } });
  });

  it("marks and unmarks a whole season", () => {
    const id = addShow(1, "Show", [...episodes(1, 2), ...episodes(2, 2)]);

    setEpisodesWatched(db, USER, { kind: "season", season: 2, showId: id, today: TODAY }, true);
    expect(getShowDetail(db, USER, id, TODAY)).toMatchObject({ watchedCount: 2, next: { season: 1, number: 1 } });

    setEpisodesWatched(db, USER, { kind: "season", season: 2, showId: id, today: TODAY }, false);
    expect(getShowDetail(db, USER, id, TODAY)?.watchedCount).toBe(0);
  });

  it("re-adding a removed show restores its progress", () => {
    const id = addShow(1, "Show", episodes(1, 2));
    setEpisodeWatched(db, USER, episodeId(id, 1, 1), true);

    removeShowFromWatchlist(db, USER, id);
    addShowToWatchlist(db, USER, id);

    expect(getShowDetail(db, USER, id, TODAY)?.watchedCount).toBe(1);
  });
});

describe("getShowDetail", () => {
  it("groups released episodes by season with their watched state", () => {
    const id = addShow(1, "Show", [...episodes(1, 2), ...episodes(2, 1), ...episodes(3, 1, "2027-01-01")]);
    setEpisodeWatched(db, USER, episodeId(id, 1, 2), true);

    const detail = getShowDetail(db, USER, id, TODAY)!;

    expect(detail.seasons.map((s) => [s.season, s.episodes.map((e) => [e.number, e.watched])])).toEqual([
      [1, [[1, false], [2, true]]],
      [2, [[1, false]]],
    ]);
  });

  it("includes the stored info, and no cast until it's been fetched", () => {
    const id = addShow(1, "Show", episodes(1, 1));
    db.prepare("UPDATE shows SET overview = 'About it.', genres = '[\"Drama\"]', creators = '[\"A\", \"B\"]'").run();

    expect(getShowDetail(db, USER, id, TODAY)).toMatchObject({
      status: "Returning Series",
      overview: "About it.",
      genres: ["Drama"],
      creators: ["A", "B"],
      cast: null,
    });

    saveShowCast(db, id, [{ name: "Actor", character: "Lead", profilePath: null }]);
    expect(getShowDetail(db, USER, id, TODAY)?.cast).toEqual([{ name: "Actor", character: "Lead", profilePath: null }]);
  });

  it("returns null for shows not on the watchlist", () => {
    const id = addShow(1, "Show", episodes(1, 1));
    removeShowFromWatchlist(db, USER, id);

    expect(getShowDetail(db, USER, id, TODAY)).toBeNull();
  });
});
