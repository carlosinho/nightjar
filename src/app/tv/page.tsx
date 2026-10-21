import { connection } from "next/server";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { SearchResultList } from "@/components/search-result-list";
import { ShowGrid } from "@/components/show-grid";
import { SubmitButton } from "@/components/submit-button";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { searchTv } from "@/lib/search";
import { getShowWatchlist, watchlistShowTmdbIds } from "@/lib/shows";
import { getLastSyncAt } from "@/lib/sync";
import { addShow, syncNow } from "./actions";

export default function TvPage({ searchParams }: PageProps<"/tv">) {
  return (
    <section className="space-y-8">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold">TV shows</h1>
        <Suspense fallback={null}>
          <SyncStatus />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>}>
        <TvPanel searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function SyncStatus() {
  await connection();
  const last = getLastSyncAt(getDb());
  return (
    <form action={syncNow} className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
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
          <Suspense key={query} fallback={<p className="text-sm text-zinc-500 dark:text-zinc-400">Searching…</p>}>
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
      <ShowGrid title="To watch" shows={toWatch} empty="Nothing to watch. Search above to add a show." />
      <ShowGrid title="Watched" shows={watched} empty="No shows you're caught up on yet." />
    </>
  );
}
