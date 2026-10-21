import type { ReactNode } from "react";
import { markMovieWatched, removeMovie } from "@/app/movies/actions";
import { Poster } from "@/components/poster";
import { SubmitButton } from "@/components/submit-button";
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
  /** Show the Remove button on each movie. */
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
              <Poster path={movie.posterPath} alt={movie.title} size="large" eager={index < 6} />
              <p className="text-sm leading-tight">
                {movie.title} {movie.releaseYear && <span className="text-zinc-500 dark:text-zinc-400">({movie.releaseYear})</span>}
              </p>
              <div className="flex items-center gap-2">
                <form action={markMovieWatched.bind(null, movie.id, !movie.watched)}>
                  <SubmitButton variant={movie.watched ? "secondary" : "primary"}>
                    {movie.watched ? "Mark unwatched" : "Mark watched"}
                  </SubmitButton>
                </form>
                {removable && (
                  <form action={removeMovie.bind(null, movie.id)}>
                    <SubmitButton variant="quiet" label={`Remove ${movie.title}`}>
                      Remove
                    </SubmitButton>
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
