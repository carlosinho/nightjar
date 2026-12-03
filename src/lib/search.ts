import { isReleased, localToday, yearOf } from "./dates";
import { tmdb, toRating, type TmdbClient } from "./tmdb";

export type SearchResult = {
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  rating: number | null;
};

const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 200;
const MIN_QUERY_LENGTH = 2;
const MAX_RESULTS = 10;

// Raw TMDB results keyed by kind and normalised query. Only released titles are
// returned, and that filter runs on every read so cached results stay correct
// across midnight.
const cache = new Map<string, { at: number; results: (SearchResult & { date?: string })[] }>();

type Options = { client?: TmdbClient; today?: string; now?: number };

export function normaliseQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ");
}

export async function searchMovies(query: string, options: Options = {}): Promise<SearchResult[]> {
  const client = options.client ?? tmdb;
  return cachedSearch("movie", query, options, async (q) =>
    (await client.searchMovies(q)).map((m) => ({
      tmdbId: m.id,
      title: m.title,
      year: yearOf(m.release_date),
      posterPath: m.poster_path,
      backdropPath: m.backdrop_path ?? null,
      rating: toRating(m.vote_average),
      date: m.release_date,
    })),
  );
}

export async function searchTv(query: string, options: Options = {}): Promise<SearchResult[]> {
  const client = options.client ?? tmdb;
  return cachedSearch("tv", query, options, async (q) =>
    (await client.searchTv(q)).map((s) => ({
      tmdbId: s.id,
      title: s.name,
      year: yearOf(s.first_air_date),
      posterPath: s.poster_path,
      backdropPath: s.backdrop_path ?? null,
      rating: toRating(s.vote_average),
      date: s.first_air_date,
    })),
  );
}

async function cachedSearch(
  kind: "movie" | "tv",
  query: string,
  options: Options,
  fetchResults: (query: string) => Promise<(SearchResult & { date?: string })[]>,
): Promise<SearchResult[]> {
  const q = normaliseQuery(query);
  if (q.length < MIN_QUERY_LENGTH) return [];

  const now = options.now ?? Date.now();
  const key = `${kind}:${q.toLowerCase()}`;
  let entry = cache.get(key);
  if (!entry || now - entry.at > CACHE_TTL_MS) {
    entry = { at: now, results: await fetchResults(q) };
    cache.delete(key);
    cache.set(key, entry);
    // Maps iterate in insertion order, so the first key is the oldest entry.
    if (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  }

  const today = options.today ?? localToday();
  return entry.results
    .filter((r) => isReleased(r.date, today))
    .slice(0, MAX_RESULTS)
    .map(({ tmdbId, title, year, posterPath, backdropPath, rating }) => ({
      tmdbId,
      title,
      year,
      posterPath,
      backdropPath,
      rating,
    }));
}

export function clearSearchCache(): void {
  cache.clear();
}
