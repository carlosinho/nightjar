import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Chip } from "@/components/chip";
import { Breadcrumb, Hero, heroLinkClass } from "@/components/hero";
import { Rating } from "@/components/media-list";
import { Poster } from "@/components/poster";
import { RemoveButton } from "@/components/remove-button";
import { SectionHeading } from "@/components/section-heading";
import { SubmitButton } from "@/components/submit-button";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { ensureMovieDetails } from "@/lib/movie-details";
import { formatRuntime, getMovieDetail, type MovieDetail } from "@/lib/movies";
import { tmdbMovieUrl } from "@/lib/tmdb";
import { markMovieWatched, removeMovie } from "../actions";

export default function MoviePage({ params }: PageProps<"/movies/[movieId]">) {
  return (
    <section className="space-y-10">
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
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
      <Hero posterPath={movie.posterPath}>
        <header className="flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:p-10">
          <div className="w-32 shrink-0 sm:w-48">
            <Poster path={movie.posterPath} alt={movie.title} size="large" eager />
          </div>
          <div className="min-w-0 space-y-4">
            <Breadcrumb
              trail={[
                { href: "/", label: "Home" },
                { href: "/movies", label: "Movies" },
              ]}
              current={movie.title}
            />
            <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">
              {movie.title} {movie.releaseYear && <span className="font-normal text-muted">({movie.releaseYear})</span>}
            </h1>
            <div className="flex flex-wrap gap-2">
              <Chip>Movie</Chip>
              {movie.rating !== null && (
                <Chip>
                  <Rating rating={movie.rating} />
                </Chip>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <form action={markMovieWatched.bind(null, movie.id, !movie.watched)}>
                <SubmitButton
                  variant={movie.watched ? "secondary" : "primary"}
                  size="large"
                  pressed={movie.watched}
                  label={`Mark ${movie.title} ${movie.watched ? "unwatched" : "watched"}`}
                >
                  {movie.watched ? "✓ Watched" : "Mark watched"}
                </SubmitButton>
              </form>
              <a href={tmdbMovieUrl(movie.tmdbId)} target="_blank" rel="noreferrer" className={heroLinkClass}>
                TMDB ↗
              </a>
              <form action={removeMovie.bind(null, movie.id, true)}>
                <RemoveButton name={movie.title} large />
              </form>
            </div>
          </div>
        </header>
      </Hero>

      {/* Separate boundary: the header comes from the database, the details may need a TMDB call first. */}
      <Suspense fallback={<p className="text-sm text-muted">Loading details…</p>}>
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

  const facts = [details.runtime && formatRuntime(details.runtime), ...details.genres].filter((fact): fact is string => !!fact);
  if (!details.overview && facts.length === 0 && details.cast.length === 0) {
    return <p className="text-sm text-muted">TMDB has no details for this movie.</p>;
  }
  return (
    <div className="space-y-10">
      {(facts.length > 0 || details.overview) && (
        <div className="space-y-4">
          <SectionHeading>About {movie.title}</SectionHeading>
          {facts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {facts.map((fact) => (
                <Chip key={fact}>{fact}</Chip>
              ))}
            </div>
          )}
          {details.overview && <p className="max-w-3xl text-sm leading-relaxed">{details.overview}</p>}
        </div>
      )}
      {details.cast.length > 0 && (
        <div className="space-y-4">
          <SectionHeading>Cast</SectionHeading>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {details.cast.map((member, index) => (
              <li key={index} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-muted"
                >
                  {initials(member.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{member.name}</p>
                  {member.character && <p className="truncate text-xs text-muted">{member.character}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** "Robert Downey Jr." → "RJ": first and last word. */
function initials(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : undefined].map((word) => word?.[0] ?? "").join("").toUpperCase();
}
