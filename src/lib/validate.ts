// Server Actions can be called with any POST body, so their arguments are checked
// before they reach the database.

export function assertId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid id: ${String(value)}`);
  }
  return value;
}

export function assertBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("Expected a boolean");
  return value;
}

export function assertTitle(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 500) throw new Error("Invalid title");
  return value.trim();
}

export function assertYear(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1800 || value > 3000) {
    throw new Error("Invalid year");
  }
  return value;
}

/** TMDB user ratings run 0–10. */
export function assertRating(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 10) {
    throw new Error("Invalid rating");
  }
  return value;
}

/** The user's own rating: 1–5 stars, or null to clear it. */
export function assertStars(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
    throw new Error("Invalid stars");
  }
  return value;
}

/** SQLite datetime('now') format, UTC: "2026-10-21 18:04:05". */
export function assertTimestamp(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
    throw new Error("Invalid timestamp");
  }
  return value;
}

/** TMDB image paths look like "/abc123.jpg". */
export function assertImagePath(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || !/^\/[\w.-]{1,200}$/.test(value)) throw new Error("Invalid image path");
  return value;
}
