import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_USER_ID, migrate, openDb } from "./db";
import { migrations } from "./schema";

/** A database with only the first `version` migrations applied, as an older install would have. */
function migratedTo(version: number) {
  const db = new Database(":memory:");
  for (const migration of migrations.slice(0, version)) db.exec(migration);
  db.pragma(`user_version = ${version}`);
  return db;
}

describe("database", () => {
  it("creates the schema and seeds the default user", () => {
    const db = openDb(":memory:");

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .pluck()
      .all();
    expect(tables).toEqual([
      "app_state",
      "episodes",
      "movies",
      "shows",
      "users",
      "watch_events",
      "watchlist_movies",
      "watchlist_shows",
    ]);
    expect(db.prepare("SELECT id FROM users").pluck().all()).toEqual([DEFAULT_USER_ID]);
    expect(db.pragma("user_version", { simple: true })).toBe(migrations.length);
  });

  it("creates the database file and its folder, and reopens it without re-migrating", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nightjar-"));
    const file = path.join(dir, "nested", "test.db");

    const first = openDb(file);
    first.prepare("INSERT INTO app_state (key, value) VALUES ('probe', 'kept')").run();
    first.close();
    const second = openDb(file);

    expect(second.prepare("SELECT value FROM app_state WHERE key = 'probe'").pluck().get()).toBe("kept");
    expect(second.prepare("SELECT count(*) FROM users").pluck().get()).toBe(1);
    expect(second.pragma("journal_mode", { simple: true })).toBe("wal");
    second.close();
    fs.rmSync(dir, { recursive: true });
  });

  it("is a no-op when migrated again", () => {
    const db = openDb(":memory:");

    expect(() => migrate(db)).not.toThrow();
    expect(db.prepare("SELECT count(*) FROM users").pluck().get()).toBe(1);
  });

  it("makes existing shows and movies refetch once, at the next startup, to fill in new columns", () => {
    for (const version of [2, 3]) {
      const db = migratedTo(version);
      db.prepare("INSERT INTO shows (tmdb_id, name, synced_at) VALUES (1, 'Show', datetime('now'))").run();
      db.prepare("INSERT INTO movies (tmdb_id, title, details_fetched_at) VALUES (2, 'Movie', datetime('now'))").run();
      db.prepare("INSERT INTO app_state (key, value) VALUES ('last_sync_at', '5000')").run();

      migrate(db);

      expect(db.prepare("SELECT synced_at, rating, backdrop_path, cast_fetched_at FROM shows").get()).toEqual({
        synced_at: null,
        rating: null,
        backdrop_path: null,
        cast_fetched_at: null,
      });
      expect(db.prepare("SELECT details_fetched_at, backdrop_path FROM movies").get()).toEqual({
        details_fetched_at: null,
        backdrop_path: null,
      });
      expect(db.prepare("SELECT count(*) FROM app_state WHERE key = 'last_sync_at'").pluck().get()).toBe(0);
    }
  });

  it("enforces foreign keys", () => {
    const db = openDb(":memory:");

    expect(() => db.prepare("INSERT INTO watchlist_movies (user_id, movie_id) VALUES (1, 999)").run()).toThrow(
      /FOREIGN KEY/,
    );
  });

  it("requires a watch event to point at exactly one episode or movie", () => {
    const db = openDb(":memory:");
    db.prepare("INSERT INTO movies (id, tmdb_id, title) VALUES (1, 100, 'Movie')").run();

    expect(() => db.prepare("INSERT INTO watch_events (user_id) VALUES (1)").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO watch_events (user_id, movie_id) VALUES (1, 1)").run()).not.toThrow();
  });
});
