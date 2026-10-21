import { Poster } from "@/components/poster";
import { SubmitButton } from "@/components/submit-button";
import type { SearchResult } from "@/lib/search";

/** Search results with an Add button, or "Added" for titles already on the watchlist. */
export function SearchResultList({
  results,
  added,
  addAction,
  empty,
}: {
  results: SearchResult[];
  added: Set<number>;
  addAction: (result: SearchResult) => () => Promise<void>;
  empty: string;
}) {
  if (!results.length) return <p className="text-sm text-zinc-500 dark:text-zinc-400">{empty}</p>;

  return (
    <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {results.map((result) => (
        <li key={result.tmdbId} className="flex items-center gap-3 p-2">
          <div className="w-10 shrink-0">
            <Poster path={result.posterPath} alt="" size="small" />
          </div>
          <span className="flex-1 text-sm">
            {result.title} {result.year && <span className="text-zinc-500 dark:text-zinc-400">({result.year})</span>}
          </span>
          {added.has(result.tmdbId) ? (
            <span className="px-2.5 text-xs text-zinc-500 dark:text-zinc-400">Added</span>
          ) : (
            <form action={addAction(result)}>
              <SubmitButton variant="primary">Add</SubmitButton>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
