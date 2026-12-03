import type { ReactNode } from "react";
import { SectionHeading } from "@/components/section-heading";
import { formatRating } from "@/lib/ratings";

/** Class for each card's <li>; `group/card` drives the poster hover effect. */
export const mediaItemClass = "group/card space-y-2";

/** Heading, then the cards (`children`, one <li> each) in a grid, or `empty` if there are none. */
export function MediaList({
  title,
  count,
  empty,
  children,
}: {
  title: ReactNode;
  count: number;
  empty: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <SectionHeading count={count}>{title}</SectionHeading>
      {count === 0 ? (
        <p className="text-sm text-muted">{empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">{children}</ul>
      )}
    </div>
  );
}

/** "SERIES · 2008" and the TMDB rating, above a card's title. */
export function MediaMeta({ kind, year, rating }: { kind: string; year: number | null; rating: number | null }) {
  return (
    <p className="flex justify-between gap-2 text-[11px] font-medium uppercase tracking-wide text-muted">
      <span>
        {kind}
        {year && ` · ${year}`}
      </span>
      {rating !== null && <Rating rating={rating} />}
    </p>
  );
}

/**
 * "★ 8.4", with the full meaning for screen readers. `relative` keeps the sr-only label
 * positioned here; otherwise it escapes the Top row's scroll container and widens the page.
 */
export function Rating({ rating }: { rating: number }) {
  return (
    <span title="TMDB user rating" className="relative">
      <span aria-hidden="true">★ </span>
      <span className="sr-only">TMDB rating </span>
      {formatRating(rating)}
    </span>
  );
}
