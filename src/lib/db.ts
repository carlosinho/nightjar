import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { migrations } from "./schema";

export type Db = Database.Database;

// Auth is one shared password (lib/auth.ts), not user accounts; everything belongs to the user seeded by the first migration.
export const DEFAULT_USER_ID = 1;

export function openDb(file: string): Db {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

export function migrate(db: Db): void {
  const applied = db.pragma("user_version", { simple: true }) as number;
  for (let version = applied; version < migrations.length; version++) {
    db.transaction(() => {
      db.exec(migrations[version]);
      db.pragma(`user_version = ${version + 1}`);
    })();
  }
}

// Kept on globalThis so dev-mode hot reloads reuse one connection.
const globalForDb = globalThis as unknown as { nightjarDb?: Db };

export function getDb(): Db {
  globalForDb.nightjarDb ??= openDb(
    // turbopackIgnore keeps a local database out of the standalone build's file trace.
    process.env.NIGHTJAR_DB ?? path.join(/* turbopackIgnore: true */ process.cwd(), "data", "nightjar.db"),
  );
  return globalForDb.nightjarDb;
}
