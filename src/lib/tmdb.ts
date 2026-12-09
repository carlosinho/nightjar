// Thin client for the parts of the TMDB v3 API that Nightjar uses.
// Only fields we read are typed; TMDB returns more.

const API_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p";
const SITE_BASE = "https://www.themoviedb.org";

/** TMDB rejects a request (HTTP 400) that appends more than 20 items. */
export const MAX_APPENDED_SEASONS = 20;

export type TmdbMovieResult = {
  id: number;
  title: string;
  release_date?: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
};

export type TmdbTvResult = {
  id: number;
  name: string;
  first_air_date?: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
};

export type TmdbEpisode = {
  id: number;
  season_number: number;
  episode_number: number;
  name: string;
  air_date: string | null;
};

export type TmdbSeason = {
  season_number: number;
  episodes: TmdbEpisode[];
};

export type TmdbShow = {
  id: number;
  name: string;
  first_air_date: string | null;
  poster_path: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  tagline?: string | null;
  genres?: { id: number; name: string }[];
  created_by?: { name: string }[];
  status: string;
  vote_average?: number;
  number_of_seasons: number;
  seasons: { season_number: number; episode_count: number; air_date: string | null }[];
  last_episode_to_air: TmdbEpisode | null;
};

export type TmdbCastMember = {
  name: string;
  character: string | null;
  order: number;
  profile_path?: string | null;
};

export type TmdbCrewMember = {
  name: string;
  job: string;
  department: string;
};

/** Movie details with credits appended. */
export type TmdbMovie = {
  id: number;
  title: string;
  overview: string | null;
  tagline?: string | null;
  runtime: number | null;
  original_language?: string;
  genres: { id: number; name: string }[];
  backdrop_path?: string | null;
  vote_average?: number;
  credits: { cast: TmdbCastMember[]; crew?: TmdbCrewMember[] };
};

/** A show's cast across all its seasons (`/tv/{id}/aggregate_credits`). */
export type TmdbShowCredits = {
  cast: {
    name: string;
    order: number;
    profile_path?: string | null;
    total_episode_count: number;
    roles: { character: string; episode_count: number }[];
  }[];
};

/** Show details plus any seasons appended to the same request. */
export type TmdbShowWithSeasons = TmdbShow & { appendedSeasons: TmdbSeason[] };

type Paged<T> = { page: number; results: T[]; total_pages: number; total_results: number };

export class TmdbError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TmdbError";
  }
}

type ClientOptions = {
  token?: string;
  language?: string;
  fetch?: typeof fetch;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
};

export function createTmdbClient(options: ClientOptions = {}) {
  const doFetch = options.fetch ?? fetch;
  const maxRetries = options.maxRetries ?? 3;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    // Read env lazily so importing this module never fails when the token is missing.
    const token = options.token ?? process.env.TMDB_TOKEN;
    if (!token) throw new TmdbError("TMDB_TOKEN is not set. Add it to .env.local, or pass it to the container.");

    const url = new URL(API_BASE + path);
    url.searchParams.set("language", options.language ?? process.env.TMDB_LANGUAGE ?? "en-US");
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 429 && attempt < maxRetries) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
        continue;
      }
      if (res.status === 401) {
        throw new TmdbError("TMDB rejected the API token. Check TMDB_TOKEN.", 401);
      }
      throw new TmdbError(`TMDB ${res.status} for ${path}`, res.status);
    }
  }

  /**
   * Show details, with up to 20 seasons fetched in the same request.
   * Seasons that don't exist are silently left out, so callers can ask speculatively.
   */
  async function getShow(tmdbId: number, seasons: number[] = []): Promise<TmdbShowWithSeasons> {
    if (seasons.length > MAX_APPENDED_SEASONS) {
      throw new TmdbError(`Cannot append more than ${MAX_APPENDED_SEASONS} seasons per request`);
    }
    const params: Record<string, string> = seasons.length
      ? { append_to_response: seasons.map((n) => `season/${n}`).join(",") }
      : {};
    const data = await get<TmdbShow & Record<string, unknown>>(`/tv/${tmdbId}`, params);
    const appendedSeasons = seasons
      .map((n) => data[`season/${n}`] as TmdbSeason | undefined)
      .filter((season): season is TmdbSeason => !!season);
    return { ...data, appendedSeasons };
  }

  /** Fetches any number of seasons, 20 per request. */
  async function getSeasons(tmdbId: number, seasons: number[]): Promise<TmdbSeason[]> {
    const result: TmdbSeason[] = [];
    for (let i = 0; i < seasons.length; i += MAX_APPENDED_SEASONS) {
      const show = await getShow(tmdbId, seasons.slice(i, i + MAX_APPENDED_SEASONS));
      result.push(...show.appendedSeasons);
    }
    return result;
  }

  /** Movie details and cast in one request. */
  async function getMovie(tmdbId: number): Promise<TmdbMovie> {
    return get<TmdbMovie>(`/movie/${tmdbId}`, { append_to_response: "credits" });
  }

  /** The whole run's cast, not just the latest season's; one request. */
  async function getShowCredits(tmdbId: number): Promise<TmdbShowCredits> {
    return get<TmdbShowCredits>(`/tv/${tmdbId}/aggregate_credits`);
  }

  async function searchMovies(query: string): Promise<TmdbMovieResult[]> {
    const data = await get<Paged<TmdbMovieResult>>("/search/movie", { query, include_adult: "false" });
    return data.results;
  }

  async function searchTv(query: string): Promise<TmdbTvResult[]> {
    const data = await get<Paged<TmdbTvResult>>("/search/tv", { query, include_adult: "false" });
    return data.results;
  }

  return { searchMovies, searchTv, getShow, getSeasons, getMovie, getShowCredits };
}

export type TmdbClient = ReturnType<typeof createTmdbClient>;

export const tmdb = createTmdbClient();

/** TMDB reports 0 when nobody has voted yet; that's stored as no rating. */
export function toRating(voteAverage: number | undefined): number | null {
  return voteAverage ? voteAverage : null;
}

export function posterUrl(path: string | null, size: "w92" | "w185" | "w342" | "w500" = "w342") {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

/** Wide "cover" image for page headers. */
export function backdropUrl(path: string | null, size: "w780" | "w1280" = "w1280") {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

/** Cast member photo. */
export function profileUrl(path: string | null, size: "w185" = "w185") {
  return path ? `${IMAGE_BASE}/${size}${path}` : null;
}

/** Pages on themoviedb.org, by TMDB id (not Nightjar's internal ids). */
export function tmdbMovieUrl(tmdbId: number) {
  return `${SITE_BASE}/movie/${tmdbId}`;
}

export function tmdbShowUrl(tmdbId: number) {
  return `${SITE_BASE}/tv/${tmdbId}`;
}

export function tmdbEpisodeUrl(showTmdbId: number, season: number, number: number) {
  return `${tmdbShowUrl(showTmdbId)}/season/${season}/episode/${number}`;
}
