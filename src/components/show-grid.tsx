import Link from "next/link";
import type { ReactNode } from "react";
import { MediaList, MediaMeta, mediaItemClass } from "@/components/media-list";
import { Poster } from "@/components/poster";
import { episodeCode, type WatchlistShow } from "@/lib/shows";

export function ShowGrid({ title, shows, empty }: { title: ReactNode; shows: WatchlistShow[]; empty: string }) {
  return (
    <MediaList title={title} count={shows.length} empty={empty}>
      {shows.map((show, index) => (
        <li key={show.id} className={mediaItemClass}>
          <Link href={`/tv/${show.id}`} className="block space-y-2">
            <Poster path={show.posterPath} alt={show.name} size="large" eager={index < 6}>
              {show.next && (
                <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  Next {episodeCode(show.next)}
                </span>
              )}
              <ProgressBar show={show} />
            </Poster>
            <div>
              <MediaMeta kind="Series" year={show.firstAirYear} rating={show.rating} />
              <p className="truncate text-sm font-medium" title={show.name}>
                {show.name}
              </p>
            </div>
          </Link>
          <p className="text-xs text-muted">
            {show.releasedCount === 0
              ? "No episodes released yet"
              : `${show.watchedCount} / ${show.releasedCount} episodes`}
          </p>
        </li>
      ))}
    </MediaList>
  );
}

/** Thin bar along the poster's bottom edge. */
function ProgressBar({ show }: { show: WatchlistShow }) {
  const percent = show.releasedCount ? (show.watchedCount / show.releasedCount) * 100 : 0;
  return (
    <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
      <div className="h-full bg-white" style={{ width: `${percent}%` }} />
    </div>
  );
}
