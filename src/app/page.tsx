import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Chip } from "@/components/chip";
import { Hero, heroLinkClass } from "@/components/hero";
import { Rating } from "@/components/media-list";
import { MovieGrid } from "@/components/movie-grid";
import { Poster } from "@/components/poster";
import { ShowGrid } from "@/components/show-grid";
import { moviePick, showPick, TopPicks } from "@/components/top-picks";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb, type Db } from "@/lib/db";
import { formatRuntime, getMovieDetail, getMovieWatchlist, type WatchlistMovie } from "@/lib/movies";
import { topRated } from "@/lib/ratings";
import { episodeCode, getShowDetail, getShowWatchlist, type WatchlistShow } from "@/lib/shows";
import { tmdbMovieUrl, tmdbShowUrl } from "@/lib/tmdb";

export default function Home() {
  return (
    <section className="space-y-10">
      <h1 className="sr-only">To watch</h1>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <ToWatch />
      </Suspense>
    </section>
  );
}

/** Only the To watch halves of both watchlists; Watched stays on the panels. */
async function ToWatch() {
  await connection();
  const db = getDb();
  const today = localToday();
  const shows = getShowWatchlist(db, DEFAULT_USER_ID, today).toWatch;
  const movies = getMovieWatchlist(db, DEFAULT_USER_ID).toWatch;
  // Shows with nothing released yet can't be watched next.
  const picks = topRated([...shows.filter((show) => show.next !== null).map(showPick), ...movies.map(moviePick)]);

  return (
    <>
      <FeaturedHero featured={featuredItem(db, today, shows, movies)} />
      <TopPicks picks={picks} />
      <ShowGrid
        title={<PanelLink href="/tv">TV shows</PanelLink>}
        shows={shows}
        empty="Nothing to watch. Add shows in TV shows."
      />
      <MovieGrid
        title={<PanelLink href="/movies">Movies</PanelLink>}
        movies={movies}
        empty="Nothing to watch. Add movies in Movies."
        removable={false}
      />
    </>
  );
}

/** What the home banner shows. */
type Featured = {
  kind: "Movie" | "Series";
  href: string;
  tmdbUrl: string;
  title: string;
  posterPath: string | null;
  backdropPath: string | null;
  rating: number | null;
  facts: string[];
  overview: string | null;
};

/**
 * A random show or movie from To watch, different on every visit (the page is rendered per
 * request, after `connection()`). Only stored data is used, so home never calls TMDB.
 */
function featuredItem(db: Db, today: string, shows: WatchlistShow[], movies: WatchlistMovie[]): Featured | null {
  const total = shows.length + movies.length;
  if (total === 0) return null;
  const index = Math.floor(Math.random() * total);
  if (index < shows.length) {
    const show = getShowDetail(db, DEFAULT_USER_ID, shows[index].id, today);
    if (!show) return null;
    const seasons = show.seasons.length;
    return {
      kind: "Series",
      href: `/tv/${show.id}`,
      tmdbUrl: tmdbShowUrl(show.tmdbId),
      title: show.name,
      posterPath: show.posterPath,
      backdropPath: show.backdropPath,
      rating: show.rating,
      facts: [
        show.firstAirYear && String(show.firstAirYear),
        seasons > 0 && (seasons === 1 ? "1 season" : `${seasons} seasons`),
        show.releasedCount > 0 && `${show.watchedCount} / ${show.releasedCount} episodes`,
        show.next && `Next ${episodeCode(show.next)}`,
      ].filter((fact): fact is string => !!fact),
      overview: show.overview,
    };
  }

  const movie = getMovieDetail(db, DEFAULT_USER_ID, movies[index - shows.length].id);
  if (!movie) return null;
  const details = movie.details;
  return {
    kind: "Movie",
    href: `/movies/${movie.id}`,
    tmdbUrl: tmdbMovieUrl(movie.tmdbId),
    title: movie.title,
    posterPath: movie.posterPath,
    backdropPath: movie.backdropPath,
    rating: movie.rating,
    facts: [
      movie.releaseYear && String(movie.releaseYear),
      details?.runtime && formatRuntime(details.runtime),
      ...(details?.genres.slice(0, 3) ?? []),
    ].filter((fact): fact is string => !!fact),
    // Stored by the sync, or once the movie page has been opened.
    overview: details?.overview ?? null,
  };
}

/** Title, facts, overview and links on the left, poster on the right. */
function FeaturedHero({ featured }: { featured: Featured | null }) {
  if (!featured) return null;
  return (
    <Hero posterPath={featured.posterPath} backdropPath={featured.backdropPath}>
      <div className="flex items-end justify-between gap-8 p-6 sm:p-10">
        <div className="min-w-0 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">From your list</p>
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">{featured.title}</h2>
          <div className="flex flex-wrap gap-2">
            <Chip>{featured.kind}</Chip>
            {featured.facts.map((fact) => (
              <Chip key={fact}>{fact}</Chip>
            ))}
            {featured.rating !== null && (
              <Chip>
                <Rating rating={featured.rating} />
              </Chip>
            )}
          </div>
          {featured.overview && (
            <p className="line-clamp-3 max-w-2xl text-sm leading-relaxed">{featured.overview}</p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Link
              href={featured.href}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background transition hover:bg-accent/80"
            >
              {featured.kind === "Movie" ? "Open movie" : "Open show"}
            </Link>
            <a href={featured.tmdbUrl} target="_blank" rel="noreferrer" className={heroLinkClass}>
              TMDB ↗
            </a>
          </div>
        </div>
        <div className="hidden w-40 shrink-0 sm:block lg:w-48">
          <Poster path={featured.posterPath} alt="" size="large" eager />
        </div>
      </div>
    </Hero>
  );
}

function PanelLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="hover:underline">
      {children} <span aria-hidden="true">›</span>
    </Link>
  );
}
