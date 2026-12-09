import { beforeEach, describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { DEFAULT_USER_ID as USER, openDb, type Db } from "./db";
import { EXPORT_COLUMNS, exportCsv } from "./export";
import { addMovieToWatchlist, removeMovieFromWatchlist, setMovieWatched } from "./movies";
import { addShowToWatchlist, saveShow, setEpisodeWatched, type ShowInput } from "./shows";

let db: Db;

beforeEach(() => {
  db = openDb(":memory:");
});

const movie = (tmdbId: number, title: string) => ({
  tmdbId,
  title,
  releaseYear: 1999,
  posterPath: `/m${tmdbId}.jpg`,
  backdropPath: null,
  rating: 7,
});

const show = (tmdbId: number): ShowInput => ({
  tmdbId,
  name: `Show ${tmdbId}`,
  firstAirYear: 2020,
  posterPath: null,
  tmdbStatus: "Ended",
  lastEpisodeTmdbId: null,
  rating: null,
  backdropPath: null,
  overview: null,
  tagline: null,
  genres: [],
  creators: [],
});

const episodes = (tmdbId: number) =>
  [1, 2, 3].map((n) => ({ tmdbId: tmdbId * 100 + n, season: 1, number: n, name: null, airDate: "2020-01-01" }));

const episodeId = (tmdbId: number) => db.prepare("SELECT id FROM episodes WHERE tmdb_id = ?").pluck().get(tmdbId) as number;

describe("exportCsv", () => {
  it("writes only the header when there's nothing to export", () => {
    expect(parseCsv(exportCsv(db, USER))).toEqual([[...EXPORT_COLUMNS]]);
  });

  it("lists watchlisted movies and shows, and watched episodes of watchlisted shows", () => {
    const matrix = addMovieToWatchlist(db, USER, movie(603, "The Matrix"));
    addMovieToWatchlist(db, USER, movie(604, "Reloaded, Again"));
    setMovieWatched(db, USER, matrix, true);
    db.prepare("UPDATE watchlist_movies SET added_at = '2026-01-01 10:00:00' WHERE movie_id = ?").run(matrix);
    db.prepare("UPDATE watch_events SET watched_at = '2026-01-02 20:00:00'").run();

    const s = saveShow(db, show(7), episodes(7));
    addShowToWatchlist(db, USER, s);
    setEpisodeWatched(db, USER, episodeId(702), true);
    db.prepare("UPDATE watchlist_shows SET added_at = '2026-01-03 10:00:00'").run();
    db.prepare("UPDATE watch_events SET watched_at = '2026-01-04 21:00:00' WHERE episode_id IS NOT NULL").run();

    const rows = parseCsv(exportCsv(db, USER)).slice(1);
    expect(rows).toEqual([
      ["movie", "603", "The Matrix", "1999", "/m603.jpg", "2026-01-01 10:00:00", "2026-01-02 20:00:00", "", "", ""],
      ["movie", "604", "Reloaded, Again", "1999", "/m604.jpg", expect.any(String), "", "", "", ""],
      ["show", "7", "Show 7", "2020", "", "2026-01-03 10:00:00", "", "", "", ""],
      ["episode", "7", "", "", "", "", "2026-01-04 21:00:00", "1", "2", "702"],
    ]);
  });

  it("leaves out removed items and other users' data", () => {
    db.prepare("INSERT INTO users (id, name) VALUES (2, 'other')").run();
    const removed = addMovieToWatchlist(db, USER, movie(1, "Removed"));
    setMovieWatched(db, USER, removed, true);
    removeMovieFromWatchlist(db, USER, removed);
    addMovieToWatchlist(db, 2, movie(2, "Theirs"));

    const s = saveShow(db, show(8), episodes(8));
    addShowToWatchlist(db, 2, s);
    setEpisodeWatched(db, USER, episodeId(801), true);

    expect(parseCsv(exportCsv(db, USER))).toHaveLength(1);
  });
});
