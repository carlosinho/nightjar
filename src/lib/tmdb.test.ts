import { describe, expect, it, vi } from "vitest";
import {
  backdropUrl,
  createTmdbClient,
  posterUrl,
  profileUrl,
  TmdbError,
  tmdbEpisodeUrl,
  tmdbMovieUrl,
  tmdbShowUrl,
} from "./tmdb";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

function clientWith(...responses: Response[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const res of responses) fetch.mockResolvedValueOnce(res);
  const sleep = vi.fn(async () => {});
  const client = createTmdbClient({ token: "test-token", language: "en-US", fetch, sleep });
  const calledUrl = (n = 0) => new URL(String(fetch.mock.calls[n][0]));
  return { client, fetch, sleep, calledUrl };
}

const page = (results: unknown[]) => ({ page: 1, results, total_pages: 1, total_results: results.length });

describe("tmdb client", () => {
  it("sends the bearer token, language and query", async () => {
    const { client, fetch, calledUrl } = clientWith(jsonResponse(page([{ id: 1, title: "Street Fighter" }])));

    const results = await client.searchMovies("street fighter");

    expect(results).toEqual([{ id: 1, title: "Street Fighter" }]);
    expect(calledUrl().pathname).toBe("/3/search/movie");
    expect(calledUrl().searchParams.get("query")).toBe("street fighter");
    expect(calledUrl().searchParams.get("language")).toBe("en-US");
    expect(calledUrl().searchParams.get("include_adult")).toBe("false");
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer test-token" });
  });

  it("retries after a 429, honouring Retry-After", async () => {
    const { client, fetch, sleep } = clientWith(
      jsonResponse({}, 429, { "retry-after": "2" }),
      jsonResponse(page([])),
    );

    await client.searchTv("severance");

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("gives up after the retry limit", async () => {
    const tooMany = () => jsonResponse({}, 429);
    const { client, fetch } = clientWith(tooMany(), tooMany(), tooMany(), tooMany());

    await expect(client.searchTv("x")).rejects.toMatchObject({ status: 429 });
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("throws TmdbError on other failures without retrying", async () => {
    const { client, fetch } = clientWith(jsonResponse({}, 401));

    await expect(client.searchMovies("x")).rejects.toBeInstanceOf(TmdbError);
    await expect(clientWith(jsonResponse({}, 401)).client.searchMovies("x")).rejects.toThrow(/TMDB_TOKEN/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("fails clearly when no token is configured", async () => {
    vi.stubEnv("TMDB_TOKEN", "");
    const client = createTmdbClient({ fetch: vi.fn() });

    await expect(client.searchMovies("x")).rejects.toThrow(/TMDB_TOKEN/);
    vi.unstubAllEnvs();
  });

  it("appends seasons to show details and returns them", async () => {
    const { client, calledUrl } = clientWith(
      jsonResponse({
        id: 9,
        name: "Show",
        "season/1": { season_number: 1, episodes: [] },
        "season/2": { season_number: 2, episodes: [] },
      }),
    );

    const show = await client.getShow(9, [1, 2, 3]);

    expect(calledUrl().pathname).toBe("/3/tv/9");
    expect(calledUrl().searchParams.get("append_to_response")).toBe("season/1,season/2,season/3");
    expect(show.appendedSeasons.map((s) => s.season_number)).toEqual([1, 2]);
  });

  it("splits large season lists into requests of 20", async () => {
    const seasonsIn = (from: number, to: number) =>
      Object.fromEntries(
        Array.from({ length: to - from + 1 }, (_, i) => [`season/${from + i}`, { season_number: from + i, episodes: [] }]),
      );
    const { client, fetch, calledUrl } = clientWith(
      jsonResponse({ id: 9, ...seasonsIn(1, 20) }),
      jsonResponse({ id: 9, ...seasonsIn(21, 25) }),
    );

    const seasons = await client.getSeasons(9, Array.from({ length: 25 }, (_, i) => i + 1));

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(calledUrl(1).searchParams.get("append_to_response")).toBe(
      "season/21,season/22,season/23,season/24,season/25",
    );
    expect(seasons).toHaveLength(25);
  });

  it("fetches movie details with credits in one request", async () => {
    const { client, fetch, calledUrl } = clientWith(
      jsonResponse({ id: 603, title: "The Matrix", genres: [], credits: { cast: [] } }),
    );

    const movie = await client.getMovie(603);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(calledUrl().pathname).toBe("/3/movie/603");
    expect(calledUrl().searchParams.get("append_to_response")).toBe("credits");
    expect(movie.title).toBe("The Matrix");
  });

  it("fetches a show's cast across all seasons in one request", async () => {
    const { client, fetch, calledUrl } = clientWith(jsonResponse({ id: 9, cast: [] }));

    await client.getShowCredits(9);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(calledUrl().pathname).toBe("/3/tv/9/aggregate_credits");
  });

  it("refuses to append more than 20 seasons in one request", async () => {
    const { client, fetch } = clientWith();

    await expect(client.getShow(9, Array.from({ length: 21 }, (_, i) => i))).rejects.toThrow(/20/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("posterUrl", () => {
  it("builds an image CDN URL, or null without a poster", () => {
    expect(posterUrl("/abc.jpg")).toBe("https://image.tmdb.org/t/p/w342/abc.jpg");
    expect(posterUrl("/abc.jpg", "w92")).toBe("https://image.tmdb.org/t/p/w92/abc.jpg");
    expect(posterUrl(null)).toBeNull();
    expect(backdropUrl("/wide.jpg")).toBe("https://image.tmdb.org/t/p/w1280/wide.jpg");
    expect(profileUrl("/face.jpg")).toBe("https://image.tmdb.org/t/p/w185/face.jpg");
    expect(backdropUrl(null)).toBeNull();
  });
});

describe("TMDB page URLs", () => {
  it("builds movie, show and episode links on themoviedb.org", () => {
    expect(tmdbMovieUrl(603)).toBe("https://www.themoviedb.org/movie/603");
    expect(tmdbShowUrl(1399)).toBe("https://www.themoviedb.org/tv/1399");
    expect(tmdbEpisodeUrl(1399, 2, 4)).toBe("https://www.themoviedb.org/tv/1399/season/2/episode/4");
  });
});
