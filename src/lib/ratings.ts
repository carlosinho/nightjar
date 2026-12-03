/** How many items the Top row shows. */
export const TOP_COUNT = 5;

/** Highest TMDB rating first, unrated items left out; ties keep their input order. */
export function topRated<T extends { rating: number | null }>(items: T[], count = TOP_COUNT): T[] {
  return items
    .filter((item) => item.rating !== null)
    .sort((a, b) => b.rating! - a.rating!)
    .slice(0, count);
}

/** 8.417 → "8.4". */
export function formatRating(rating: number): string {
  return rating.toFixed(1);
}
