import Link from "next/link";
import type { ReactNode } from "react";
import { markMovieWatched, removeMovie } from "@/app/movies/actions";
import { MediaList, MediaMeta, mediaItemClass } from "@/components/media-list";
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
    <MediaList title={title} count={movies.length} empty={empty}>
      {movies.map((movie, index) => (
        <li key={movie.id} className={mediaItemClass}>
          <Link href={`/movies/${movie.id}`} className="block space-y-2">
            <Poster path={movie.posterPath} alt={movie.title} size="large" eager={index < 6} />
            <div>
              <MediaMeta kind="Movie" year={movie.releaseYear} rating={movie.rating} />
              <p className="truncate text-sm font-medium" title={movie.title}>
                {movie.title}
              </p>
            </div>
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
    </MediaList>
  );
}
