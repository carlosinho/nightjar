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
  if (!results.length) return <p className="text-sm text-muted">{empty}</p>;

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {results.map((result) => (
        <li key={result.tmdbId} className="flex items-center gap-3 p-2.5 hover:bg-surface-muted">
          <div className="w-10 shrink-0">
            <Poster path={result.posterPath} alt="" size="small" />
          </div>
          <span className="flex-1 text-sm font-medium">
            {result.title} {result.year && <span className="font-normal text-muted">({result.year})</span>}
          </span>
          {added.has(result.tmdbId) ? (
            <span className="px-2.5 text-xs font-medium text-muted">Added</span>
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
