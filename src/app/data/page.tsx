import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import { SubmitButton } from "@/components/submit-button";
import { importData } from "./actions";

export default function DataPage({ searchParams }: PageProps<"/data">) {
  return (
    <section className="max-w-2xl space-y-10">
      <h1 className="text-3xl font-bold tracking-tight">Data</h1>

      <div className="space-y-3">
        <SectionHeading>Export</SectionHeading>
        <p className="text-sm text-muted">
          One CSV file with your watchlisted shows and movies, when you added them, and everything you&apos;ve
          watched, down to each episode.
        </p>
        {/* A plain link, not <Link>, so it's never prefetched. */}
        <a
          href="/data/export"
          download
          className="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background transition hover:bg-accent/80"
        >
          Export CSV
        </a>
      </div>

      <div className="space-y-3">
        <SectionHeading>Import</SectionHeading>
        <p className="text-sm text-muted">
          Adds a Nightjar export to what&apos;s already here; nothing is removed or overwritten, so importing the
          same file twice changes nothing. Each show not already on your list is loaded from TMDB, which can take a
          while for long lists. Movie details arrive with the next sync.
        </p>
        <Suspense fallback={null}>
          <ImportResult searchParams={searchParams} />
        </Suspense>
        <form action={importData} className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            name="file"
            accept=".csv,text/csv"
            required
            className="text-sm file:mr-3 file:rounded-md file:border file:border-line file:bg-surface file:px-2.5 file:py-1 file:text-xs file:font-medium"
          />
          <SubmitButton variant="primary" size="large">
            Import
          </SubmitButton>
        </form>
      </div>
    </section>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function ImportResult({ searchParams }: Pick<PageProps<"/data">, "searchParams">) {
  const params = await searchParams;
  const count = (key: string) => Number(params[key]) || 0;

  if (typeof params.error === "string") {
    return <p className="text-sm text-red-600 dark:text-red-400">Import failed: {params.error}</p>;
  }
  if (params.movies === undefined) return null;

  const movies = count("movies");
  const shows = count("shows");
  const episodes = count("episodes");
  const failed = count("failedShows");
  const unmatched = count("unmatchedEpisodes");
  return (
    <div role="status" className="space-y-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
      <p>
        {movies || shows || episodes
          ? `Imported ${plural(movies, "movie")}, ${plural(shows, "show")} and ${plural(episodes, "watched episode")}.`
          : "Nothing new to import."}
      </p>
      {failed > 0 && (
        <p className="text-red-600 dark:text-red-400">
          {plural(failed, "show")} couldn&apos;t be loaded from TMDB. Import the same file again to retry.
        </p>
      )}
      {unmatched > 0 && (
        <p className="text-muted">Skipped {plural(unmatched, "watched episode")} that TMDB no longer lists.</p>
      )}
    </div>
  );
}
