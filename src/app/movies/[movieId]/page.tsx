import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Fragment, Suspense } from "react";
import { CastList } from "@/components/cast-list";
import { Chip, chipLinkClass } from "@/components/chip";
import { Breadcrumb, Hero } from "@/components/hero";
import { Rating } from "@/components/media-list";
import { Poster } from "@/components/poster";
import { RemoveButton } from "@/components/remove-button";
import { SectionHeading } from "@/components/section-heading";
import { StarRating } from "@/components/star-rating";
import { SubmitButton } from "@/components/submit-button";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { ensureMovieDetails } from "@/lib/movie-details";
import { formatRuntime, getMovieDetail, type MovieDetail } from "@/lib/movies";
import { tmdbMovieUrl } from "@/lib/tmdb";
import { markMovieWatched, rateMovie, removeMovie } from "../actions";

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
      <Hero posterPath={movie.posterPath} backdropPath={movie.backdropPath}>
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
              {movie.rating !== null && (
                <Chip>
                  <Rating rating={movie.rating} />
                </Chip>
              )}
              <a href={tmdbMovieUrl(movie.tmdbId)} target="_blank" rel="noreferrer" className={chipLinkClass}>
                TMDB ↗
              </a>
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
              {movie.watched && (
                <StarRating stars={movie.userRating} action={rateMovie.bind(null, movie.id)} title={movie.title} />
              )}
            </div>
          </div>
        </header>
      </Hero>

      {/* Separate boundary: the header comes from the database, the details may need a TMDB call first. */}
      <Suspense fallback={<p className="text-sm text-muted">Loading details…</p>}>
        <Details movie={movie} />
      </Suspense>

      {/* Kept low-key at the bottom; it still asks for confirmation. */}
      <form action={removeMovie.bind(null, movie.id, true)} className="border-t border-line pt-6">
        <RemoveButton name={movie.title} labelled />
      </form>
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

  const facts = [
    details.runtime && formatRuntime(details.runtime),
    details.originalLanguage && languageName(details.originalLanguage),
    ...details.genres,
  ].filter((fact): fact is string => !!fact);
  const credits = [
    { label: details.directors.length > 1 ? "Directors" : "Director", names: details.directors },
    { label: details.writers.length > 1 ? "Writers" : "Writer", names: details.writers },
  ].filter((credit) => credit.names.length > 0);
  if (!details.overview && !details.tagline && facts.length === 0 && credits.length === 0 && details.cast.length === 0) {
    return <p className="text-sm text-muted">TMDB has no details for this movie.</p>;
  }
  return (
    <div className="space-y-10">
      {(facts.length > 0 || details.overview || details.tagline || credits.length > 0) && (
        <div className="space-y-4">
          <SectionHeading>About {movie.title}</SectionHeading>
          {details.tagline && <p className="text-sm italic text-muted">{details.tagline}</p>}
          {facts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {facts.map((fact) => (
                <Chip key={fact}>{fact}</Chip>
              ))}
            </div>
          )}
          {details.overview && <p className="max-w-3xl text-sm leading-relaxed">{details.overview}</p>}
          {credits.length > 0 && (
            <dl className="grid max-w-3xl grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {credits.map((credit) => (
                <Fragment key={credit.label}>
                  <dt className="text-muted">{credit.label}</dt>
                  <dd>{credit.names.join(", ")}</dd>
                </Fragment>
              ))}
            </dl>
          )}
        </div>
      )}
      <CastList cast={details.cast} />
    </div>
  );
}

/** "en" → "English"; the code itself if the runtime doesn't know it. */
function languageName(code: string) {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}
