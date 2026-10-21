import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Poster } from "@/components/poster";
import { SearchBox } from "@/components/search-box";
import { SearchResultList } from "@/components/search-result-list";
import { SubmitButton } from "@/components/submit-button";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { searchTv } from "@/lib/search";
import { episodeCode, getShowWatchlist, watchlistShowTmdbIds, type WatchlistShow } from "@/lib/shows";
import { getLastSyncAt } from "@/lib/sync";
import { addShow, markEpisode, syncNow } from "./actions";

export default function TvPage({ searchParams }: PageProps<"/tv">) {
  return (
    <section className="space-y-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold">TV shows</h1>
        <Suspense fallback={null}>
          <SyncStatus />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <TvPanel searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function SyncStatus() {
  await connection();
  const last = getLastSyncAt(getDb());
  return (
    <form action={syncNow} className="flex items-center gap-2 text-xs text-zinc-500">
      <span>
        {last
          ? `New episodes checked ${new Date(last).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
          : "Not checked for new episodes yet"}
      </span>
      <SubmitButton variant="quiet">Check now</SubmitButton>
    </form>
  );
}

async function TvPanel({ searchParams }: Pick<PageProps<"/tv">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q : "";

  return (
    <>
      <div className="space-y-3">
        <SearchBox initialQuery={query} placeholder="Search TV shows to add" />
        {query && (
          <Suspense key={query} fallback={<p className="text-sm text-zinc-500">Searching…</p>}>
            <SearchResults query={query} />
          </Suspense>
        )}
      </div>
      <Watchlist />
    </>
  );
}

async function SearchResults({ query }: { query: string }) {
  await connection();
  let results;
  try {
    results = await searchTv(query);
  } catch (error) {
    return <p className="text-sm text-red-600">Search failed: {(error as Error).message}</p>;
  }
  return (
    <SearchResultList
      results={results}
      added={watchlistShowTmdbIds(getDb(), DEFAULT_USER_ID)}
      addAction={(show) => addShow.bind(null, show.tmdbId)}
      empty="No released shows found."
    />
  );
}

async function Watchlist() {
  await connection();
  const { toWatch, watched } = getShowWatchlist(getDb(), DEFAULT_USER_ID, localToday());

  return (
    <>
      <ShowGrid title="To watch" shows={toWatch} empty="Nothing to watch. Search above to add a show." />
      <ShowGrid title="Watched" shows={watched} empty="No shows you're caught up on yet." />
    </>
  );
}

function ShowGrid({ title, shows, empty }: { title: string; shows: WatchlistShow[]; empty: string }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
        {title} <span className="font-normal">({shows.length})</span>
      </h2>
      {shows.length === 0 ? (
        <p className="text-sm text-zinc-500">{empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {shows.map((show, index) => (
            <li key={show.id} className="space-y-2">
              <Link href={`/tv/${show.id}`} className="block space-y-2 hover:opacity-80">
                <Poster path={show.posterPath} alt={show.name} size="large" eager={index < 6} />
                <p className="text-sm leading-tight">
                  {show.name} {show.firstAirYear && <span className="text-zinc-500">({show.firstAirYear})</span>}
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
      <p className="text-xs text-zinc-500">
        {show.releasedCount === 0
          ? "No episodes released yet"
          : `${show.watchedCount} / ${show.releasedCount} episodes${show.next ? ` · next ${episodeCode(show.next)}` : ""}`}
      </p>
    </div>
  );
}
