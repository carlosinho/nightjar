# Development

Working roadmap and to-do list for Nightjar. For what the app does see [README.md](README.md); for how it works see [ARCHITECTURE.md](ARCHITECTURE.md).

## Roadmap

### v0.1.0 — Proof of concept
- [x] **Stack and storage** - Next.js 16.4 (App Router, Cache Components), React 19, Tailwind 4. SQLite via `better-sqlite3`, raw SQL, WAL, append-only migrations in `lib/schema.ts`.
- [x] **Multi-user-shaped schema** - `users` table seeded with user 1; every user-owned row carries `user_id`. App always uses `DEFAULT_USER_ID = 1`; no auth.
- [x] **TMDB client** - `lib/tmdb.ts`: v4 Bearer token, `TMDB_LANGUAGE`, 429 retry with `Retry-After`, 20-season append limit enforced. `npm run spike` verifies the TMDB behaviour relied on.
- [x] **Search** - Movies and TV, `?q=` in URL, 400 ms debounce, 2-char minimum, 1 h in-memory cache. Released-only, max 10, shown as `Title (Year)` with **Added** badges.
- [x] **Movie watchlist** (`/movies`) - Add straight from search result (0 TMDB calls). Poster grid split into To watch / Watched, with **Watched** checkbox.
- [x] **TV show import** - `importShow`: 1 call for ≤20 seasons via speculative `season/1..20` append, follow-ups for the rest. Specials skipped; episodes keyed by TMDB id.
- [x] **TV watchlist** (`/tv`) - Status derived from episodes and `watch_events`, never stored. Progress bar, next episode, one-click **Watched S2E04**, ordered by most recent activity.
- [x] **Show page** (`/tv/[showId]`) - One season expanded (`?season=N`), episode checkboxes, **Up to here**, mark season/show watched, spoiler-blurred unwatched titles.
- [x] **Daily new-episode sync** - Hourly scheduler from `instrumentation.ts`, runs when 24 h are due and at startup. ~1 call per running show, DB lock, ended shows every 30 days, **Check now**.
- [x] **Remove with history kept** - Removing deletes only the watchlist row; re-adding restores progress. Trash button opens a native `<dialog>` confirmation (`RemoveButton`).
- [x] **Dashboard** (`/`) - All to-watch shows, then movies, using the shared `ShowGrid` / `MovieGrid` with their quick actions.
- [x] **Logo and header** - `app/icon.png` as favicon and header logo; name and logo link to `/`; TV shows / Movies tabs; TMDB attribution footer.
- [x] **Dark theme** - `.dark` class on `<html>`, set pre-paint by an inline script from `localStorage` or OS preference. Sun/moon `ThemeToggle` in header.
- [x] **Movie page** (`/movies/[movieId]`) - Overview, genres, runtime, top 10 cast. Fetched once on first visit (1 call, migration 2), then served from SQLite; inline error on failure.
- [x] **Links to TMDB** - **TMDB ↗** on movie and show page headers, link icon per episode row; open in a new tab.
- [x] **Hardening** - Every Server Action validates arguments (`lib/validate.ts`); bound SQL parameters; token server-only; `npm run dev`/`start` bind to `127.0.0.1`.
- [x] **Error and not-found pages** - `error.tsx` boundary with **Try again**; not-found page for unknown or removed show/movie ids.
- [x] **Tests** - 69 Vitest tests in 9 files, in-memory SQLite and fake TMDB client, no network needed.
- [x] **Next.js 16.4.2 → 16.4.6** - Dependency bump, `next` and `eslint-config-next`.

### v0.2.0 — Working MVP
- [x] **Improve main UI** - layout ideas from MovieDeck (styling only; its streaming, recommendations, trending and trailers stay out as non-goals; TMDB's rating is used only to order the Top 5 and as a label).
  - [x] **Phase A: UI only** - colour tokens (neutral zinc palette, no gradients) in both themes, wider layout, chips, poster cards with Next badge and progress bar, hero headers with a blurred poster background and breadcrumbs on movie and show pages, season cards, cast cards.
  - [x] **Phase A fixes** - gradients removed, show cards lose their **Watched S2E04** button (episodes are marked on the show page), grids back on the dashboard. The dashboard banner now features a random To watch item with its stored details and no quick-mark button. New numbered **Top 5** row by TMDB rating on the dashboard (shows and movies mixed), `/tv` and `/movies`; ratings on every card and page header. Migration 3 adds `rating`; existing shows and movies are backfilled by a sync at the next startup (1 call each, once).
  - [x] **Phase B: richer data** - migration 4. Backdrops behind the home, movie and show headers (movies from the search result and details fetch, shows from import/sync; 0 extra calls). Movies: tagline, original language, directors and writers from the details call already made, cast photos. Shows: overview, tagline, genres, creators and status from import/sync (0 extra calls); cast with photos from `aggregate_credits` on the first show-page visit (1 call per show). The daily sync now fetches details for every movie that doesn't have them (1 call per movie, once), instead of waiting for its page to be opened. Existing rows are backfilled by a sync at the next startup.
- [x] **Add color themes** - Palette `<select>` in the header (a palette icon below `sm`, where the "Nightjar" name is hidden to make room), independent of the light/dark toggle. Four palettes (Default, Fiery Palette, Crimson Hues, Princeton Red), each with light and dark variants, as CSS-variable overrides under `data-palette` on `<html>`; set pre-paint by the theme script from `localStorage`. All text/accent pairs meet WCAG AA.
  - The current one ("Default")
  - Fiery Palette: #5F0F40, #9A031E, #FB8B24, #E36414, #0F4C5C
  - Crimson Hues: #250902, #38040E, #640D14, #800E13, #AD2831
  - Princeton Red: #220901, #621708, #941b0c, #bc3908, #f6aa1c
- [x] **Additions to top 5** - On the dashboard, `/tv` and `/movies`: **Top 5 All Time** plus **Top 5 of the 80s** / **of the 2010s** for every decade with at least five titles that can appear in a Top 5 (rated; shows with a released episode left). Movies by release year, shows by first air year. A random list on every load, switched with a `<select>` that replaces the heading (`TopPicksSwitcher`, the only new client code); all rows rendered on the server.
- [x] **Single-password auth** - Optional `NIGHTJAR_PASSWORD`; unset keeps the app open as before. `proxy.ts` redirects signed-out pages to `/login?next=…` and answers signed-out Server Action POSTs with 401, and every action also calls `assertSignedIn()`. Stateless 30-day `HttpOnly`/`SameSite=Lax` cookie signed with an HMAC keyed by the password (changing it signs everyone out), `Secure` behind HTTPS. A wrong password waits 1 s. **Log out** text link at the bottom left of the footer. No new dependencies or migrations. Enables running on a VPS behind an HTTPS reverse proxy (README → Deployment).
- [x] Add missing Docker files to have it hosted in Docker Hub.
- [x] Version tracking - `version` in `package.json` is the one place the app version is bumped; `lib/version.ts` reads it and the footer shows it on every page.
- [x] Exports/imports - `/data` page: CSV export of watchlists and watch history, and a merging import for moving to another instance.
- [x] User ratings - 1–5 stars on watched movies (migration 2, `user_ratings`; shows ready but not exposed).
- [ ] Performance optimizations
  - Manly when it comes to UX and web metrics. For example, I got these warnings from the server: 
    - Image with src "https://image.tmdb.org/t/p/w342/bjiS5ipwxb9JFy3XRRN4OAilSeX.jpg" was detected as the Largest Contentful Paint (LCP). Please add the `loading="eager"` property if this image is above the fold.
    - POST /movies?q=avengers 200 in 116ms (next.js: 4ms, proxy.ts: 5ms, application-code: 107ms) └─ ƒ addMovie({"backdropPath":"/kIBK5SKwgqIIuRKhhWrJn3XkbPq.jpg","posterPath":"/4ssDuvEDkSArWEdyBl2X5EHvYKU.jpg","rating":7.277,"...":"3 items not stringified"}) in 3ms src/app/movies/actions.ts

### Backlog / Future
Recorded ideas, not commitments (previously "Not implemented" in ARCHITECTURE.md):

- [ ] **CSV import** of watch history from other trackers - agreed and deferred.
- [ ] **User ratings in the export** - add a `stars` column to the CSV, with the import still accepting the current header.
- [ ] **Show ratings** - the table and `lib/user-ratings.ts` already support shows; needs a `rateShow` action and `<StarRating>` on the show page.
- [ ] **Multiple users** - single-password auth exists, but there are no accounts: `users` table and `user_id` columns exist, actions and pages hard-code user 1, and `showsToSync` / `last_sync_at` are global.
- [ ] **Rewatch tracking** - `watch_events` can hold several events per item, but the UI and write paths keep at most one (`WHERE NOT EXISTS` guards).
- [ ] **Inline error when adding a show fails**, instead of falling through to the route error boundary.
- [ ] **Periodically refresh older seasons** in the sync, or use `shows.last_episode_tmdb_id` for anything.
- [ ] **Touch-accessible "Up to here"** - currently hover/keyboard-focus only.

Deliberate non-goals (don't add without revisiting the project's purpose): calendar views, "new since you last looked", unreleased or upcoming titles, where-to-stream data, reviews, recommendations, social features. (TMDB's average rating is displayed and orders the Top 5; the user's own stars on watched movies are personal only and order nothing.)

## Known Issues / Tech Debt

**Sync and data accuracy**
- Daily sync only fetches the latest stored season and the next one, so corrections to older seasons are missed. Workaround: remove and re-add the show.
- Sync works from `max(season)`; a new season numbered *lower* than the highest stored one (unusual numbering like `2024`) would be missed.
- Sync never deletes episodes, so totals can drift above TMDB's when TMDB reorganises a show (intentional: watch history over accuracy).
- Episode TMDB links are built from stored season/number and can point at the wrong episode if TMDB renumbers before the next sync.
- `[sync] … new episodes` counts newly *listed* episodes (including future-dated), not newly released ones.
- A process killed mid-sync leaves `sync_lock` behind, blocking syncs for up to 1 hour until it's treated as stale.
- A show that always fails (e.g. deleted on TMDB, 404) is retried and logged every day.
- `shows.last_episode_tmdb_id` is written on every import/sync but never read.
- Movie details and show casts are fetched once and never refreshed; `TMDB_LANGUAGE` changes don't rewrite stored data. Movie ratings are likewise only refreshed when a movie is re-added from search; show ratings refresh with each sync, so ended shows only every 30 days.
- Two simultaneous first visits to a movie page can both fetch details (both write the same data).
- A movie with no release date on TMDB can't be found by search.

**Deferred intentionally**
- `addMovie` trusts title/year/poster from the bound form instead of re-fetching, so a crafted request could store wrong values. Accepted: makes adding free, values are shape-checked, single-user local tool.
- Single process, single SQLite file; search cache is per process and lost on restart. Not suitable for serverless.
- "Check now" runs the sync sequentially and blocks its button until the whole run finishes.

**UI**
- `addShow` failures land on `app/error.tsx` (message hidden in production builds); the error page hasn't been exercised in a browser.
- Not-found pages for `/tv/[showId]` and `/movies/[movieId]` return HTTP 200 (`notFound()` runs after streaming starts).
- Removing a show is only possible from its show page, not from the list card.
- Search box once didn't respond on the very first `next dev` run; not reproduced.

**Tooling and dependencies**
- Pins forced by Node 22.11: `better-sqlite3@^12` (v13 segfaults), `vitest@^4` (v5 needs Node ≥ 22.12), `vitest.config.mts`. Revisit after upgrading Node.
- npm 11.4.2 crashed when adding Vitest; installed with `--legacy-peer-deps`. Plain `npm install` from the lockfile works.
- `app/icon.png` is served at full size (`images.unoptimized`); keep it small.

**Test coverage gaps**
- No automated tests for React components/pages, Server Action wrappers, the scheduler, `instrumentation.ts` or `error.tsx`. No end-to-end suite.
- Not yet clicked by hand: the dashboard's mark buttons, and confirming a removal through the dialog anywhere other than the movie page.

## Decisions Pending

- None recorded.
