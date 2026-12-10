import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CastList } from "@/components/cast-list";
import { Chip, chipLinkClass } from "@/components/chip";
import { Breadcrumb, Hero } from "@/components/hero";
import { Rating } from "@/components/media-list";
import { Poster } from "@/components/poster";
import { RemoveButton } from "@/components/remove-button";
import { SectionHeading } from "@/components/section-heading";
import { SubmitButton } from "@/components/submit-button";
import { WatchedCheckbox } from "@/components/watched-checkbox";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { ensureShowCast } from "@/lib/show-details";
import { episodeCode, getShowDetail, isShowWatched, type ShowDetail, type ShowEpisode } from "@/lib/shows";
import { tmdbEpisodeUrl, tmdbShowUrl } from "@/lib/tmdb";
import { markEpisode, markSeason, markShow, markUpTo, removeShow } from "../actions";

export default function ShowPage({ params, searchParams }: PageProps<"/tv/[showId]">) {
  return (
    <section className="space-y-10">
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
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
  const open = show.seasons.find((s) => s.season === openSeason);
  const seasonCount = show.seasons.length;
  return (
    <>
      <Hero posterPath={show.posterPath} backdropPath={show.backdropPath}>
        <header className="flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:p-10">
          <div className="w-32 shrink-0 sm:w-48">
            <Poster path={show.posterPath} alt={show.name} size="large" eager />
          </div>
          <div className="min-w-0 flex-1 space-y-4">
            <Breadcrumb
              trail={[
                { href: "/", label: "Home" },
                { href: "/tv", label: "TV shows" },
              ]}
              current={show.name}
            />
            <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">
              {show.name} {show.firstAirYear && <span className="font-normal text-muted">({show.firstAirYear})</span>}
            </h1>
            <div className="flex flex-wrap gap-2">
              {show.rating !== null && (
                <Chip>
                  <Rating rating={show.rating} />
                </Chip>
              )}
              <a href={tmdbShowUrl(show.tmdbId)} target="_blank" rel="noreferrer" className={chipLinkClass}>
                TMDB ↗
              </a>
              {seasonCount > 0 && <Chip>{seasonCount === 1 ? "1 season" : `${seasonCount} seasons`}</Chip>}
              {show.status && <Chip>{show.status}</Chip>}
              {allWatched && <Chip>Caught up</Chip>}
            </div>
            <div className="max-w-md space-y-1.5">
              <Bar value={show.watchedCount} total={show.releasedCount} />
              <p className="text-xs text-muted">
                {show.watchedCount} / {show.releasedCount} released episodes watched
                {show.next && ` · next ${episodeCode(show.next)}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              {show.releasedCount > 0 && (
                <form action={markShow.bind(null, show.id, !allWatched)}>
                  <SubmitButton variant={allWatched ? "secondary" : "primary"} size="large">
                    {allWatched ? "Mark all unwatched" : "Mark all watched"}
                  </SubmitButton>
                </form>
              )}
            </div>
          </div>
        </header>
      </Hero>

      <About show={show} />

      {seasonCount === 0 ? (
        <p className="text-sm text-muted">No episodes released yet.</p>
      ) : (
        <>
          <div className="space-y-4">
            <SectionHeading>Seasons</SectionHeading>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {show.seasons.map((season) => (
                <SeasonCard
                  key={season.season}
                  showId={show.id}
                  season={season.season}
                  episodes={season.episodes}
                  open={season.season === openSeason}
                />
              ))}
            </ul>
          </div>
          {open && <Season show={show} season={open.season} episodes={open.episodes} />}
        </>
      )}

      {/* Separate boundary: the cast may need a TMDB call first, on the first visit. */}
      <Suspense fallback={<p className="text-sm text-muted">Loading cast…</p>}>
        <Cast show={show} />
      </Suspense>

      {/* Kept low-key at the bottom; it still asks for confirmation. */}
      <form action={removeShow.bind(null, show.id)} className="border-t border-line pt-6">
        <RemoveButton name={show.name} labelled />
      </form>
    </>
  );
}

/** Overview, genres and creators: stored by every import and sync. */
function About({ show }: { show: ShowDetail }) {
  if (!show.overview && !show.tagline && show.genres.length === 0 && show.creators.length === 0) return null;
  return (
    <div className="space-y-4">
      <SectionHeading>About {show.name}</SectionHeading>
      {show.tagline && <p className="text-sm italic text-muted">{show.tagline}</p>}
      {show.genres.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {show.genres.map((genre) => (
            <Chip key={genre}>{genre}</Chip>
          ))}
        </div>
      )}
      {show.overview && <p className="max-w-3xl text-sm leading-relaxed">{show.overview}</p>}
      {show.creators.length > 0 && (
        <dl className="grid max-w-3xl grid-cols-[auto_1fr] gap-x-4 text-sm">
          <dt className="text-muted">Created by</dt>
          <dd>{show.creators.join(", ")}</dd>
        </dl>
      )}
    </div>
  );
}

async function Cast({ show }: { show: ShowDetail }) {
  let cast;
  try {
    cast = await ensureShowCast(getDb(), show);
  } catch (error) {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">Couldn&apos;t load the cast from TMDB: {(error as Error).message}</p>
    );
  }
  return <CastList cast={cast} />;
}

function Bar({ value, total }: { value: number; total: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
      <div
        className="h-full rounded-full bg-accent"
        style={{ width: `${total ? (value / total) * 100 : 0}%` }}
      />
    </div>
  );
}

/** Link that opens the season below (`?season=N`); the open one is highlighted. */
function SeasonCard({
  showId,
  season,
  episodes,
  open,
}: {
  showId: number;
  season: number;
  episodes: ShowEpisode[];
  open: boolean;
}) {
  const watched = episodes.filter((e) => e.watched).length;
  const year = episodes[0]?.airDate.slice(0, 4);
  return (
    <li>
      <Link
        href={`/tv/${showId}?season=${season}`}
        replace
        scroll={false}
        aria-current={open ? "true" : undefined}
        className={`block space-y-2 rounded-xl border bg-surface p-3 transition ${
          open ? "border-accent ring-1 ring-accent" : "border-line hover:bg-surface-muted"
        }`}
      >
        <p className="text-sm font-semibold">Season {season}</p>
        <p className="text-xs text-muted">
          {watched} / {episodes.length} watched{year && ` · ${year}`}
        </p>
        <Bar value={watched} total={episodes.length} />
      </Link>
    </li>
  );
}

function Season({ show, season, episodes }: { show: ShowDetail; season: number; episodes: ShowEpisode[] }) {
  const complete = episodes.every((e) => e.watched);
  return (
    <section aria-label={`Season ${season}`} className="space-y-4">
      <SectionHeading
        action={
          <form action={markSeason.bind(null, show.id, season, !complete)}>
            <SubmitButton variant="quiet">{complete ? "Mark season unwatched" : "Mark season watched"}</SubmitButton>
          </form>
        }
      >
        Season {season}
      </SectionHeading>
      <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {episodes.map((episode) => (
          <Episode key={episode.id} showTmdbId={show.tmdbId} season={season} episode={episode} />
        ))}
      </ol>
    </section>
  );
}

function Episode({ showTmdbId, season, episode }: { showTmdbId: number; season: number; episode: ShowEpisode }) {
  const code = episodeCode({ season, number: episode.number });
  return (
    <li className="group flex items-center gap-3 px-4 py-2 text-sm hover:bg-surface-muted">
      <form action={markEpisode.bind(null, episode.id, !episode.watched)}>
        <WatchedCheckbox watched={episode.watched} label={`Mark ${code} ${episode.watched ? "unwatched" : "watched"}`} />
      </form>
      <span className="w-8 shrink-0 tabular-nums text-muted">E{episode.number}</span>
      <span
        // Titles of unwatched episodes can spoil; blur them until hovered.
        className={`flex-1 truncate ${episode.watched ? "" : "blur-sm transition hover:blur-none"}`}
        title={episode.watched ? undefined : "Hover to reveal"}
      >
        {episode.name ?? `Episode ${episode.number}`}
      </span>
      <span className="shrink-0 tabular-nums text-xs text-muted">{episode.airDate}</span>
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
        className="shrink-0 rounded p-1 text-muted hover:text-foreground"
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
