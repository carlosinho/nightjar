import { describe, expect, it } from "vitest";
import { formatRating, topRated } from "./ratings";

describe("topRated", () => {
  it("keeps the highest rated, best first, leaving out unrated items and keeping ties in order", () => {
    const items = [
      { id: 1, rating: 7 },
      { id: 2, rating: null },
      { id: 3, rating: 9.1 },
      { id: 4, rating: 7 },
      { id: 5, rating: 8 },
      { id: 6, rating: 6 },
      { id: 7, rating: 5 },
    ];

    expect(topRated(items).map((item) => item.id)).toEqual([3, 5, 1, 4, 6]);
    expect(items[0].id).toBe(1);
  });
});

describe("formatRating", () => {
  it("shows one decimal", () => {
    expect(formatRating(8.417)).toBe("8.4");
    expect(formatRating(7)).toBe("7.0");
  });
});
