import type { Db } from "./db";
import { yearOf } from "./dates";
import { saveShow, type EpisodeInput, type ShowInput } from "./shows";
import { MAX_APPENDED_SEASONS, tmdb, toRating, type TmdbClient, type TmdbSeason, type TmdbShow } from "./tmdb";

const FIRST_SEASONS = Array.from({ length: MAX_APPENDED_SEASONS }, (_, i) => i + 1);

/**
 * Fetches a show with every regular season and saves it.
 * One TMDB call for shows with up to 20 seasons: seasons 1–20 are requested
 * speculatively alongside the details, since TMDB omits ones that don't exist.
 * Any others (long shows, unusual numbering) follow in batches of 20.
 */
export async function importShow(db: Db, tmdbId: number, client: TmdbClient = tmdb): Promise<number> {
  const show = await client.getShow(tmdbId, FIRST_SEASONS);
  const fetched = new Set(show.appendedSeasons.map((s) => s.season_number));
  const missing = show.seasons
    .map((s) => s.season_number)
    .filter((n) => n > 0 && !fetched.has(n));
  const seasons = [...show.appendedSeasons, ...(missing.length ? await client.getSeasons(tmdbId, missing) : [])];

  return saveShow(db, toShowInput(show), seasons.flatMap(toEpisodes));
}

/** Everything the show's details response gives us, for import and sync alike. */
export function toShowInput(show: TmdbShow): ShowInput {
  return {
    tmdbId: show.id,
    name: show.name,
    firstAirYear: yearOf(show.first_air_date),
    posterPath: show.poster_path,
    tmdbStatus: show.status ?? null,
    lastEpisodeTmdbId: show.last_episode_to_air?.id ?? null,
    rating: toRating(show.vote_average),
    backdropPath: show.backdrop_path ?? null,
    overview: show.overview || null,
    tagline: show.tagline || null,
    genres: (show.genres ?? []).map((g) => g.name),
    creators: (show.created_by ?? []).map((c) => c.name),
  };
}

export function toEpisodes(season: TmdbSeason): EpisodeInput[] {
  return season.episodes.map((e) => ({
    tmdbId: e.id,
    season: e.season_number,
    number: e.episode_number,
    name: e.name || null,
    airDate: e.air_date || null,
  }));
}
