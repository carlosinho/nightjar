import { describe, expect, it } from "vitest";
import { decadeLabel, formatRating, topLists, topRated } from "./ratings";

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

describe("topLists", () => {
  const item = (id: number, year: number | null, rating: number | null) => ({ id, year, rating });

  it("adds a list per decade with five rated items, oldest first, after All Time", () => {
    const items = [
      // 2010s: five rated items.
      item(1, 2010, 6),
      item(2, 2019, 9),
      item(3, 2015, 7),
      item(4, 2011, 8),
      item(5, 2012, 5),
      item(6, 2013, 4),
      // 1980s: five, but one is unrated, so no list.
      item(7, 1981, 9.5),
      item(8, 1982, 7),
      item(9, 1983, 7),
      item(10, 1984, 7),
      item(11, 1985, null),
      // 1990s: exactly five rated.
      item(12, 1990, 6),
      item(13, 1991, 6),
      item(14, 1992, 6),
      item(15, 1993, 6),
      item(16, 1999, 6.5),
      // No year: All Time only.
      item(17, null, 10),
    ];

    const lists = topLists(items);

    expect(lists.map((list) => [list.id, list.label])).toEqual([
      ["all", "Top 5 All Time"],
      ["1990", "Top 5 of the 90s"],
      ["2010", "Top 5 of the 2010s"],
    ]);
    expect(lists[0].picks.map((pick) => pick.id)).toEqual([17, 7, 2, 4, 3]);
    expect(lists[1].picks.map((pick) => pick.id)).toEqual([16, 12, 13, 14, 15]);
    expect(lists[2].picks.map((pick) => pick.id)).toEqual([2, 4, 3, 1, 5]);
  });

  it("is empty when nothing is rated", () => {
    expect(topLists([item(1, 2000, null)])).toEqual([]);
  });
});

describe("decadeLabel", () => {
  it("uses two digits before 2000 and four after", () => {
    expect(decadeLabel(1900)).toBe("00s");
    expect(decadeLabel(1980)).toBe("80s");
    expect(decadeLabel(2000)).toBe("2000s");
    expect(decadeLabel(2020)).toBe("2020s");
  });
});

describe("formatRating", () => {
  it("shows one decimal", () => {
    expect(formatRating(8.417)).toBe("8.4");
    expect(formatRating(7)).toBe("7.0");
  });
});
