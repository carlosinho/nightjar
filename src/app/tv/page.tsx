import { connection } from "next/server";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { SearchResultList } from "@/components/search-result-list";
import { ShowGrid } from "@/components/show-grid";
import { SubmitButton } from "@/components/submit-button";
import { showPick, TopPicks } from "@/components/top-picks";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { topRated } from "@/lib/ratings";
import { searchTv } from "@/lib/search";
import { getShowWatchlist, watchlistShowTmdbIds } from "@/lib/shows";
import { getLastSyncAt } from "@/lib/sync";
import { addShow, syncNow } from "./actions";

export default function TvPage({ searchParams }: PageProps<"/tv">) {
  return (
    <section className="space-y-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 className="text-3xl font-bold tracking-tight">TV shows</h1>
        <Suspense fallback={null}>
          <SyncStatus />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <TvPanel searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function SyncStatus() {
  await connection();
  const last = getLastSyncAt(getDb());
  return (
    <form action={syncNow} className="flex items-center gap-2 text-xs text-muted">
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
          <Suspense key={query} fallback={<p className="text-sm text-muted">Searching…</p>}>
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
    return <p className="text-sm text-red-600 dark:text-red-400">Search failed: {(error as Error).message}</p>;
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
      <TopPicks picks={topRated(toWatch.filter((show) => show.next !== null).map(showPick))} />
      <ShowGrid title="To watch" shows={toWatch} empty="Nothing to watch. Search above to add a show." />
      <ShowGrid title="Watched" shows={watched} empty="No shows you're caught up on yet." />
    </>
  );
}
