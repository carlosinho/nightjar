import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Poster } from "@/components/poster";
import { RemoveButton } from "@/components/remove-button";
import { WatchedCheckbox } from "@/components/watched-checkbox";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { ensureMovieDetails } from "@/lib/movie-details";
import { getMovieDetail, type MovieDetail } from "@/lib/movies";
import { tmdbMovieUrl } from "@/lib/tmdb";
import { markMovieWatched, removeMovie } from "../actions";

export default function MoviePage({ params }: PageProps<"/movies/[movieId]">) {
  return (
    <section className="space-y-6">
      <Link href="/movies" className="text-sm text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100">
        ← Movies
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>}>
        <Movie params={params} />
      </Suspense>
    </section>
  );
}

async function Movie({ params }: Pick<PageProps<"/movies/[movieId]">, "params">) {
  const { movieId } = await params;
  await connection();
  const id = Number(movieId);
  const movie = Number.isSafeInteger(id) ? getMovieDetail(getDb(), DEFAULT_USER_ID, id) : null;
  if (!movie) notFound();

  return (
    <>
      <header className="flex gap-4">
        <div className="w-24 shrink-0">
          <Poster path={movie.posterPath} alt={movie.title} size="large" eager />
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="text-xl font-semibold">
              {movie.title} {movie.releaseYear && <span className="font-normal text-zinc-500 dark:text-zinc-400">({movie.releaseYear})</span>}
            </h1>
            <a
              href={tmdbMovieUrl(movie.tmdbId)}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-zinc-500 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              TMDB ↗
            </a>
          </div>
          <div className="flex items-center gap-2">
            <form action={markMovieWatched.bind(null, movie.id, !movie.watched)}>
              <WatchedCheckbox watched={movie.watched} label={`Mark ${movie.title} ${movie.watched ? "unwatched" : "watched"}`}>
                Watched
              </WatchedCheckbox>
            </form>
            <form action={removeMovie.bind(null, movie.id, true)}>
              <RemoveButton name={movie.title} />
            </form>
          </div>
        </div>
      </header>

      {/* Separate boundary: the header comes from the database, the details may need a TMDB call first. */}
      <Suspense fallback={<p className="text-sm text-zinc-500 dark:text-zinc-400">Loading details…</p>}>
        <Details movie={movie} />
      </Suspense>
    </>
  );
}

async function Details({ movie }: { movie: MovieDetail }) {
  let details;
  try {
    details = await ensureMovieDetails(getDb(), movie);
  } catch (error) {
    return (
      <p className="text-sm text-red-600 dark:text-red-400">Couldn&apos;t load details from TMDB: {(error as Error).message}</p>
    );
  }

  const facts = [details.genres.join(", "), details.runtime && formatRuntime(details.runtime)].filter(Boolean).join(" · ");
  if (!details.overview && !facts && details.cast.length === 0) {
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">TMDB has no details for this movie.</p>;
  }
  return (
    <div className="space-y-6">
      {(facts || details.overview) && (
        <div className="space-y-2">
          {facts && <p className="text-sm text-zinc-500 dark:text-zinc-400">{facts}</p>}
          {details.overview && <p className="max-w-prose text-sm leading-relaxed">{details.overview}</p>}
        </div>
      )}
      {details.cast.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Cast</h2>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {details.cast.map((member, index) => (
              <li key={index}>
                {member.name}
                {member.character && <span className="text-zinc-500 dark:text-zinc-400"> as {member.character}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** 136 → "2h 16m", 45 → "45m". */
function formatRuntime(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}h${rest ? ` ${rest}m` : ""}` : `${rest}m`;
}
