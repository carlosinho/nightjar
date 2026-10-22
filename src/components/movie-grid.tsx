import Link from "next/link";
import type { ReactNode } from "react";
import { markMovieWatched, removeMovie } from "@/app/movies/actions";
import { Poster } from "@/components/poster";
import { RemoveButton } from "@/components/remove-button";
import { WatchedCheckbox } from "@/components/watched-checkbox";
import type { WatchlistMovie } from "@/lib/movies";

export function MovieGrid({
  title,
  movies,
  empty,
  removable = true,
}: {
  title: ReactNode;
  movies: WatchlistMovie[];
  empty: string;
  /** Show the remove (trash) button on each movie. */
  removable?: boolean;
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {title} <span className="font-normal">({movies.length})</span>
      </h2>
      {movies.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {movies.map((movie, index) => (
            <li key={movie.id} className="space-y-2">
              <Link href={`/movies/${movie.id}`} className="block space-y-2 hover:opacity-80">
                <Poster path={movie.posterPath} alt={movie.title} size="large" eager={index < 6} />
                <p className="text-sm leading-tight">
                  {movie.title} {movie.releaseYear && <span className="text-zinc-500 dark:text-zinc-400">({movie.releaseYear})</span>}
                </p>
              </Link>
              <div className="flex items-center justify-between gap-2">
                <form action={markMovieWatched.bind(null, movie.id, !movie.watched)}>
                  <WatchedCheckbox
                    watched={movie.watched}
                    label={`Mark ${movie.title} ${movie.watched ? "unwatched" : "watched"}`}
                  >
                    Watched
                  </WatchedCheckbox>
                </form>
                {removable && (
                  <form action={removeMovie.bind(null, movie.id, false)}>
                    <RemoveButton name={movie.title} />
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
