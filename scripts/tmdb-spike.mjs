// One-off check of the TMDB behaviours the plan relies on (task 2).
// Usage: npm run spike   (needs TMDB_TOKEN in .env.local)

import fs from "node:fs";

if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
const token = process.env.TMDB_TOKEN;
if (!token) {
  console.error("TMDB_TOKEN is not set. Copy .env.example to .env.local and add your token.");
  process.exit(1);
}

let calls = 0;
async function get(path, params = {}) {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  url.searchParams.set("language", process.env.TMDB_LANGUAGE ?? "en-US");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  calls++;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const rateHeaders = [...res.headers].filter(([k]) => /rate|retry/i.test(k));
  return { status: res.status, body: await res.json(), rateHeaders };
}

const seasonsParam = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => `season/${from + i}`).join(",");

function section(title) {
  console.log(`\n=== ${title}`);
}

section("1. Movie search: 'Street Fighter'");
{
  const { status, body, rateHeaders } = await get("/search/movie", { query: "Street Fighter", include_adult: "false" });
  console.log("status", status, "| results on page 1:", body.results?.length, "| total:", body.total_results);
  for (const m of body.results.slice(0, 8)) {
    console.log(`  ${m.title} (${m.release_date?.slice(0, 4) || "no date"}) poster=${m.poster_path ? "yes" : "no"}`);
  }
  console.log("  result fields:", Object.keys(body.results[0] ?? {}).join(", "));
  console.log("  rate-limit headers:", rateHeaders.length ? rateHeaders : "none");
}

section("2. TV search: 'Severance'");
{
  const { body } = await get("/search/tv", { query: "Severance", include_adult: "false" });
  for (const s of body.results.slice(0, 5)) {
    console.log(`  ${s.name} (${s.first_air_date?.slice(0, 4) || "no date"}) id=${s.id}`);
  }
  console.log("  result fields:", Object.keys(body.results[0] ?? {}).join(", "));
}

section("3. Long show (The Simpsons, id 456): details + seasons 1-20 in one call");
let simpsons;
{
  const { status, body } = await get("/tv/456", { append_to_response: seasonsParam(1, 20) });
  simpsons = body;
  const appended = Object.keys(body).filter((k) => k.startsWith("season/"));
  console.log("status", status, "| status:", body.status, "| number_of_seasons:", body.number_of_seasons);
  console.log("  appended seasons returned:", appended.length);
  console.log("  last_episode_to_air:", JSON.stringify(body.last_episode_to_air && {
    id: body.last_episode_to_air.id,
    s: body.last_episode_to_air.season_number,
    e: body.last_episode_to_air.episode_number,
    air_date: body.last_episode_to_air.air_date,
  }));
  console.log("  has next_episode_to_air:", !!body.next_episode_to_air);
  console.log("  season list includes season 0:", body.seasons.some((s) => s.season_number === 0));
  const ep = body["season/1"]?.episodes?.[0];
  console.log("  episode fields:", Object.keys(ep ?? {}).join(", "));
  const total = appended.reduce((n, k) => n + body[k].episodes.length, 0);
  console.log("  episodes in appended seasons:", total);
}

section("4. Appending 21 seasons (over the documented limit)");
{
  const { status, body } = await get("/tv/456", { append_to_response: seasonsParam(1, 21) });
  const appended = Object.keys(body).filter((k) => k.startsWith("season/"));
  console.log("status", status, "| appended seasons returned:", appended.length, body.status_message ?? "");
}

section("5. Appending seasons that don't exist");
{
  const last = simpsons.number_of_seasons;
  const { status, body } = await get("/tv/456", { append_to_response: seasonsParam(last, last + 3) });
  const appended = Object.keys(body).filter((k) => k.startsWith("season/"));
  console.log("status", status, "| requested", `${last}..${last + 3}`, "| returned:", appended.join(", ") || "none");
}

section("6. Episode dates: any null or missing air_date in the latest season?");
{
  const last = simpsons.number_of_seasons;
  const { body } = await get(`/tv/456/season/${last}`);
  const missing = body.episodes.filter((e) => !e.air_date).length;
  console.log(`  season ${last}: ${body.episodes.length} episodes, ${missing} without air_date`);
}

console.log(`\nDone in ${calls} calls.`);
