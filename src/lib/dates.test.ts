import { describe, expect, it } from "vitest";
import { isReleased, localToday, yearOf } from "./dates";

describe("dates", () => {
  it("formats today in local time", () => {
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });

  it("extracts the year", () => {
    expect(yearOf("1994-12-23")).toBe(1994);
    expect(yearOf("")).toBeNull();
    expect(yearOf(null)).toBeNull();
    expect(yearOf(undefined)).toBeNull();
  });

  it("treats today and earlier as released, and missing dates as unreleased", () => {
    expect(isReleased("2026-10-21", "2026-10-21")).toBe(true);
    expect(isReleased("2026-10-20", "2026-10-21")).toBe(true);
    expect(isReleased("2026-10-22", "2026-10-21")).toBe(false);
    expect(isReleased("", "2026-10-21")).toBe(false);
    expect(isReleased(null, "2026-10-21")).toBe(false);
  });
});
