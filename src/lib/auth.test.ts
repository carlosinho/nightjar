import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkPassword,
  configuredPassword,
  createSessionToken,
  SESSION_MAX_AGE,
  safeNextPath,
  verifySessionToken,
} from "./auth";

const NOW = Date.UTC(2026, 11, 7);

describe("auth", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("turns auth off when NIGHTJAR_PASSWORD is unset or empty", () => {
    vi.stubEnv("NIGHTJAR_PASSWORD", "");
    expect(configuredPassword()).toBeNull();
    vi.stubEnv("NIGHTJAR_PASSWORD", "hunter2");
    expect(configuredPassword()).toBe("hunter2");
  });

  it("checks the password exactly", () => {
    expect(checkPassword("hunter2", "hunter2")).toBe(true);
    expect(checkPassword("hunter3", "hunter2")).toBe(false);
    expect(checkPassword("hunter2 ", "hunter2")).toBe(false);
    expect(checkPassword("", "hunter2")).toBe(false);
    expect(checkPassword(null, "hunter2")).toBe(false);
  });

  it("accepts its own session token until it expires", () => {
    const token = createSessionToken("hunter2", NOW);
    expect(verifySessionToken(token, "hunter2", NOW)).toBe(true);
    expect(verifySessionToken(token, "hunter2", NOW + SESSION_MAX_AGE * 1000 - 1)).toBe(true);
    expect(verifySessionToken(token, "hunter2", NOW + SESSION_MAX_AGE * 1000)).toBe(false);
  });

  it("rejects tokens after a password change, and tampered or malformed tokens", () => {
    const token = createSessionToken("hunter2", NOW);
    const [expires, signature] = token.split(".");
    expect(verifySessionToken(token, "changed", NOW)).toBe(false);
    expect(verifySessionToken(`${Number(expires) + 1000}.${signature}`, "hunter2", NOW)).toBe(false);
    expect(verifySessionToken(`${expires}.${signature.slice(1)}`, "hunter2", NOW)).toBe(false);
    expect(verifySessionToken(`${expires}.${signature}.x`, "hunter2", NOW)).toBe(false);
    expect(verifySessionToken(undefined, "hunter2", NOW)).toBe(false);
    expect(verifySessionToken("", "hunter2", NOW)).toBe(false);
  });

  it("only redirects to local paths after signing in", () => {
    expect(safeNextPath("/tv/12?season=2")).toBe("/tv/12?season=2");
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(["/tv"])).toBe("/");
  });
});
