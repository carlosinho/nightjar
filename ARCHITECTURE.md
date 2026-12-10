# Nightjar architecture

This document covers how Nightjar works inside, and why. For what it does and how to run it, see [README.md](README.md).

## Design principles

- **The local database is the source of truth for everything on screen.** TMDB is contacted at only four moments: searching, adding a TV show, the daily sync (which also fetches details once for each movie that doesn't have them yet), and the first time a show's or movie's page is opened (for a show's cast, or a movie's details if the sync hasn't fetched them). Watchlists, progress, show pages and movie pages are rendered from SQLite, so the app keeps working when TMDB is unreachable; only a page that has never been opened can be missing its cast or details then.
- **Store everything, show only what's released.** Future episodes and episodes without a date are stored, but every query filters on the local date. When an episode's air date arrives it appears without any sync or extra API call.
- **Spend TMDB calls deliberately.** Each operation has a fixed call budget (see [TMDB integration](#tmdb-integration)), and the code is shaped around it: speculative season batching, saving movies straight from search results, a search cache, and syncing only running shows.
- **Derive state, don't store it.** "Watched" for a show, its progress and its next episode are all computed from `episodes` and `watch_events` at read time. The only stored watch state is the event log.
- **Server-rendered, with minimal client code.** Pages are async Server Components that query SQLite synchronously, and every mutation is a Server Action followed by `refresh()`. Only eight components run in the browser: `Nav`, `SearchBox`, `SubmitButton`, `RemoveButton`, `ThemeToggle`, `PaletteSelect`, `TopPicksSwitcher` and the `error.tsx` boundary. (`StarRating` is not one of them: its stars are plain submit buttons and its hover effect is CSS.) There's no client-side data store.
- **Plain SQL, no ORM.** Queries live next to the domain logic in `src/lib/*.ts`, with bound parameters throughout.
- **Single user now, multi-user-shaped data.** Every user-owned row carries `user_id`, even though the app always uses `DEFAULT_USER_ID = 1`. The optional password guards the whole app, not a user (see [Authentication](#authentication)).

## Module map

Dependencies point downwards. `src/lib` has no knowledge of Next.js apart from what `scheduler.ts` and `instrumentation.ts` use to start up.

| Layer | Modules | Responsibility |
| --- | --- | --- |
| Request gate | `proxy.ts`, `app/session.ts` | Turn away signed-out requests when `NIGHTJAR_PASSWORD` is set; read the session cookie for actions and the footer |
| Routes | `app/page.tsx`, `app/tv/page.tsx`, `app/tv/[showId]/page.tsx`, `app/movies/page.tsx`, `app/movies/[movieId]/page.tsx`, `app/data/page.tsx`, `app/login/page.tsx`; the one route handler, `app/data/export/route.ts` | Read the URL, call `lib` queries inside `<Suspense>`, render |
| Mutations | `app/tv/actions.ts`, `app/movies/actions.ts`, `app/data/actions.ts`, `app/login/actions.ts` | Check the session (`assertSignedIn`), validate arguments (`lib/validate.ts`), call `lib`, then `refresh()` or `redirect()` |
| Domain and SQL | `lib/movies.ts`, `lib/shows.ts`, `lib/user-ratings.ts`, `lib/export.ts` | Watchlist membership, watch events, progress queries, the user's star ratings; the CSV export |
| TMDB-backed workflows | `lib/search.ts`, `lib/tv-import.ts`, `lib/sync.ts`, `lib/movie-details.ts`, `lib/import.ts` | Search with caching; import a show; refresh shows; fetch a movie's details once; merge a CSV export |
| Infrastructure | `lib/tmdb.ts`, `lib/db.ts`, `lib/schema.ts`, `lib/dates.ts`, `lib/auth.ts`, `lib/csv.ts`, `lib/scheduler.ts`, `instrumentation.ts` | HTTP client, connection and migrations, date rules, password and session tokens, CSV format, timers |

The TMDB-backed modules take an optional `client: TmdbClient`, and the date-sensitive functions take `today` or `now`. Tests use these parameters to inject fakes; production code relies on the defaults.

## Key invariants

1. **"Released" means a date that exists and is on or before the local date.** `isReleased(date, today)` and the SQL condition `air_date <= :today` both treat `NULL` or empty dates as unreleased, because `NULL <= x` is never true. This one rule governs search results, the episode lists, the released/watched counts, the next episode and every bulk mark. `today` always comes from `localToday()`, the server machine's local calendar date as `YYYY-MM-DD`. Dates are compared as strings.
2. **Specials are never stored.** `importShow` doesn't request season 0, and `saveShow` drops any episode with `season <= 0`, so episode numbering and counts only ever cover regular seasons.
3. **Episodes are identified by TMDB's episode id** (`episodes.tmdb_id UNIQUE`), not by season and number. Saving again updates the season, number, name, date and even `show_id` in place, so watch history survives when TMDB renumbers or moves episodes.
4. **Sync never deletes episodes.** Episodes that TMDB stops listing stay in the database, along with their watch history. Watch history is worth more than strict accuracy (see [edge cases](#failure-handling-and-edge-cases)).
5. **An item is watched when it has at least one `watch_events` row.** All write paths insert with `WHERE NOT EXISTS`, so there's at most one event per user and item. This is enforced by the application, not by a unique index; see [the watch_events table](#watch_events).
6. **Removing from the watchlist never deletes watch history** (`removeShowFromWatchlist`, `removeMovieFromWatchlist` only delete the `watchlist_*` row). Re-adding restores progress.
7. **Show status is never stored.** `isShowWatched` is `releasedCount > 0 && watchedCount === releasedCount`. A show with no released episodes is always *To watch*.
8. **Bulk marking only affects released episodes.** `setEpisodesWatched` always includes `air_date <= :today`, so "Mark all watched" can't pre-mark episodes that haven't aired.
9. **Migrations are append-only.** `schema.ts` exports an array, `PRAGMA user_version` records how many have been applied, and each one runs in a transaction. Never edit an applied entry.
10. **Every database read during rendering happens after `await connection()` inside a `<Suspense>` boundary.** With Cache Components on, a synchronous `better-sqlite3` query (or a `Date.now()` call) outside a request would otherwise run at build time and be frozen into the prerendered HTML. Nothing uses `"use cache"`.
11. **Every Server Action validates its arguments** with `lib/validate.ts` before touching the database (see [Security](#security-considerations)).
12. **Every Server Action except `login` and `logout` starts with `await assertSignedIn()`**, and the export route handler checks `isSignedIn()` the same way, even though `proxy.ts` already rejects signed-out POSTs. Server Actions are POSTs to the page they're used on, so a matcher change or a moved action could silently drop the proxy's coverage; the second check doesn't depend on routing. Auth stays out of render: nothing outside a `<Suspense>` boundary reads cookies, so pages keep their prerendered shells.

## Data model

The tables split into a shared **catalog** (`shows`, `episodes`, `movies`), which is a cache of TMDB data, and **per-user state** (`watchlist_shows`, `watchlist_movies`, `watch_events`, `user_ratings`). `app_state` holds process-wide bookkeeping. Foreign keys are enforced (`PRAGMA foreign_keys = ON`), and the database runs in WAL mode.

```
users ─┬─< watchlist_shows >── shows ──< episodes
       ├─< watchlist_movies >─ movies       │
       ├─< watch_events ────────────────────┘ (episode_id)
       │             └──────── movies          (movie_id)
       └─< user_ratings ────── movies          (movie_id)
                     └──────── shows           (show_id)
app_state (key/value)
```

### users

`id`, `name`, `created_at`. The schema seeds `(1, 'me')`. Nothing reads `name`. The table exists so that every user-owned row already has a valid `user_id` foreign key if authentication is added. It plays no part in authorization today.

### shows

One row per TMDB show that has ever been added. Columns: `tmdb_id` (unique), `name`, `first_air_year`, `poster_path`, `tmdb_status` (TMDB's `status`, e.g. `Returning Series`, `In Production`, `Ended`, `Canceled`), `last_episode_tmdb_id`, `rating` (TMDB's `vote_average`), `synced_at` (UTC, set by every `saveShow`), `backdrop_path`, `overview`, `tagline`, `genres` and `creators` (JSON arrays of names), all rewritten by every import and sync from the same `/tv/{id}` response, plus `cast_members` (JSON array of `{name, character, profilePath}`) and `cast_fetched_at`, filled the first time the show's page is opened (see [Rendering the show page](#6-rendering-the-show-page)).

- `tmdb_status` and `synced_at` decide whether a show is included in the daily sync.
- **Exception:** `last_episode_tmdb_id` is written on every import and sync, but **nothing reads it**. It was meant for detecting new episodes, but the sync design changed after the TMDB spike (see [Daily sync](#5-daily-sync)). It's kept as informational data, and the schema comment says so.

### episodes

Regular-season episodes of stored shows: `tmdb_id` (unique), `show_id` (cascade delete), `season`, `number`, `name`, `air_date` (`YYYY-MM-DD` or `NULL`). Indexed on `(show_id, season, number)`. It includes future and undated episodes (invariant 1), which is what lets an episode appear on its air date without a sync.

### movies

`tmdb_id` (unique), `title`, `release_year`, `poster_path`, `backdrop_path`. Only the year is stored, because the year is all the UI needs to tell films apart. The row is written from the search result the user clicked. Movies are never refreshed afterwards, except when added again from a newer search result.

The movie page details are `overview`, `runtime` (minutes), `genres` (JSON array of names), `cast_members` (JSON array of `{name, character, profilePath}`, the top 10 billed; `cast` is an SQL keyword) and `details_fetched_at`. They're filled the first time the movie's page is opened (see [Rendering the movie page](#7-rendering-the-movie-page-0-or-1-tmdb-calls)) and never refreshed. Re-adding a movie doesn't touch them.

`rating` (on `shows` and `movies`) is TMDB's `vote_average` (0–10), stored as `NULL` when TMDB reports 0 because nobody has voted (`toRating`). It's only used to show `★ 8.4` and pick the Top 5. Shows get it from every import and sync; movies from the search result they're added from, and from the details fetch, which saves it alongside the details. The details fetch also writes `backdrop_path` (also written from the search result), `tagline`, `original_language` (ISO 639-1 code), `directors` and `writers` (JSON arrays of names; writers are the Writing department, at most 4). Cast members also carry `profilePath`.

### watchlist_shows / watchlist_movies

Membership: `(user_id, show_id|movie_id)` primary key, plus `added_at` (UTC). `added_at` orders the movie list and feeds the TV "activity" ordering. Keeping membership separate from watch history is what makes invariant 6 possible.

### watch_events

`id`, `user_id`, exactly one of `episode_id` / `movie_id` (enforced by `CHECK ((episode_id IS NULL) <> (movie_id IS NULL))`), and `watched_at` (UTC). Indexed on `(user_id, episode_id)` and `(user_id, movie_id)`.

- It's an event log rather than a boolean column, to leave room for rewatches later. Today the app writes at most one event per item, and "unwatch" deletes all of an item's events.
- There's deliberately no unique index on `(user_id, episode_id)`, because supporting rewatches would mean dropping one. The `WHERE NOT EXISTS` guards provide that uniqueness today.
- Bulk inserts use `ORDER BY e.season, e.number`, so ids increase in viewing order.
- **Ordering signals:**
  - Movies: "Watched" is ordered by the highest event `id`, which is precise even within a second.
  - TV: "activity" uses `max(watched_at)`.

### user_ratings

The user's own rating, added by migration 2: `id`, `user_id`, exactly one of `movie_id` / `show_id` (enforced by `CHECK ((movie_id IS NULL) <> (show_id IS NULL))`), `stars` (an integer, `CHECK` 1–5) and `rated_at` (UTC, rewritten on every change). `UNIQUE (user_id, movie_id)` and `UNIQUE (user_id, show_id)` keep one rating per item; SQLite treats NULLs as distinct, so each constraint only applies to rows of its own kind, and `setUserRating` upserts with a plain `ON CONFLICT`.

- It's separate from TMDB's `rating` column (0–10, used for the Top 5 and the `★ 8.4` labels). Code names keep them apart: `userRating`, `stars`, `assertStars`, `lib/user-ratings.ts` versus `rating`, `assertRating`, `lib/ratings.ts`. User ratings don't affect any ordering.
- Like watch history, it lives outside the watchlist tables, so removing a title keeps its rating. Marking a movie unwatched keeps it too; the stars are only shown, and `rateMovie` only accepts a change, while the movie is watched, so the old rating reappears when the movie is marked watched again.
- `lib/user-ratings.ts` takes a `kind: "movie" | "show"` that picks the column from a fixed map, like `scopeFilter`. Shows are supported there and in the table, but there's no `rateShow` action or show UI yet; adding them means one action and one `<StarRating>` on the show page.
- Not in the CSV export yet.

### app_state

A key/value table used by the sync:

| Key | Value | Written by |
| --- | --- | --- |
| `last_sync_at` | Epoch milliseconds (string) of the last *recorded* sync run | `syncAll` |
| `sync_lock` | Epoch milliseconds when the running sync took the lock; the row is deleted when it finishes | `syncAll` (via `acquireLock`) |

### Timestamps

Two kinds of time coexist:

- **SQLite `datetime('now')`** columns (`added_at`, `watched_at`, `synced_at`, `created_at`) are UTC `YYYY-MM-DD HH:MM:SS`.
- **TMDB dates** and `localToday()` are local calendar dates, `YYYY-MM-DD`.

They're only compared with each other in the TV activity ordering. That comparison is approximate by up to the UTC offset, which is acceptable for sorting.

## State transitions

### Movie

```
(not on list) ──addMovie──▶ To watch ──markMovieWatched(true)──▶ Watched
                                ▲  ◀──markMovieWatched(false)──     │
                                └───────────removeMovie─────────────┴──▶ (not on list, events kept)
(not on list, has events) ──addMovie──▶ Watched
```

While *Watched*, `rateMovie` sets, changes or clears the user's rating. The rating survives every transition above.

### Episode

`unwatched ⇄ watched`, through `markEpisode(id, bool)`, and in bulk through `markUpTo`, `markSeason` and `markShow`. Bulk unmarking (`markSeason`/`markShow` with `false`) deletes the events for released episodes in scope.

### TV show (derived, never stored)

```
To watch ── last unwatched released episode marked ──▶ Watched
   ▲                                                     │
   └── an episode is unmarked, OR a stored episode's ────┘
       air_date becomes ≤ today, OR a sync adds a released episode
```

The middle trigger needs no write at all. If TMDB already listed an episode with a future date, the show moves to *To watch* at local midnight on that date, even if no sync has run.

### Sync

```
idle ──scheduler tick, due (≥24h since last_sync_at, or never)──▶ acquire lock
idle ──"Check now"────────────────────────────────────────────────▶ acquire lock
acquire lock ──held by another run (< 1h old)──▶ skipped ("[sync] skipped: another sync is running")
acquire lock ──ok──▶ sync each show ──▶ fetch unrated movies ──▶ record last_sync_at (unless every fetch failed) ──▶ release lock
```

## Main data flows

### 1. Search (`/tv?q=`, `/movies?q=`)

1. `SearchBox` (client) debounces typing for 400 ms, or reacts to Enter. It calls `router.replace('<path>?q=…', { scroll: false })` and skips the navigation if the trimmed text equals the current `?q=`.
2. The page reads `searchParams` inside `<Suspense>`, and `SearchResults` (keyed by query, so it shows "Searching…") calls `connection()`, then `searchMovies` or `searchTv`.
3. `cachedSearch`:
   - normalises the query (trim, collapse whitespace) and returns `[]` for queries under 2 characters
   - looks up `"<kind>:<lowercased query>"` in an in-memory `Map`, with a TTL of 1 hour and at most 200 entries (oldest evicted first)
   - on a miss, calls TMDB `/search/movie` or `/search/tv`, page 1 only (TMDB's 20 results), with `include_adult=false`
4. The cache stores TMDB's results *before* the release filter. On every read it filters to released items using the current `localToday()`, then takes the first 10. A cached search therefore stays correct across midnight.
5. "Added" badges come from `watchlistMovieTmdbIds` / `watchlistShowTmdbIds` (a local query).

The query lives in the URL rather than in client state, so results are server-rendered and survive reloads and the back button.

### 2. Add a movie (0 TMDB calls)

The Add button's form is bound to `addMovie({ tmdbId, title, releaseYear, posterPath })`, using values from the search result that was rendered. The action validates each field and runs `addMovieToWatchlist`, which in one transaction upserts `movies` by `tmdb_id` (refreshing title, year and poster) and does `INSERT OR IGNORE` into `watchlist_movies`. Then it calls `refresh()`.

### 3. Add a TV show (1–2 TMDB calls)

`addShow(tmdbId)` → `importShow`:

1. One call, `GET /tv/{id}?append_to_response=season/1,…,season/20`. TMDB silently leaves out seasons that don't exist, so any show with up to 20 seasons is fully loaded by this call.
2. Season numbers from the show's `seasons` list that are greater than 0 and weren't returned (seasons beyond 20, or unusual numbers such as `2024`) are fetched with `getSeasons`, 20 per call.
3. `saveShow` writes the show and all its episodes in one transaction, then the action inserts into `watchlist_shows` and calls `refresh()`.

`addShow` always re-imports, even if the show is already stored. Re-adding a removed show therefore refreshes all of its seasons. For example, Severance (2 seasons, 19 episodes) needs 1 call, and The Simpsons (38 seasons, 808 episodes) needs 2 and took about 0.5 s to add during manual testing.

### 4. Marking episodes

| Action | `lib` call | Scope (the bulk actions also require `air_date <= today`) |
| --- | --- | --- |
| `markEpisode(episodeId, watched)` | `setEpisodeWatched` | the one episode, whether released or not (the UI only shows released ones) |
| `markUpTo(episodeId)` | `episodePosition` + `setEpisodesWatched({kind:"upTo"})` | same show, `season < S OR (season = S AND number <= N)`; marks only, never unmarks |
| `markSeason(showId, season, watched)` | `setEpisodesWatched({kind:"season"})` | `season = S` |
| `markShow(showId, watched)` | `setEpisodesWatched({kind:"show"})` | the whole show |

`scopeFilter` builds the `WHERE` clause from fixed SQL fragments, with all values bound as named parameters.

### 5. Daily sync

```
next start/dev ─▶ instrumentation.register()
                    (skipped unless NEXT_RUNTIME=nodejs and NEXT_PHASE≠phase-production-build)
                  └▶ startScheduler(): setInterval(check, 1h).unref() + check() now
                       (timer kept on globalThis so dev reloads don't start a second one)
check ─▶ runSyncIfDue ─▶ isSyncDue? ─▶ syncAll(db)
syncAll:
  acquireLock ─▶ showsToSync ─▶ for each (sequentially): syncShow ─▶ count new episodes
             ─▶ moviesToFetch ─▶ for each (sequentially): fetchMovieDetails
             ─▶ setLastSyncAt (unless all failed) ─▶ delete lock
```

- **`showsToSync`** picks distinct `tmdb_id`s of shows on *any* user's watchlist whose `tmdb_status` isn't `Ended`/`Canceled`, plus finished shows whose `synced_at` is older than 30 days (or `NULL`).
- **`syncShow`** costs one call in the normal case:
  - It reads `latest = max(season)` stored for the show, then calls `GET /tv/{id}?append_to_response=season/{latest},season/{latest+1}`. That single response brings the refreshed status and poster, new episodes in the current season, and a newly started season.
  - Only if TMDB lists seasons beyond `latest + 1` that weren't returned does it call `getSeasons` for them.
  - A show with no stored episodes falls back to a full `importShow`.
- **This replaced the original plan** of comparing `last_episode_to_air` and then fetching seasons, which would have needed two calls whenever something changed. The spike confirmed that missing appended seasons are simply left out.
- **`moviesToFetch`** picks watchlisted movies whose details haven't been fetched: ones added since the last sync and not yet opened. Each costs one `GET /movie/{id}?append_to_response=credits`, which saves the page details, rating and backdrop, so each movie is fetched at most once this way. This moves a movie's one details call from its first page visit to the next sync, so movie pages and the home banner rarely need TMDB. The log line adds `fetched N movies` when there were any.
- **`newEpisodes`** in the log is the change in the total `episodes` row count. It counts newly listed episodes, including future-dated ones, not newly *released* ones.

### 6. Rendering the show page

`getShowDetail` returns the show's progress row (the same SQL as the list), or `null` if the show isn't on the user's watchlist, which leads to `notFound()`. It also returns every released episode, grouped by season.

The header and **About** section (tagline, genres, overview, creators) render from `getShowDetail`, which reads them from the `shows` row. The cast sits in its own `<Suspense>` at the bottom of the page: `ensureShowCast` returns the stored cast if `cast_fetched_at` is set, otherwise it makes one call, `GET /tv/{id}/aggregate_credits` (the whole run's cast, not just the latest season's), keeps the 10 actors with the most episodes with the character each played most, and saves them with `saveShowCast`. A failed call shows *"Couldn't load the cast from TMDB: …"* and stores nothing. The cast is never refreshed.

Only one season's episodes are rendered: `?season=N` if that season has released episodes, otherwise the season of the next unwatched episode, otherwise the last season. Every season renders as a card that's a `<Link replace scroll={false}>`; the open one is highlighted, and its episodes are listed below the cards.

### 7. Rendering the movie page (0 or 1 TMDB calls)

Movies are added from search results, so the page's details (overview, tagline, genres, runtime, language, directors, writers, cast) aren't known until the next sync fetches them or the page is first opened, whichever comes first.

1. `getMovieDetail` returns the stored movie with its watched flag and the user's rating, or `null` if it isn't on the user's watchlist, which leads to `notFound()`. The header (poster, title, TMDB rating and link, **Watched**, the stars once watched) and the **Remove from watchlist** button at the bottom of the page render from this alone.
2. The details sit in a nested `<Suspense>`. `ensureMovieDetails` returns the stored details if `details_fetched_at` is set. Otherwise it makes one call, `GET /movie/{id}?append_to_response=credits`, keeps the top 10 cast members by billing order, and saves the result, plus the rating and backdrop from the same response, with `saveMovieDetails`. This is the only database write that happens during rendering.
3. If the call fails (missing or rejected token, offline), the details area shows *"Couldn't load details from TMDB: …"* and nothing is stored, so the next visit tries again. The header still works.

Card links are prefetched, but with Partial Prefetching a prefetch only loads the static shell, so it never triggers the TMDB call. Two simultaneous first visits could both fetch; both write the same data.

### 8. Export and import (`/data`)

The format is one CSV (`lib/csv.ts`, RFC 4180 with CRLF line endings; the parser also takes LF and a byte-order mark) with the columns `type, tmdb_id, title, year, poster_path, added_at, watched_at, season, episode, episode_tmdb_id`. It's meant for moving data between instances, so it holds only what TMDB can't give back:

| `type` | One row per | Columns used |
| --- | --- | --- |
| `movie` | watchlisted movie | `tmdb_id`, `title`, `year`, `poster_path`, `added_at`, `watched_at` (empty if unwatched) |
| `show` | watchlisted show | `tmdb_id`, `title`, `year`, `poster_path`, `added_at` (title, year and poster are for people reading the file; import ignores them) |
| `episode` | watched episode of a watchlisted show | `tmdb_id` (the show's), `watched_at`, `season`, `episode`, `episode_tmdb_id` |

- **Export** (`GET /data/export`, `exportCsv`) runs three queries: movies, then shows (both by `added_at`), then episodes by show and position. Unwatched episodes aren't written, because watched state is derived from events and the episode list comes back from TMDB. Watch history of removed titles isn't exported, and neither are user ratings (a possible follow-up: a `stars` column, with the import accepting the old header too). The handler calls `connection()` first, which keeps it from being prerendered at build time with an empty database.
- **Import** (`importData` → `importCsv`) validates the whole file before writing anything: the header must match exactly, every row goes through `lib/validate.ts` (plus `assertTimestamp`), every `episode` row needs a `show` row, and a file over 100,000 rows is refused. Errors name the row (`Row 7: Invalid timestamp`).
- **Merge, never replace.** Movies are inserted with `ON CONFLICT DO NOTHING`, so a movie already stored keeps its title, rating and fetched details (unlike `addMovieToWatchlist`, which refreshes them from the search result). Watchlist rows use `INSERT OR IGNORE` with the file's `added_at`, and watch events use the usual `WHERE NOT EXISTS` guard with the file's `watched_at`. Importing a file twice is therefore a no-op, and nothing is ever deleted.
- **Movies cost 0 TMDB calls**, as when adding one from search. `details_fetched_at` stays `NULL`, so `moviesToFetch` picks them up at the next sync. Movie watch events are inserted in `watched_at` order, because the Watched list is ordered by event id.
- **Shows** not already on the user's watchlist go through `importShow` (1–2 calls, sequentially), as adding by hand would. Shows already on it are left to the sync. Each show is then written in its own transaction: the watchlist row, then each watched episode, found by `episodes.tmdb_id` or, failing that, by season and number within the show. A show TMDB can't load is logged (`[import] show <tmdbId> failed: …`) and counted, and the rest carry on; importing the file again retries it. Episodes matched by neither id nor position are counted as unmatched. This happens when the source kept an episode that TMDB has since dropped (invariant 4).
- **The result** goes back through a redirect to `/data?movies=…&shows=…&episodes=…&unmatchedEpisodes=…&failedShows=…`, or `/data?error=…`, the same pattern as the login error. The form is a plain `<form action>` with a native file input and `SubmitButton`, so it adds no client component and works without JavaScript.
- Measured on a copy of the real database (77 movies, 11 shows, 844 watched episodes, a 50 KB file): importing into an empty instance took 3.5 s, and its export was byte-identical to the source's.

## Routes and server actions

Pages (all dynamic, with Partial Prerendering: a static shell plus Suspense-streamed data). With `NIGHTJAR_PASSWORD` set, `proxy.ts` redirects every page except `/login` to `/login?next=…` until the browser has a valid session:

| Route | Server Components and data |
| --- | --- |
| `/` | `ToWatch` (`getShowWatchlist`, `getMovieWatchlist`, keeping only `toWatch`), rendered as `FeaturedHero` (a random To watch item, read with `getShowDetail` or `getMovieDetail`; stored data only, never a TMDB call), `TopPicks` (shows and movies mixed, through `topRated`) and the shared `ShowGrid` and `MovieGrid` |
| `/tv` | `SyncStatus` (`getLastSyncAt`) · `TvPanel` → `SearchResults` (`searchTv`, `watchlistShowTmdbIds`) · `Watchlist` (`getShowWatchlist`, with `TopPicks`) |
| `/tv/[showId]` | `Show` (`getShowDetail`), with `?season=` choosing the open season → `Cast` (`ensureShowCast`, in its own `<Suspense>`) |
| `/movies/[movieId]` | `Movie` (`getMovieDetail`, which includes `userRating`) → `Details` (`ensureMovieDetails`, in its own `<Suspense>`) |
| `/movies` | `MoviesPanel` → `SearchResults` (`searchMovies`, `watchlistMovieTmdbIds`) · `Watchlist` (`getMovieWatchlist`, with `TopPicks`) |
| `/data` | Export link (a plain `<a download>`, never prefetched) and the import form; `ImportResult` reads the counts or `?error=` left by `importData`. No database reads |
| `/data/export` | Route handler, `GET` only: `exportCsv` as `text/csv` with `Content-Disposition: attachment; filename="nightjar-<local date>.csv"` and `Cache-Control: no-store` |
| `/login` | `LoginForm` (reads `?next=` and `?error=`): a password field and `SubmitButton`. No database reads |

Server Actions. These are the only way to change data; each is a POST to the page URL that Next.js creates automatically:

| Action | Arguments (validated with) | Effect | Afterwards |
| --- | --- | --- | --- |
| `addMovie` | `{tmdbId: assertId, title: assertTitle, releaseYear: assertYear, posterPath: assertImagePath, backdropPath: assertImagePath, rating: assertRating}` | upsert movie + add to watchlist | `refresh()` |
| `removeMovie` | `movieId: assertId, leavePage: assertBoolean` | delete watchlist row | `redirect("/movies")` from the movie page (`leavePage`), otherwise `refresh()` so a search in `?q=` is kept |
| `markMovieWatched` | `movieId: assertId, watched: assertBoolean` | insert or delete watch events | `refresh()` |
| `rateMovie` | `movieId: assertId, stars: assertStars` (1–5, or `null` to clear) | throws `"Only watched movies can be rated"` unless the movie is on the watchlist and watched; upserts or deletes the `user_ratings` row | `refresh()` |
| `addShow` | `tmdbId: assertId` | `importShow` + add to watchlist | `refresh()` |
| `removeShow` | `showId: assertId` | delete watchlist row | `redirect("/tv")` |
| `markEpisode` | `episodeId: assertId, watched: assertBoolean` | single episode | `refresh()` |
| `markUpTo` | `episodeId: assertId` | throws `"Episode not found"` if the id doesn't exist | `refresh()` |
| `markSeason` | `showId: assertId, season: integer ≥ 1, watched: assertBoolean` | season scope | `refresh()` |
| `markShow` | `showId: assertId, watched: assertBoolean` | whole show | `refresh()` |
| `syncNow` | none | `syncAll` (ignores whether a sync is due, but respects the lock) and logs the result | `refresh()` |
| `importData` | `formData.file` (a `File` of at most 5 MB; its rows are validated by `importCsv`) | merge the export (see [Export and import](#8-export-and-import-data)) | `redirect("/data?…")` with the counts or the error |
| `login` | `next` (bound, `safeNextPath`), `password` (form field, `checkPassword`) | sets the session cookie; a wrong password waits 1 s and sets nothing | `redirect(next)`, or `redirect("/login?error=1…")` |
| `logout` | none | deletes the session cookie | `redirect("/login")` |

Arguments are attached with `action.bind(null, …)` in Server Components, so forms carry no input fields of their own, apart from the login form's password and the import form's file. All ids are Nightjar's internal ids, except `addMovie.tmdbId` and `addShow.tmdbId`.

## TMDB integration

`lib/tmdb.ts` wraps the v3 API at `https://api.themoviedb.org/3`:

- **Authentication:** `Authorization: Bearer $TMDB_TOKEN`. The token is read lazily on each request, so importing the module never fails when it's missing.
- **Language:** every request carries `language=$TMDB_LANGUAGE` (default `en-US`).
- **Endpoints used:** `/search/movie`, `/search/tv`, `/tv/{id}` with `append_to_response=season/N,…`, `/tv/{id}/aggregate_credits`, and `/movie/{id}` with `append_to_response=credits`. Nothing else.
- **Rate limiting:** an HTTP 429 response is retried up to 3 times. The client waits for the number of seconds in `Retry-After` if present, otherwise 1 s, 2 s, then 4 s. TMDB sent no rate-limit headers during the spike.
- **Errors:** other non-2xx responses throw `TmdbError(status)`. A 401 has a dedicated message pointing at `TMDB_TOKEN`.
- **Images:** loaded by the browser directly from `https://image.tmdb.org/t/p/{size}{path}` (posters at `w92`/`w342`, backdrops at `w1280`, cast photos at `w185`) through `next/image` with `unoptimized: true`, since TMDB already serves fixed sizes. `remotePatterns` only allows `https://image.tmdb.org/t/p/**`.

TMDB behaviour the design depends on, verified with `npm run spike` on 2026-10-21:

| Behaviour | Result | Relied on by |
| --- | --- | --- |
| Appending up to 20 `season/N` items | All 20 returned (The Simpsons: 441 episodes in 1 call) | `importShow` |
| Appending 21 items | The **whole request fails** with HTTP 400 | `getShow` refuses more than 20 before sending |
| Appending seasons that don't exist | Silently left out, HTTP 200 | speculative `season/1..20` in import, `latest+1` in sync |
| `seasons` list includes season 0 | Yes | filtered out with `n > 0` |

Call budget per operation:

| Operation | TMDB calls |
| --- | --- |
| Search | 1 per distinct normalised query per hour (0 if the query is under 2 characters) |
| Add movie | 0 |
| Add show | 1 + ⌈(seasons not in 1–20) / 20⌉ |
| Daily sync | per show: 1, plus 1 if more than one new season appeared; ended/canceled shows: 0, except once every 30 days. Plus 1 per watchlisted movie without details, once per movie |
| Import | per show in the file not already on the watchlist: the same as adding it. Movies: 0 (their details come with the next sync) |
| Opening a show page | 1 the first time for each show (its cast), 0 afterwards |
| Opening a movie page | 1 if the sync hasn't fetched its details yet, 0 afterwards |
| Rendering any other page | 0 |

## Rendering and client-side state

- **Cache Components and Partial Prefetching** are on (`next.config.ts`). Every page puts its data-dependent parts in `<Suspense>`. The `Nav` tab bar calls `usePathname()`, which on the dynamic `/tv/[showId]` route is runtime data. It's therefore wrapped in `<Suspense fallback={<NavLinks />}>`, which shows the same links without the active highlight.
- **Hidden routes stay mounted.** With Cache Components, Next keeps recently visited routes mounted but hidden (React `<Activity>`), so client state survives navigation. This broke `SearchBox` once: after visiting a show and coming back, the input still held the old query. The fix is that `SearchBox` follows the server-provided `?q=` whenever it changes *and the input isn't focused*. The focus check stops it from overwriting text you're still typing while an earlier search result arrives.
- **After a mutation**, Server Actions call `refresh()` (from `next/cache`) to re-render the current route with fresh database reads. Nothing is cached, so no tags need invalidating.
- **Pending state:** `SubmitButton` and `RemoveButton` use `useFormStatus` to disable themselves while their action runs. `WatchedCheckbox` (episodes and movie cards) is a plain submit button rendered on the server, with no pending state, and so are the five buttons of `StarRating`. The movie page header uses a `SubmitButton` with `aria-pressed` instead.
- **Remove confirmation:** `RemoveButton` is a `type="button"` trash icon (on movie cards) or, with `labelled`, a low-key "Remove from watchlist" text button at the bottom of the movie and show pages, that opens a native `<dialog>` (`showModal()`) placed inside the action's form; only the dialog's **Remove** button submits. A click before hydration therefore does nothing rather than removing without confirmation. The dialog is styled with `dark:` classes so it follows the app theme, which `window.confirm` wouldn't.
- **TMDB links:** the movie page header, the show page header and each episode row link to themoviedb.org (in the headers it's a chip-sized `TMDB ↗` link next to the rating chip, `chipLinkClass`; the home banner keeps the larger `heroLinkClass` button) (`tmdbMovieUrl`, `tmdbShowUrl`, `tmdbEpisodeUrl` in `lib/tmdb.ts`), opening in a new tab. Episode links are built from the stored season and number, so they can point at the wrong episode if TMDB renumbers a show before the next sync.
- **Theme:** Tailwind's `dark:` variant follows a `.dark` class on `<html>` (`@custom-variant` in `globals.css`), not the media query. An inline `<head>` script (`themeScript` in `components/theme.ts`) adds the class before the first paint if `localStorage.theme` is `"dark"`, or if it's unset and the OS prefers dark; `<html>` has `suppressHydrationWarning` for that reason. `ThemeToggle` flips the class and saves the choice, and re-applies it in `useLayoutEffect` because React resets `<html>` attributes on Strict Mode's dev remount. Its icon and label switch through `dark:` classes, so it has no React state. The choice lives in `localStorage` rather than a cookie because reading a cookie in the root layout would stop pages being prerendered.
- **Star rating** (`components/star-rating.tsx`, movie page header): five forms, each bound to the action with that star's value (the star is an SVG in an `h-9` button, the height of the large `SubmitButton`, so it centres beside it; a `★` text glyph sat off-centre), or `null` for the current star so clicking it again clears the rating. Filled stars use `text-accent`, so they follow every palette. Hovering lights the stars up to the pointer without JavaScript: the DOM runs 5 → 1 inside `flex-row-reverse`, the group's hover dims every star, and `hover:`/`peer-hover:` (with `!important`, so they win over the dimming) light the hovered star and the lower stars, which are its later siblings. Each button has an `aria-label` ("Rate 4 out of 5", or "Clear your rating" on the current one) and `aria-pressed`.
- **Colour palettes:** independent of light/dark. The same inline script sets `data-palette` on `<html>` from `localStorage.palette` if it names a known palette (`PALETTES` in `components/theme.ts`); "default" is stored as no key and no attribute. `PaletteSelect` is a native, uncontrolled `<select>` in the header: the server renders "Default", and `useLayoutEffect` puts the stored choice into it through a ref, so it has no React state and no hydration mismatch. `applyStoredTheme` (shared in `theme.ts`) re-applies both the class and the attribute after Strict Mode's remount. Below `sm` the select's text is transparent and a palette icon sits over it, and the "Nightjar" name next to the logo is visually hidden (`sr-only sm:not-sr-only`, so the home link keeps its name), so the header fits down to 360 px.
- **Colours** are CSS variables in `globals.css` (`--surface`, `--line`, `--muted`, `--accent`…) holding the neutral zinc palette, redefined under `.dark`, under `[data-palette="…"]` and under `[data-palette="…"].dark` for each other palette, and exposed to Tailwind through `@theme inline` (`bg-surface`, `border-line`, `text-muted`, `bg-accent`). A palette changes only these variables, never markup. `accent` is dark in light mode and light in dark mode in every palette, with `text-background` on top, so it has to contrast with `--background` both ways; every palette's foreground, muted and accent pairs meet WCAG AA (4.5:1). The red error text and remove button stay red in every palette. Markup uses these tokens instead of `zinc-*`/`dark:` pairs. There are no gradients.
- **Hero banners** (home, movie and show pages, `components/hero.tsx`) show the backdrop under a translucent surface layer so text stays readable in both themes. Without a backdrop they fall back to the poster, enlarged and blurred. The home banner picks its item with `Math.random()`, which Cache Components allows because it runs after `await connection()` inside `<Suspense>`; it therefore changes on every render, including the `refresh()` after a mark action on home.
- **Log out** sits at the bottom left, on the same line as the TMDB credit and before it (the footer is a wrapping flex row), in its own `<Suspense>` (`LogOut` in `layout.tsx`): it calls `connection()`, then renders only if a password is set and the cookie is valid, so it's hidden on `/login` and when auth is off. It's a form button styled as a text link, not a `<Link>`, so a prefetch can never sign you out.
- **App version** follows Log out in the footer, on every page including `/login` and with auth off. `package.json`'s `version` is the only place it's set: `lib/version.ts` imports it, so it's bundled at build time and the rest of `package.json` never reaches the browser. Release tags (`v*.*.*`, which publish the Docker image) should be made from the same value, e.g. with `npm version`.
- **The Top 5 row** (`components/top-picks.tsx`) is plain CSS (`overflow-x-auto` with scroll snapping) rather than a carousel. `topRated` (`lib/ratings.ts`) sorts by rating, drops unrated items and keeps ties in their watchlist order. `topLists` builds "Top 5 All Time" plus one list per decade (a movie's release year, a show's first air year) with at least five candidates that can appear in a Top 5 (rated, and for shows with a released episode left), oldest decade first; items without a year are only in All Time. Decades before 2000 are labelled with two digits ("80s") and later ones with four ("2010s"), so 1920s and 2020s can't clash. `TopPicks` renders every row on the server and picks one at random (after `connection()`, like the home banner); `TopPicksSwitcher` is the only client part: with more than one list the section heading itself is a native `<select>` (so it reads as something to change), with `useState` starting from the server's pick so there's no hydration mismatch, and only the selected row mounted. A choice the user made survives a `refresh()`; if its decade no longer qualifies, the server's new pick is shown. When only All Time exists the heading is plain text. The `Rating` component's screen-reader label is absolutely positioned, so the component is `relative`: without that, the label escapes the row's scroll container and makes the whole page scroll sideways.

## Performance decisions

- **Synchronous SQLite in-process.** Reads cost microseconds and need no connection pool. One connection is kept on `globalThis` so dev reloads reuse it.
- **One SQL statement per list.** `SHOW_PROGRESS_SQL` computes released and watched counts, the next episode (`row_number() OVER (PARTITION BY show_id ORDER BY season, number)`) and the activity key for all shows at once. It's shared by the list and the detail page.
- **Only one season of episodes per page.** Measured on The Simpsons (804 released episodes) with the dev server: rendering every season produced 3.2 MB of HTML in about 0.9 s, because each row carries two forms with bound action arguments. Rendering one season brought that to 104 KB in about 0.07 s.
- **Search:** a 400 ms debounce, a 2-character minimum, the per-process cache and a 10-result cap. TMDB is never queried per result.
- **Posters:** fixed TMDB sizes with no Next image optimisation. The first 6 posters in each grid use `loading="eager"` (Next flagged one as the largest element on the page); the rest are lazy.
- **Indexes** cover the hot paths: episodes by `(show_id, season, number)`, and watch events by `(user_id, episode_id)` and `(user_id, movie_id)`.

## Failure handling and edge cases

**TMDB failures**

- **Search failures** (missing token, 401, network errors, exhausted 429 retries) are caught in `SearchResults` and shown inline as *"Search failed: …"*. The watchlist below still renders.
- **`addShow` failures** propagate to `app/error.tsx` ("Something went wrong", with a hint about TMDB and `TMDB_TOKEN`, and **Try again**). In production builds Next hides the error message from the client. There's no inline error for this case. The error page itself hasn't been exercised in the browser.
- **A sync failure for one show** is logged (`[sync] show <tmdbId> failed: …`), and the run continues with the next show.
- **If every show in a run fails** (e.g. offline), `last_sync_at` isn't updated. The check stays due and retries on the next hourly tick. A run with zero shows still counts as successful.
- **A show that always fails** (e.g. deleted on TMDB, so 404) is retried and logged every day, but never blocks the others.

**Concurrency**

- `sync_lock` lives in the database, so it also guards against a second server process (e.g. `next dev` and `next start` on the same file). A lock older than 1 hour is treated as left by a crashed run and taken over. A process killed mid-sync therefore blocks syncing for up to an hour.
- Server Actions are dispatched one at a time by the client, and `better-sqlite3` calls are synchronous, so there are no in-process write races.

**Data edge cases**

- **Missing or empty air dates** are stored as `NULL` and never count as released. They appear once TMDB provides a date and a later sync stores it.
- **Episodes removed upstream** stay in the database (invariant 4) and keep counting towards released and watched totals. Totals can drift slightly above TMDB's for shows that TMDB has reorganised.
- **Corrections to older seasons aren't picked up by the daily sync**, which only fetches the latest stored season and the next one. Re-adding a show (remove, then add) re-imports every season.
- **Unusual season numbers** (e.g. `2024`) are handled by the import's "missing seasons" pass. The sync works from `max(season)`, so a later season with a *lower* number than the highest stored one would be missed.
- **A show with zero released episodes** (premiered according to TMDB but with no episodes listed yet) appears under *To watch* with "No episodes released yet" and no next-episode button.
- **Search eligibility** uses the first-air date for TV and the release date for movies. A movie with no release date on TMDB can't be found.
- **Language changes** (`TMDB_LANGUAGE`) don't rewrite stored data. Shows pick up the new language when they're next synced (running shows) or re-added. Movies keep the title from the search result they were added from and the details from the first time their page was opened, and the search cache keeps old-language results for up to an hour.
- **The search cache is per process**, lost on restart and not shared between a dev and a production server.
- **The not-found page returns HTTP 200** on `/tv/[showId]` and `/movies/[movieId]`, because `notFound()` runs inside a Suspense boundary after streaming has started. The UI is correct; only the status code differs.
- **Date boundaries** follow the server machine's time zone, because `localToday()` uses the server's local date.

**UI limitations**

- "Up to here" is only visible on hover or keyboard focus, so it can't be reached by touch.
- Removing a show is only possible from its show page, not from the list card.

## Security considerations

- **Optional single password, no users.** See [Authentication](#authentication). Without `NIGHTJAR_PASSWORD`, network reachability is the only protection: `npm run dev` and `npm start` bind to `127.0.0.1` (`-H 127.0.0.1` in `package.json`). Passing `-- -H 0.0.0.0`, or running `next dev`/`next start` without the scripts (Next's default is `0.0.0.0`), lets anyone on the network read and change the data. The Docker image always listens on `0.0.0.0` inside the container (`HOSTNAME=0.0.0.0`), so there the `-p` port mapping decides who can reach it. Either way every request acts as user 1.
- **Server Actions are public POST endpoints.** Every action validates argument types and ranges (`assertId`, `assertBoolean`, `assertTitle` ≤ 500 characters, `assertYear` 1800–3000, `assertImagePath` matching `^/[\w.-]{1,200}$`). Malformed input throws before reaching the database.
- **Movie details come from the client.** `addMovie` accepts title, year and poster path from the bound form data rather than re-fetching from TMDB. That's what makes adding free, but a crafted request could save a wrong title or poster for a TMDB id. The values are type- and shape-checked, rendered as text by React, and the poster path can only point at `image.tmdb.org/t/p/…`. For a single-user local tool, the 0-call add was judged worth it.
- **Uploads:** `importData` is the only action that takes a file. Next's `serverActions.bodySizeLimit` is raised to 6 MB for it (`next.config.ts`; the default is 1 MB), the action refuses files over 5 MB, and `importCsv` refuses more than 100,000 rows and validates every field before writing. Titles are written to the CSV as they are, so a spreadsheet could read one that starts with `=` as a formula; they come from TMDB, and escaping them would break the round trip.
- **SQL injection:** all values are bound parameters. The only SQL assembled at runtime is `scopeFilter` (fixed fragments chosen by a typed `kind`) and the constant `FINISHED_RECHECK_DAYS`.
- **Secrets:** `TMDB_TOKEN` is only read on the server and isn't prefixed `NEXT_PUBLIC_`, so it never reaches the browser bundle. `.env*` files are gitignored except `.env.example`.
- **Outbound requests** go only to `api.themoviedb.org` (from the server) and `image.tmdb.org` (from the browser). External links use `rel="noreferrer"`.

## Authentication

One shared password from `NIGHTJAR_PASSWORD`, with no accounts and no stored sessions. If the variable is unset or empty, `configuredPassword()` returns `null` and every check below passes, so the app behaves exactly as before.

- **Session cookie** `nightjar_session`: `<expiry ms>.<HMAC-SHA256(key = password, "nightjar-session:<expiry>")>` in base64url. It's `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 30 days (`SESSION_MAX_AGE`), and `Secure` when the login request's `x-forwarded-proto` is `https`. A cookie can't be marked `Secure` unconditionally, because plain-HTTP use on `127.0.0.1` or a LAN would then never get one. The session isn't extended on use.
- **Nothing is stored**: a valid signature and a future expiry are the whole check. Changing the password invalidates every cookie, which is the only way to revoke a session before it expires. The cookie never contains the password.
- **Comparisons are constant-time**: `checkPassword` compares SHA-256 digests with `timingSafeEqual`, so the length of a guess doesn't show in the timing. Signatures are compared the same way.
- **Brute force**: a wrong password waits 1 s (`FAILED_LOGIN_DELAY_MS`) before redirecting back. There's no lockout or per-IP counter, since those would need state and can't see client IPs reliably behind a reverse proxy. A long random password is the real defence.
- **`proxy.ts`** runs on every request except `_next/*`, `__nextjs*`, `icon.png` and `favicon.ico` (the login page needs those), and lets `/login` through. Signed-out `GET`/`HEAD` requests, including client-side RSC navigations and prefetches, are redirected with `307` to `/login?next=<path and query>` (without `_rsc`). Anything else, i.e. a Server Action, gets `401 Not signed in`; in the UI that surfaces through `error.tsx`, which can only happen if the 30 days run out while a page is open.
- **`?next=`** goes through `safeNextPath`, which only allows paths starting with a single `/` (not `//` or `/\`), so the login page can't be used as an open redirect.
- **The Server Actions check again** (invariant 12). `app/session.ts` holds `isSignedIn`/`assertSignedIn`, outside any `"use server"` file so they don't become callable actions themselves. `lib/auth.ts` has no Next.js imports, like the rest of `lib`.
- **CSRF** is handled by Next, which aborts a Server Action whose `Origin` doesn't match `Host` (or `X-Forwarded-Host`), and `SameSite=Lax` keeps the cookie off cross-site POSTs. A reverse proxy must therefore pass the original `Host` on, or every action fails.
- **No password management in the UI**: to change it, edit the variable and restart.

## Scalability constraints

Nightjar is sized for one person and one machine, and the constraints are deliberate:

- **One process, one SQLite file.** There's no support for multiple app instances: the search cache isn't shared, and only the sync lock coordinates processes.
- **Sequential sync** at roughly one TMDB request per running show per day. A few hundred shows still take seconds to minutes and stay far below TMDB's limits. "Check now" blocks its button until the whole run finishes.
- **Not compatible with serverless or edge hosting:** it needs a persistent filesystem, a long-running process for `setInterval`, and native `better-sqlite3`.
- **Multi-user would need more than auth:**
  - `DEFAULT_USER_ID` is hard-coded in every action and page.
  - `showsToSync` and `last_sync_at` are global.
  - The catalog tables are already shared across users by design.

## Testing

`npm test` runs 105 Vitest tests in 16 files, all on an in-memory database (`openDb(":memory:")`), with a fake `TmdbClient` or `fetch` injected wherever TMDB is involved, so no network is needed.

| File | Covers |
| --- | --- |
| `auth.test.ts` (5) | auth off when `NIGHTJAR_PASSWORD` is unset or empty, exact password match, token expiry, tokens rejected after a password change or when tampered with or malformed, `safeNextPath` |
| `db.test.ts` (6) | schema and user seeding, re-running migrations is a no-op, creating and reopening the file, WAL, foreign keys, the `watch_events` and `user_ratings` CHECKs |
| `csv.test.ts` (4) | quoting only when needed, round trip of commas, quotes and line breaks, LF endings, byte-order mark, blank lines, unterminated quotes |
| `export.test.ts` (3) | header-only file, movie/show/episode rows with their timestamps, removed titles and other users left out |
| `import.test.ts` (7) | round trip into an empty instance (same export, list order and progress; 1 call per show), second import is a no-op with no calls, merge keeps existing dates and details, shows already on the watchlist aren't re-fetched, season/number fallback and unmatched episodes, a failing show doesn't stop the rest, malformed files rejected with the row number before any write |
| `dates.test.ts` (3) | local date format, year extraction, the release rule including empty and `NULL` dates |
| `tmdb.test.ts` (12) | auth header, language and params, 429 retry (`Retry-After`, limit), 401 message, missing token, season appending (20-item split, over-20 guard), movie details with credits in one call, show cast from `aggregate_credits`, image URLs, TMDB page links |
| `search.test.ts` (9) | release filter, ratings (0 votes = none), 2-character minimum, cache ignoring case and spacing, TTL, cached results re-filtered by date, 10-result cap after filtering, TV mapping, separate movie and TV caches |
| `movies.test.ts` (11) | add order, re-add refreshing details, rating and backdrop, watched transitions, order by watch time, history kept on removal, membership ids, detail before and after details are saved, details kept on re-add, the user's rating in the detail, `moviesToFetch`, `null` when not watchlisted |
| `user-ratings.test.ts` (3) | save, replace and clear; kept after unwatching and removal; separate per user and between a movie and a show with the same id |
| `movie-details.test.ts` (3) | first visit fetches and saves everything (tagline, language, crew, cast photos, rating, backdrop) and later visits make no call; top-10 cast by billing, empty values as missing; a failed fetch stores nothing |
| `show-details.test.ts` (3) | first visit fetches and saves the cast (most episodes, most-played character) and later visits make no call; 10-actor cap; a failed fetch stores nothing |
| `shows.test.ts` (14) | specials skipped, renumbering kept on the same row, empty air dates, progress and next episode, Watched ↔ To watch including a new episode airing, zero-release shows, activity order, watchlist scoping, single and bulk marking (up-to across seasons, season, show), re-add restoring progress, detail grouping with stored info and cast, `null` when not watchlisted |
| `tv-import.test.ts` (3) | 1 call for ≤ 20 seasons, follow-ups for seasons beyond 20 or unusual numbers, details saved (backdrop, overview, genres, creators), result shows in the watchlist |
| `ratings.test.ts` (5) | Top 5 order (unrated dropped, ties kept in order), decade lists (threshold, unrated and yearless items, order), decade labels, rating format |
| `sync.test.ts` (14) | unchanged show costs 1 call with `[latest, latest+1]`, new episode or season, multi-season jump (second call), status, rating, backdrop and overview refresh, movies without details fetched once, `showsToSync` (30-day recheck, watchlist scoping), continuing past failures, all-fail not recorded, lock exclusion and release, stale-lock takeover, due calculation |

**Not automated:** components and pages, the Server Action wrappers, the export route handler, `proxy.ts`, the login page and actions, the scheduler and `instrumentation.ts`, and `error.tsx`. There's no end-to-end suite. Manual checks so far:

| Area (setup) | Checked | Not checked |
| --- | --- | --- |
| Core flows (dev, real TMDB) | search, add, every mark action, remove, season switching, **Check now**, not-found, bad-token search, startup sync, no sync during `next build` | mark buttons on `/` (same actions as the panels) |
| Links, checkboxes, remove dialog | TMDB links, watched checkboxes and the dialog render in both themes; the dialog opens and cancels | confirming a removal, except on the movie page |
| v0.2 restyle (dev) | dashboard, both panels with results, show and movie pages in both themes at 390 px with no horizontal scrolling | actions |
| Ratings backfill (copy of a real DB) | **Check now** fetched 6 shows and 52 movies (58 calls, about 12 s); Top 5 rows and card ratings on all three listings | — |
| Phase B (prod build, copy of a real DB) | startup sync after migration 4 (6 shows, 52 movies); home banner, show page (backdrop, About, cast in 1 call with photos) and movie page (all details, no TMDB call) in both themes at 390 px | actions |
| Movie page (prod build, copy of a real DB) | opening from a card; details stored on the first visit and served without TMDB afterwards (rejected token); inline error with a rejected token; prefetch doesn't fetch; Watched checkbox; removal through the dialog back to `/movies`; not-found for unknown ids; dark theme | — |
| Colour palettes (dev) | switching, kept across a reload with no flash, select shows the stored palette; Fiery dark (dashboard), Crimson light (show page), Princeton dark (movie page); no horizontal scrolling at 390 px on every page | every palette on every page |
| Decade Top 5 (prod build, seeded DB) | correct lists, labels and rows; random pick across reloads on `/` and `/movies` | switching with the dropdown, phone width |
| Export and import (prod build, copy of a real DB and an empty DB, `curl`, real TMDB) | export headers and file; import through the form's no-JavaScript POST (77 movies, 11 shows, 844 episodes in 3.5 s); re-export byte-identical; second import "Nothing new to import"; a non-Nightjar file shows its error; result messages; footer link | the page in a browser, with a password set |
| User ratings (dev, copy of a real DB, `curl`) | migration 2 applied on startup; stars only on a watched movie's page; TMDB chip next to the rating on movie and show pages; saving 4 stars and clearing them through the no-JavaScript form POST; generated hover CSS | the page in a browser (hover, both themes, 390 px); a forged `rateMovie` call for an unwatched movie |
| Password (prod build, empty DB, `curl`) | signed-out pages, RSC requests and query strings → `/login?next=…`; signed-out action POST → 401; login page assets load; wrong password → `?error=1` after ~1 s; right one sets the cookie (`Secure` only with `X-Forwarded-Proto: https`) and follows `next`; **Log out** shown and clears the cookie; forged cookie rejected; without a password everything is open, no **Log out** | signing in through a real browser |

## Maintenance notes

- **Next.js 16.4 differs from older versions** (Cache Components, `refresh()`, `retry` in `error.tsx`, Activity). `AGENTS.md` asks you to read the bundled docs in `node_modules/next/dist/docs/` before changing framework-level code.
- **After adding a route**, run `npx next typegen` (or start the dev server) before `tsc`. The `PageProps<"/route">` types are generated, and type-checking fails on unknown routes until they are.
- **Schema changes:** append a new string to `migrations` in `src/lib/schema.ts`. Existing databases apply it at the next `openDb`. Never edit an applied entry. Migration 1 is the full v0.2 schema, squashed from four earlier migrations once the only running instance had applied them all.
- **Version pins forced by Node 22.11:** `better-sqlite3@^12` (v13's prebuilt binary crashes with a segmentation fault on load), `vitest@^4` (v5 needs Node ≥ 22.12), and `vitest.config.mts` (Node 22.11 can't `require()` ES modules). Revisit them after upgrading Node.
- **Docker image:** the `Dockerfile` builds with `NIGHTJAR_STANDALONE=1`, which turns on `output: "standalone"` in `next.config.ts` (it's off otherwise because `next start` doesn't support it). Only `.next/standalone` and `.next/static` reach the runtime stage, so anything the server reads at runtime must be traced by Next. The `/* turbopackIgnore: true */` on `process.cwd()` in `db.ts` stops that trace from copying a local `data/nightjar.db` into the build. The image uses the current Node 22 release, not 22.11. Releases are published by pushing a `v*.*.*` tag (see the README).
- **npm quirk:** npm 11.4.2 crashed (`Cannot read properties of null (reading 'edgesOut')`) when *adding* Vitest. It was installed with `--legacy-peer-deps`, while a plain `npm install` from the lockfile works.
- **`npm run spike`** re-checks the TMDB behaviours in the table above. Run it if TMDB changes its API and imports or syncs start missing seasons.
- **The logo is served as-is.** `app/icon.png` is both the favicon (Next's `icon` file convention) and the header image, and with `images.unoptimized` on, browsers download the file at its full size. Keep it small.
- **Unused on purpose:** `shows.last_episode_tmdb_id` is written but never read (see [shows](#shows)). `posterUrl` accepts `w185`/`w500`, but only `w92` and `w342` are used.

## Non-goals

Deliberate non-goals, which shouldn't be added without revisiting the project's purpose: calendar views, "new since you last looked", unreleased or upcoming titles, where-to-stream data, reviews, recommendations and social features.

Planned work, backlog ideas and known issues are tracked in [ROADMAP.md](ROADMAP.md).
