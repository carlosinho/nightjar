"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { assertSignedIn } from "@/app/session";
import { localToday } from "@/lib/dates";
import { DEFAULT_USER_ID, getDb } from "@/lib/db";
import {
  addShowToWatchlist,
  episodePosition,
  removeShowFromWatchlist,
  setEpisodeWatched,
  setEpisodesWatched,
} from "@/lib/shows";
import { logResult } from "@/lib/scheduler";
import { syncAll } from "@/lib/sync";
import { importShow } from "@/lib/tv-import";
import { assertBoolean, assertId } from "@/lib/validate";

/** Fetches the show and all its episodes from TMDB (1–2 calls), then adds it. */
export async function addShow(tmdbId: number) {
  await assertSignedIn();
  const db = getDb();
  const showId = await importShow(db, assertId(tmdbId));
  addShowToWatchlist(db, DEFAULT_USER_ID, showId);
  refresh();
}

export async function removeShow(showId: number) {
  await assertSignedIn();
  removeShowFromWatchlist(getDb(), DEFAULT_USER_ID, assertId(showId));
  redirect("/tv");
}

export async function markEpisode(episodeId: number, watched: boolean) {
  await assertSignedIn();
  setEpisodeWatched(getDb(), DEFAULT_USER_ID, assertId(episodeId), assertBoolean(watched));
  refresh();
}

/** Marks every released episode up to and including this one. */
export async function markUpTo(episodeId: number) {
  await assertSignedIn();
  const db = getDb();
  const position = episodePosition(db, assertId(episodeId));
  if (!position) throw new Error("Episode not found");
  setEpisodesWatched(db, DEFAULT_USER_ID, { kind: "upTo", ...position, today: localToday() }, true);
  refresh();
}

export async function markSeason(showId: number, season: number, watched: boolean) {
  await assertSignedIn();
  if (!Number.isInteger(season) || season < 1) throw new Error("Invalid season");
  setEpisodesWatched(
    getDb(),
    DEFAULT_USER_ID,
    { kind: "season", showId: assertId(showId), season, today: localToday() },
    assertBoolean(watched),
  );
  refresh();
}

export async function markShow(showId: number, watched: boolean) {
  await assertSignedIn();
  setEpisodesWatched(
    getDb(),
    DEFAULT_USER_ID,
    { kind: "show", showId: assertId(showId), today: localToday() },
    assertBoolean(watched),
  );
  refresh();
}

/** Checks all shows for new episodes now, rather than waiting for the daily run. */
export async function syncNow() {
  await assertSignedIn();
  logResult(await syncAll(getDb()));
  refresh();
}
