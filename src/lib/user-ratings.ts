import type { Db } from "./db";

// The user's own 1–5 star ratings, separate from TMDB's 0–10 `rating`.
// Shows are supported here but not rated anywhere in the UI yet.

export type RatedKind = "movie" | "show";

export const MAX_STARS = 5;

/** Fixed column per kind; never built from input. */
const COLUMN: Record<RatedKind, "movie_id" | "show_id"> = { movie: "movie_id", show: "show_id" };

/** Saves the rating (1–5), replacing any earlier one; `null` clears it. */
export function setUserRating(db: Db, userId: number, kind: RatedKind, itemId: number, stars: number | null): void {
  const column = COLUMN[kind];
  if (stars === null) {
    db.prepare(`DELETE FROM user_ratings WHERE user_id = ? AND ${column} = ?`).run(userId, itemId);
    return;
  }
  db.prepare(
    `INSERT INTO user_ratings (user_id, ${column}, stars) VALUES (?, ?, ?)
     ON CONFLICT (user_id, ${column}) DO UPDATE SET stars = excluded.stars, rated_at = datetime('now')`,
  ).run(userId, itemId, stars);
}

/** The stored rating, or null if the item hasn't been rated. */
export function getUserRating(db: Db, userId: number, kind: RatedKind, itemId: number): number | null {
  const stars = db
    .prepare(`SELECT stars FROM user_ratings WHERE user_id = ? AND ${COLUMN[kind]} = ?`)
    .pluck()
    .get(userId, itemId) as number | undefined;
  return stars ?? null;
}
