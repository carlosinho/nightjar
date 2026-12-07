import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Single-password auth. The session is a stateless cookie, "<expiry ms>.<HMAC of the expiry>",
// keyed by the password itself: nothing is stored, and changing the password signs everyone out.

export const SESSION_COOKIE = "nightjar_session";
/** 30 days, in seconds (the cookie's maxAge). Not extended on use. */
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

/** NIGHTJAR_PASSWORD, or null when it's unset or empty, which turns auth off. */
export function configuredPassword(): string | null {
  return process.env.NIGHTJAR_PASSWORD || null;
}

/** Compares digests, so the check takes the same time whatever the input's length. */
export function checkPassword(input: unknown, password: string): boolean {
  if (typeof input !== "string") return false;
  return timingSafeEqual(digest(input), digest(password));
}

export function createSessionToken(password: string, now = Date.now()): string {
  const expires = now + SESSION_MAX_AGE * 1000;
  return `${expires}.${sign(password, expires)}`;
}

export function verifySessionToken(token: string | undefined, password: string, now = Date.now()): boolean {
  const match = token?.match(/^(\d{1,15})\.([\w-]{1,100})$/);
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires <= now) return false;
  const expected = Buffer.from(sign(password, expires));
  const actual = Buffer.from(match[2]);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Where to go after signing in: a local path only, so ?next= can't send anyone to another site. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 2000) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  return value;
}

function sign(password: string, expires: number): string {
  return createHmac("sha256", password).update(`nightjar-session:${expires}`).digest("base64url");
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
