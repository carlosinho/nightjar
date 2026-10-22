import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Poster } from "@/components/poster";
import { RemoveButton } from "@/components/remove-button";
import { SubmitButton } from "@/components/submit-button";
import { WatchedCheckbox } from "@/components/watched-checkbox";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { episodeCode, getShowDetail, isShowWatched, type ShowDetail, type ShowEpisode } from "@/lib/shows";
import { tmdbEpisodeUrl, tmdbShowUrl } from "@/lib/tmdb";
import { markEpisode, markSeason, markShow, markUpTo, removeShow } from "../actions";

export default function ShowPage({ params, searchParams }: PageProps<"/tv/[showId]">) {
  return (
    <section className="space-y-6">
      <Link href="/tv" className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100">
        ← TV shows
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>}>
        <Show params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Show({ params, searchParams }: Pick<PageProps<"/tv/[showId]">, "params" | "searchParams">) {
  const [{ showId }, { season: seasonParam }] = await Promise.all([params, searchParams]);
  await connection();
  const id = Number(showId);
  const show = Number.isSafeInteger(id) ? getShowDetail(getDb(), DEFAULT_USER_ID, id, localToday()) : null;
  if (!show) notFound();

  const allWatched = isShowWatched(show);
  // Only one season's episodes are rendered: the one in ?season=, else the one you're
  // in, else (caught up) the latest. Long shows would otherwise render hundreds of rows.
  const requested = Number(seasonParam);
  const openSeason = show.seasons.some((s) => s.season === requested)
    ? requested
    : (show.next?.season ?? show.seasons.at(-1)?.season);
  return (
    <>
      <header className="flex gap-4">
        <div className="w-24 shrink-0">
          <Poster path={show.posterPath} alt={show.name} size="large" eager />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="text-xl font-semibold">
              {show.name} {show.firstAirYear && <span className="font-normal text-zinc-500 dark:text-zinc-400">({show.firstAirYear})</span>}
            </h1>
            <a
              href={tmdbShowUrl(show.tmdbId)}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-zinc-500 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              TMDB ↗
            </a>
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {show.watchedCount} / {show.releasedCount} released episodes watched
            {show.next && ` · next ${episodeCode(show.next)}`}
          </p>
          <div className="flex items-center gap-2">
            {show.releasedCount > 0 && (
              <form action={markShow.bind(null, show.id, !allWatched)}>
                <SubmitButton>{allWatched ? "Mark all unwatched" : "Mark all watched"}</SubmitButton>
              </form>
            )}
            <form action={removeShow.bind(null, show.id)}>
              <RemoveButton name={show.name} />
            </form>
          </div>
        </div>
      </header>

      {show.seasons.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">No episodes released yet.</p>
      ) : (
        <div className="space-y-2">
          {show.seasons.map((season) => (
            <Season
              key={season.season}
              show={show}
              season={season.season}
              episodes={season.episodes}
              open={season.season === openSeason}
            />
          ))}
        </div>
      )}
    </>
  );
}

function Season({
  show,
  season,
  episodes,
  open,
}: {
  show: ShowDetail;
  season: number;
  episodes: ShowEpisode[];
  open: boolean;
}) {
  const watched = episodes.filter((e) => e.watched).length;
  const complete = watched === episodes.length;
  const heading = (
    <>
      <span>Season {season}</span>
      <span className="font-normal text-zinc-500 dark:text-zinc-400">
        {watched} / {episodes.length}
      </span>
    </>
  );
  const headingClass = "flex items-center justify-between px-3 py-2 text-sm font-medium";

  if (!open) {
    return (
      <Link
        href={`/tv/${show.id}?season=${season}`}
        replace
        scroll={false}
        className={`${headingClass} rounded-md border border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900`}
      >
        {heading}
      </Link>
    );
  }
  return (
    <section aria-label={`Season ${season}`} className="rounded-md border border-zinc-200 dark:border-zinc-800">
      <h2 className={headingClass}>{heading}</h2>
      <div className="border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex justify-end px-3 py-2">
          <form action={markSeason.bind(null, show.id, season, !complete)}>
            <SubmitButton variant="quiet">{complete ? "Mark season unwatched" : "Mark season watched"}</SubmitButton>
          </form>
        </div>
        <ol className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {episodes.map((episode) => (
            <Episode key={episode.id} showTmdbId={show.tmdbId} season={season} episode={episode} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function Episode({ showTmdbId, season, episode }: { showTmdbId: number; season: number; episode: ShowEpisode }) {
  const code = episodeCode({ season, number: episode.number });
  return (
    <li className="group flex items-center gap-3 px-3 py-1.5 text-sm">
      <form action={markEpisode.bind(null, episode.id, !episode.watched)}>
        <WatchedCheckbox watched={episode.watched} label={`Mark ${code} ${episode.watched ? "unwatched" : "watched"}`} />
      </form>
      <span className="w-8 shrink-0 tabular-nums text-zinc-500 dark:text-zinc-400">E{episode.number}</span>
      <span
        // Titles of unwatched episodes can spoil; blur them until hovered.
        className={`flex-1 truncate ${episode.watched ? "" : "blur-sm transition hover:blur-none"}`}
        title={episode.watched ? undefined : "Hover to reveal"}
      >
        {episode.name ?? `Episode ${episode.number}`}
      </span>
      <span className="shrink-0 tabular-nums text-xs text-zinc-500 dark:text-zinc-400">{episode.airDate}</span>
      {/* Fixed width keeps dates aligned whether or not the button is shown. */}
      <div className="flex w-20 shrink-0 justify-end">
        {!episode.watched && (
          <form action={markUpTo.bind(null, episode.id)} className="invisible group-hover:visible group-focus-within:visible">
            <SubmitButton variant="quiet" label={`Mark everything up to ${code} watched`}>
              Up to here
            </SubmitButton>
          </form>
        )}
      </div>
      <a
        href={tmdbEpisodeUrl(showTmdbId, season, episode.number)}
        target="_blank"
        rel="noreferrer"
        aria-label={`${code} on TMDB`}
        title="Open on TMDB"
        className="shrink-0 rounded p-1 text-zinc-400 hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-100"
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-3.5 fill-none stroke-current stroke-2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
      </a>
    </li>
  );
}
