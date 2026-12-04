/** How many items the Top row shows. */
export const TOP_COUNT = 5;

/** Highest TMDB rating first, unrated items left out; ties keep their input order. */
export function topRated<T extends { rating: number | null }>(items: T[], count = TOP_COUNT): T[] {
  return items
    .filter((item) => item.rating !== null)
    .sort((a, b) => b.rating! - a.rating!)
    .slice(0, count);
}

/** One Top row: "All Time" or a decade. */
export type TopList<T> = { id: string; label: string; picks: T[] };

/** 1987 → 1980. */
export function decadeOf(year: number): number {
  return Math.floor(year / 10) * 10;
}

/** 1980 → "80s", 2010 → "2010s". Two digits only before 2000, so 1920s and 2020s can't clash. */
export function decadeLabel(decade: number): string {
  return decade < 2000 ? `${String(decade % 100).padStart(2, "0")}s` : `${decade}s`;
}

/**
 * "All Time", then one list per decade (oldest first) that has a full Top row of rated items.
 * `year` is a movie's release year or a show's first air year; items without one are only in
 * "All Time". Empty when nothing is rated.
 */
export function topLists<T extends { rating: number | null; year: number | null }>(items: T[]): TopList<T>[] {
  const allTime = topRated(items);
  if (allTime.length === 0) return [];

  const byDecade = new Map<number, T[]>();
  for (const item of items) {
    if (item.rating === null || item.year === null) continue;
    const decade = decadeOf(item.year);
    byDecade.set(decade, [...(byDecade.get(decade) ?? []), item]);
  }

  const decades = [...byDecade.entries()]
    .filter(([, decadeItems]) => decadeItems.length >= TOP_COUNT)
    .sort(([a], [b]) => a - b)
    .map(([decade, decadeItems]) => ({
      id: String(decade),
      label: `Top ${TOP_COUNT} of the ${decadeLabel(decade)}`,
      picks: topRated(decadeItems),
    }));

  return [{ id: "all", label: `Top ${TOP_COUNT} All Time`, picks: allTime }, ...decades];
}

/** 8.417 → "8.4". */
export function formatRating(rating: number): string {
  return rating.toFixed(1);
}
