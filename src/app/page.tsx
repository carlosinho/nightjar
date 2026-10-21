import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MovieGrid } from "@/components/movie-grid";
import { ShowGrid } from "@/components/show-grid";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import { getMovieWatchlist } from "@/lib/movies";
import { getShowWatchlist } from "@/lib/shows";

export default function Home() {
  return (
    <section className="space-y-8">
      <h1 className="text-xl font-semibold">To watch</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500 dark:text-zinc-400">Loading…</p>}>
        <ToWatch />
      </Suspense>
    </section>
  );
}

/** Only the To watch halves of both watchlists; Watched stays on the panels. */
async function ToWatch() {
  await connection();
  const db = getDb();
  const shows = getShowWatchlist(db, DEFAULT_USER_ID, localToday()).toWatch;
  const movies = getMovieWatchlist(db, DEFAULT_USER_ID).toWatch;

  return (
    <>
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

function PanelLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="hover:text-zinc-900 hover:underline dark:hover:text-zinc-100">
      {children}
    </Link>
  );
}
