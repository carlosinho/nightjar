import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_USER_ID, migrate, openDb } from "./db";
import { migrations } from "./schema";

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
      "user_ratings",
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

  it("requires a rating to point at exactly one movie or show, with 1–5 stars", () => {
    const db = openDb(":memory:");
    db.prepare("INSERT INTO movies (id, tmdb_id, title) VALUES (1, 100, 'Movie')").run();

    expect(() => db.prepare("INSERT INTO user_ratings (user_id, stars) VALUES (1, 3)").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO user_ratings (user_id, movie_id, stars) VALUES (1, 1, 0)").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO user_ratings (user_id, movie_id, stars) VALUES (1, 1, 6)").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO user_ratings (user_id, movie_id, stars) VALUES (1, 1, 5)").run()).not.toThrow();
  });
});
