// TMDB dates are plain "YYYY-MM-DD" strings, so string comparison is date comparison.

/** Today's date in the local time zone, as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function yearOf(date: string | null | undefined): number | null {
  const year = Number(date?.slice(0, 4));
  return year > 0 ? year : null;
}

/** Missing or empty dates count as unreleased. */
export function isReleased(date: string | null | undefined, today: string): boolean {
  return !!date && date <= today;
}
