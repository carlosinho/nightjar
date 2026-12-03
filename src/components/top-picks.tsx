import Link from "next/link";
import { MediaMeta } from "@/components/media-list";
import { Poster } from "@/components/poster";
import { SectionHeading } from "@/components/section-heading";
import type { WatchlistMovie } from "@/lib/movies";
import { TOP_COUNT } from "@/lib/ratings";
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
 * Horizontal row of ranked posters (pass them through `topRated`). Plain CSS scrolling,
 * so no client code. Renders nothing when there are no picks.
 */
export function TopPicks({ picks }: { picks: TopPick[] }) {
  if (picks.length === 0) return null;
  return (
    <div className="space-y-4">
      <SectionHeading>
        Top {TOP_COUNT} <span className="text-sm font-normal text-muted">by TMDB rating</span>
      </SectionHeading>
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
    </div>
  );
}
