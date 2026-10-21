import Link from "next/link";
import type { ReactNode } from "react";
import { markEpisode } from "@/app/tv/actions";
import { Poster } from "@/components/poster";
import { SubmitButton } from "@/components/submit-button";
import { episodeCode, type WatchlistShow } from "@/lib/shows";

export function ShowGrid({ title, shows, empty }: { title: ReactNode; shows: WatchlistShow[]; empty: string }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {title} <span className="font-normal">({shows.length})</span>
      </h2>
      {shows.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {shows.map((show, index) => (
            <li key={show.id} className="space-y-2">
              <Link href={`/tv/${show.id}`} className="block space-y-2 hover:opacity-80">
                <Poster path={show.posterPath} alt={show.name} size="large" eager={index < 6} />
                <p className="text-sm leading-tight">
                  {show.name} {show.firstAirYear && <span className="text-zinc-500 dark:text-zinc-400">({show.firstAirYear})</span>}
                </p>
              </Link>
              <Progress show={show} />
              {show.next && (
                <form action={markEpisode.bind(null, show.next.episodeId, true)}>
                  <SubmitButton variant="primary" label={`Mark ${episodeCode(show.next)} of ${show.name} watched`}>
                    Watched {episodeCode(show.next)}
                  </SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Progress({ show }: { show: WatchlistShow }) {
  const percent = show.releasedCount ? (show.watchedCount / show.releasedCount) * 100 : 0;
  return (
    <div className="space-y-1">
      <div className="h-1 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
        <div className="h-full bg-zinc-900 dark:bg-zinc-100" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {show.releasedCount === 0
          ? "No episodes released yet"
          : `${show.watchedCount} / ${show.releasedCount} episodes${show.next ? ` · next ${episodeCode(show.next)}` : ""}`}
      </p>
    </div>
  );
}
