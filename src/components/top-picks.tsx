import Link from "next/link";
import { MediaMeta } from "@/components/media-list";
import { Poster } from "@/components/poster";
import { TopPicksSwitcher } from "@/components/top-picks-switcher";
import type { WatchlistMovie } from "@/lib/movies";
import { topLists } from "@/lib/ratings";
import type { WatchlistShow } from "@/lib/shows";

export type TopPick = {
  key: string;
  href: string;
  title: string;
  kind: "Movie" | "Series";
  year: number | null;
  posterPath: string | null;
  rating: number | null;
};

export function showPick(show: WatchlistShow): TopPick {
  return {
    key: `show-${show.id}`,
    href: `/tv/${show.id}`,
    title: show.name,
    kind: "Series",
    year: show.firstAirYear,
    posterPath: show.posterPath,
    rating: show.rating,
  };
}

export function moviePick(movie: WatchlistMovie): TopPick {
  return {
    key: `movie-${movie.id}`,
    href: `/movies/${movie.id}`,
    title: movie.title,
    kind: "Movie",
    year: movie.releaseYear,
    posterPath: movie.posterPath,
    rating: movie.rating,
  };
}

/**
 * Top rows for the given candidates: "All Time" plus one per decade with enough rated items
 * (`topLists`), with a dropdown to switch. One is picked at random on every render, so call it
 * only after `connection()`. Renders nothing when nothing is rated.
 */
export function TopPicks({ picks }: { picks: TopPick[] }) {
  const lists = topLists(picks);
  if (lists.length === 0) return null;
  return (
    <TopPicksSwitcher
      initialId={randomId(lists)}
      options={lists.map((list) => ({ id: list.id, label: list.label, row: <TopPicksRow picks={list.picks} /> }))}
    />
  );
}

/** Like the home banner's pick: a server component renders once per request, after `connection()`. */
function randomId(lists: { id: string }[]): string {
  return lists[Math.floor(Math.random() * lists.length)].id;
}

/** Horizontal row of ranked posters. Plain CSS scrolling, so no client code. */
function TopPicksRow({ picks }: { picks: TopPick[] }) {
  return (
    <ol className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3">
      {picks.map((pick, index) => (
        <li key={pick.key} className="group/card w-44 shrink-0 snap-start sm:w-52">
          <Link href={pick.href} className="block space-y-2">
            <div className="flex items-end">
              <span
                aria-hidden="true"
                className="-mr-4 w-14 shrink-0 select-none text-right text-[6rem] font-black leading-[0.75] tracking-tighter text-muted/30"
              >
                {index + 1}
              </span>
              <div className="relative min-w-0 flex-1">
                <Poster path={pick.posterPath} alt={pick.title} size="large" eager />
              </div>
            </div>
            <div className="pl-10">
              <MediaMeta kind={pick.kind} year={pick.year} rating={pick.rating} />
              <p className="truncate text-sm font-medium" title={pick.title}>
                {pick.title}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}
