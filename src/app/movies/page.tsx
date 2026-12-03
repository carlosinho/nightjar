import { connection } from "next/server";
import { Suspense } from "react";
import { MovieGrid } from "@/components/movie-grid";
import { SearchBox } from "@/components/search-box";
import { SearchResultList } from "@/components/search-result-list";
import { moviePick, TopPicks } from "@/components/top-picks";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { getMovieWatchlist, watchlistMovieTmdbIds } from "@/lib/movies";
import { topRated } from "@/lib/ratings";
import { searchMovies } from "@/lib/search";
import { addMovie } from "./actions";

export default function MoviesPage({ searchParams }: PageProps<"/movies">) {
  return (
    <section className="space-y-10">
      <h1 className="text-3xl font-bold tracking-tight">Movies</h1>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <MoviesPanel searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function MoviesPanel({ searchParams }: Pick<PageProps<"/movies">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q : "";

  return (
    <>
      <div className="space-y-3">
        <SearchBox initialQuery={query} placeholder="Search movies to add" />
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
    results = await searchMovies(query);
  } catch (error) {
    return <p className="text-sm text-red-600 dark:text-red-400">Search failed: {(error as Error).message}</p>;
  }
  return (
    <SearchResultList
      results={results}
      added={watchlistMovieTmdbIds(getDb(), DEFAULT_USER_ID)}
      addAction={(movie) =>
        addMovie.bind(null, {
          tmdbId: movie.tmdbId,
          title: movie.title,
          releaseYear: movie.year,
          posterPath: movie.posterPath,
          backdropPath: movie.backdropPath,
          rating: movie.rating,
        })
      }
      empty="No released movies found."
    />
  );
}

async function Watchlist() {
  await connection();
  const { toWatch, watched } = getMovieWatchlist(getDb(), DEFAULT_USER_ID);

  return (
    <>
      <TopPicks picks={topRated(toWatch.map(moviePick))} />
      <MovieGrid title="To watch" movies={toWatch} empty="Nothing to watch. Search above to add a movie." />
      <MovieGrid title="Watched" movies={watched} empty="Nothing watched yet." />
    </>
  );
}
