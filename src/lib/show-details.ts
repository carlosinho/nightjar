import type { Db } from "./db";
import { CAST_LIMIT } from "./movie-details";
import type { CastMember } from "./movies";
import { saveShowCast, type ShowDetail } from "./shows";
import { tmdb, type TmdbClient, type TmdbShowCredits } from "./tmdb";

/**
 * The show's stored cast, fetching and saving it first if this is the first time
 * it's needed (1 TMDB call; 0 on every later visit). The rest of the show page's
 * details come with every import and sync. A failed fetch throws and stores nothing.
 */
export async function ensureShowCast(
  db: Db,
  show: Pick<ShowDetail, "id" | "tmdbId" | "cast">,
  client: TmdbClient = tmdb,
): Promise<CastMember[]> {
  if (show.cast) return show.cast;
  const cast = toShowCast(await client.getShowCredits(show.tmdbId));
  saveShowCast(db, show.id, cast);
  return cast;
}

/** The series regulars: most episodes first, each with the character they played most. */
export function toShowCast(credits: TmdbShowCredits): CastMember[] {
  return [...(credits.cast ?? [])]
    .sort((a, b) => b.total_episode_count - a.total_episode_count || a.order - b.order)
    .slice(0, CAST_LIMIT)
    .map((member) => ({
      name: member.name,
      character: [...(member.roles ?? [])].sort((a, b) => b.episode_count - a.episode_count)[0]?.character || null,
      profilePath: member.profile_path ?? null,
    }));
}
