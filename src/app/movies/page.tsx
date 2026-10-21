import { connection } from "next/server";
import { Suspense } from "react";
import { Poster } from "@/components/poster";
import { SearchBox } from "@/components/search-box";
import { SearchResultList } from "@/components/search-result-list";
import { SubmitButton } from "@/components/submit-button";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { getMovieWatchlist, watchlistMovieTmdbIds, type WatchlistMovie } from "@/lib/movies";
import { searchMovies } from "@/lib/search";
import { addMovie, markMovieWatched, removeMovie } from "./actions";

export default function MoviesPage({ searchParams }: PageProps<"/movies">) {
  return (
    <section className="space-y-8">
      <h1 className="text-xl font-semibold">Movies</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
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
    results = await searchMovies(query);
  } catch (error) {
    return <p className="text-sm text-red-600">Search failed: {(error as Error).message}</p>;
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
      <MovieGrid title="To watch" movies={toWatch} empty="Nothing to watch. Search above to add a movie." />
      <MovieGrid title="Watched" movies={watched} empty="Nothing watched yet." />
    </>
  );
}

function MovieGrid({ title, movies, empty }: { title: string; movies: WatchlistMovie[]; empty: string }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
        {title} <span className="font-normal">({movies.length})</span>
      </h2>
      {movies.length === 0 ? (
        <p className="text-sm text-zinc-500">{empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {movies.map((movie, index) => (
            <li key={movie.id} className="space-y-2">
              <Poster path={movie.posterPath} alt={movie.title} size="large" eager={index < 6} />
              <p className="text-sm leading-tight">
                {movie.title} {movie.releaseYear && <span className="text-zinc-500">({movie.releaseYear})</span>}
              </p>
              <div className="flex items-center gap-2">
                <form action={markMovieWatched.bind(null, movie.id, !movie.watched)}>
                  <SubmitButton variant={movie.watched ? "secondary" : "primary"}>
                    {movie.watched ? "Mark unwatched" : "Mark watched"}
                  </SubmitButton>
                </form>
                <form action={removeMovie.bind(null, movie.id)}>
                  <SubmitButton variant="quiet" label={`Remove ${movie.title}`}>
                    Remove
                  </SubmitButton>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
