# Nightjar

Nightjar is a small, self-hosted watchlist for TV shows and movies. You search for a title, add it, and tick things off as you watch them. For TV shows it tracks every episode and checks once a day whether new ones have aired. It runs locally as a single Next.js process with a SQLite file, and gets all of its metadata and posters from [TMDB](https://www.themoviedb.org/).

## Why it exists

Existing trackers bundle social feeds, ratings, recommendations, calendars and streaming links around the one thing that matters here: *what have I watched, and what's next?* Nightjar is a proof of concept that does only that:

- Two separate panels, **TV shows** and **Movies**, because the two behave differently.
- Two states, **To watch** and **Watched**.
- Only **released** content. Unreleased movies, shows that haven't premiered and future episodes are never shown.
- New-episode detection limited to shows on your watchlist, with as few TMDB calls as possible.

Explicitly out of scope: calendars, "new since you last looked" views, where-to-stream information, rating titles yourself, reviews, recommendations and social features. TMDB's own user rating is shown on cards and picks the Top 5, nothing more.

## Features

### Dashboard (`/`)

- Everything still to watch in one place: a banner, a **Top 5** row, then TV shows, then movies, each grid in the same order as on its panel. Watched items stay on the panels.
- The banner features a random show or movie from your To watch list, different on every visit, over its backdrop, with its stored details: year, TMDB rating and overview, plus seasons and progress for shows, or running time and genres for movies (once fetched). It links to the item's page and to TMDB. Home never calls TMDB itself.
- **Top 5** is a horizontally scrolling, numbered row of the five highest-rated things to watch by TMDB user rating, shows and movies mixed. Shows count only if they have a released episode left to watch, and unrated titles are left out. The row is hidden when nothing qualifies. Besides **Top 5 All Time** there's a **Top 5 of the 80s**, **of the 2010s** and so on for every decade with at least five such titles (movies by release year, shows by the year they started). One of the lists is picked at random on every visit, and the heading itself is a dropdown to switch between them. The same applies to the Top 5 rows on the TV shows and Movies panels.
- Every card shows `SERIES · 2008` or `MOVIE · 1994` and the TMDB rating (`★ 8.4`).
- Movie cards keep their **Watched** checkbox; episodes are marked on the show page. Searching and removing happen on the panels, which the section headings link to.
- The **Nightjar** name and logo in the header link here.
- The sun/moon button in the header switches between light and dark. Until you pick one, the theme follows your OS setting; the choice is remembered in this browser.
- The colour theme dropdown next to it picks one of four palettes: **Default** (neutral greys), **Fiery Palette**, **Crimson Hues** and **Princeton Red**. Each has a light and a dark variant, so it combines with the sun/moon button. On narrow screens the dropdown shows as a palette icon and the header shows only the logo, without the name. The choice is remembered in this browser.

### Movies (`/movies`)

- Search TMDB by title. Results show `Title (Year)`, so *Street Fighter (1994)* and *Street Fighter (2026)* are easy to tell apart.
- Results include released movies only, at most 10. Titles already on your list show **Added** instead of an **Add** button.
- Adding a movie takes no extra TMDB call; it's saved from the search result, rating included. Movies added before ratings were stored (or that TMDB had no votes for) get theirs, and their page details, in the next daily sync.
- Above the watchlist, a **Top 5** row shows the five highest-rated movies still to watch.
- The watchlist is a poster grid split into **To watch** (most recently added first) and **Watched** (most recently watched first).
- Clicking a movie's poster or title opens its movie page.
- Each movie has a **Watched** checkbox and a trash-can button. Removing asks for confirmation first and keeps the watch history, so re-adding a movie brings it back as Watched.

### Movie page (`/movies/[movieId]`)

- Header with the movie's backdrop behind it, the poster, the TMDB rating, a **Mark watched** button (it reads **✓ Watched** once watched; click again to unmark), a **TMDB ↗** link to the movie on TMDB, and a trash-can button that removes the movie after a confirmation (keeping history) and returns you to `/movies`.
- Below it: the tagline, running time, original language and genres, the overview, the director(s) and writers, and the top 10 billed cast members with their photos and characters.
- The details are fetched from TMDB once (one call) and stored: by the daily sync after you add the movie, or when you first open the page if that comes sooner. Later visits work offline. If a fetch on opening fails, the page says so and tries again next time.

### TV shows (`/tv`)

- Search works the same way, showing `Name (First-air year)` for released shows only.
- Adding a show downloads all of its regular-season episodes. Specials (season 0) are ignored.
- The watchlist is a poster grid split into **To watch** and **Watched**. Neither status is set by hand:
  - A show is **Watched** when every released episode is marked watched.
  - It moves back to **To watch** automatically when a new episode airs.
- Above the watchlist, a **Top 5** row shows the five highest-rated shows with a released episode left to watch.
- Each card shows a **Next S2E04** badge and a progress bar on the poster, and `12 / 19 episodes` below it. Episodes are marked on the show page.
- The rating is refreshed whenever the show is synced.
- Both lists put the most recently *active* show first. Activity means you watched an episode, added the show, or a new episode aired.
- Above the list, a line says when new episodes were last checked, with a **Check now** button.

### Show page (`/tv/[showId]`)

- Header with the show's backdrop behind it, the poster, the TMDB rating, its TMDB status (e.g. *Returning Series*, *Ended*), a **TMDB ↗** link to the show on TMDB, progress, **Mark all watched / unwatched**, and a trash-can button that removes the show after a confirmation (keeping history) and returns you to `/tv`.
- **About**: tagline, genres, overview and creators, refreshed whenever the show is synced (no extra TMDB call).
- One season is expanded at a time:
  - By default it's the season with your next unwatched episode, or the latest season if you're caught up.
  - Every season has a card with its watched count, year and progress; clicking one opens that season below the cards (`?season=N`).
- The open season lists its released episodes with:
  - a checkbox to toggle each episode
  - the air date
  - a link icon to the episode's page on TMDB
  - **Up to here**, which marks every released episode up to and including that one, across earlier seasons too (shown on hover or keyboard focus)
  - **Mark season watched / unwatched**
- Titles of unwatched episodes are blurred until hovered, to avoid spoilers.
- **Cast** at the bottom: the 10 actors with the most episodes, with photos and the character each played most. It's fetched from TMDB the first time you open the show's page (one call) and stored; if that fails, the page says so and tries again next time.

### Daily new-episode check

While the server is running, it checks once an hour whether 24 hours have passed since the last successful check. It also checks at startup, so it catches up after the app has been closed.

A check makes about one TMDB call per running show on your watchlist. Ended and canceled shows are rechecked only every 30 days, in case they're revived, and movies are never rechecked. Results go to the server log:

```
[sync] checked 12 shows, 3 new episodes
[sync] show 1399 failed: TMDB 404 for /tv/1399
```

### Password (`/login`)

- Optional. When `NIGHTJAR_PASSWORD` is set, every page asks for that one password first and then takes you to the page you were going to. There are no user accounts.
- A browser that signs in stays signed in for 30 days. **Log out** at the bottom left of every page ends it sooner.
- A wrong password takes about a second to come back, to slow down guessing.
- Changing the password signs out every browser.
- Without `NIGHTJAR_PASSWORD` the app is open, as it was before.

## Tech stack

| Part | Choice |
| --- | --- |
| App framework | Next.js 16.4 (App Router, Server Components, Server Actions, Cache Components enabled) |
| UI | React 19, Tailwind CSS 4 |
| Database | SQLite through `better-sqlite3` v12, with raw SQL and no ORM |
| Data source | TMDB API v3, using a v4 read-access token |
| Tests | Vitest 4 |
| Language | TypeScript |

## Requirements

- Node.js 22. It's developed and tested on 22.11.0; see [Troubleshooting](#troubleshooting) for the version pins this forces.
- npm.
- A free TMDB account and its **API Read Access Token**, from [themoviedb.org → Settings → API](https://www.themoviedb.org/settings/api). Use the long "API Read Access Token", not the short "API Key".

## Setup

```sh
cp .env.example .env.local   # then paste your token into TMDB_TOKEN
npm install
npm run spike                # optional: checks your token and the TMDB behaviour the app relies on (about 6 calls)
```

## Configuration

Next.js loads variables from `.env.local` automatically. Variables already set in the shell take precedence over the file. In Docker, pass them to the container instead (see [Running with Docker](#running-with-docker)).

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `TMDB_TOKEN` | Yes, for search, adding shows and syncing | none | TMDB v4 API Read Access Token, sent as a `Bearer` header. It's read only on the server. |
| `TMDB_LANGUAGE` | No | `en-US` | Language for titles and episode names in every TMDB request. Changing it only affects data fetched afterwards (see [ARCHITECTURE.md](ARCHITECTURE.md#failure-handling-and-edge-cases)). |
| `NIGHTJAR_DB` | No | `<cwd>/data/nightjar.db` | Path to the SQLite file. The folder is created if missing. Relative paths resolve against the directory the server was started from. |
| `NIGHTJAR_PASSWORD` | No, but set it whenever others can reach the port | none (no password) | The one password for the whole app. Read at request time, so changing it needs only a restart, not a rebuild. Use a long random one if the app is on the internet. |

Without `TMDB_TOKEN`, everything already in the database still works. Search shows *"TMDB_TOKEN is not set. Add it to .env.local, or pass it to the container."*, and a token TMDB rejects shows *"TMDB rejected the API token. Check TMDB_TOKEN."*

## Running

Development, with hot reload:

```sh
npm run dev                      # http://127.0.0.1:3000
```

Production build, which is faster for everyday use:

```sh
npm run build
npm start                        # http://127.0.0.1:3000
```

> **Network exposure:** `npm run dev` and `npm start` listen on `127.0.0.1` only, so the app is reachable only from this machine. That matters because without `NIGHTJAR_PASSWORD` Nightjar has no login: anyone who can reach the port can read and change your watchlist. To use it from another device on your network, set `NIGHTJAR_PASSWORD` and run `npm start -- -H 0.0.0.0` (the later `-H` wins). Running `npx next dev` or `npx next start` directly bypasses the scripts and uses Next's default of `0.0.0.0`.

The daily check runs in both modes as long as the process stays up.

### Deployment

Nightjar is built to run on your own machine as one long-lived Node process. It isn't suitable for serverless hosting, for two reasons: the SQLite file needs a persistent disk, and the hourly scheduler needs a process that stays running. Only one server instance should use a given database file. To run it permanently, keep `npm start` running under whatever process supervisor you use, or run it in Docker (see [Running with Docker](#running-with-docker)). If the machine sleeps or the process stops, the startup check catches up.

**On a VPS**, to reach your watchlist from anywhere:

1. Set `NIGHTJAR_PASSWORD` to a long random password.
2. Keep Nightjar on `127.0.0.1` and put an HTTPS reverse proxy in front of it (Caddy, nginx…) that forwards to `127.0.0.1:3000`, passes the original `Host` header on (Server Actions are rejected when `Origin` and `Host` differ), and sends `X-Forwarded-Proto: https`. Caddy does all three by default.
3. Don't expose the port over plain HTTP. The password and the session cookie would travel unencrypted.

The session cookie is `HttpOnly` and `SameSite=Lax`, and it's marked `Secure` when the request arrived over HTTPS (`X-Forwarded-Proto: https`).

## Running with Docker

The quickest way to run Nightjar is the prebuilt image on Docker Hub, [`carlosinho/nightjar`](https://hub.docker.com/r/carlosinho/nightjar), for `linux/amd64` and `linux/arm64` (Raspberry Pi, Apple Silicon). You need Docker and a TMDB token (see [Requirements](#requirements)). Node.js isn't needed.

```bash
docker run -d \
  --name nightjar \
  --restart unless-stopped \
  -p 3000:3000 \
  -e TMDB_TOKEN='your-tmdb-api-read-access-token' \
  -e NIGHTJAR_PASSWORD='replace-this-with-a-real-password' \
  -v nightjar-data:/app/data \
  carlosinho/nightjar:latest
```

Then open `http://<your-machine>:3000`.

- **Keep `NIGHTJAR_PASSWORD`.** `-p 3000:3000` makes the app reachable from your whole network, and without a password anyone who can reach the port can read and change your watchlist. To keep it reachable from this machine only, publish the port as `-p 127.0.0.1:3000:3000` instead.
- **Your data** is in the `nightjar-data` volume, at `/app/data/nightjar.db` inside the container. It survives restarts, updates and removing the container. Leave `NIGHTJAR_DB` unset so the database stays in the volume, and run only one container per volume (see [Deployment](#deployment)).
- **Other settings** from [Configuration](#configuration), such as `TMDB_LANGUAGE`, are passed the same way with `-e`. To keep secrets out of your shell history, put them in a file (`cp .env.example nightjar.env`) and use `--env-file nightjar.env` instead of the `-e` flags.
- **The server log**, including the daily `[sync]` lines, is in `docker logs -f nightjar`. `docker ps` shows the container as `healthy` once it answers requests.
- **On a VPS**, publish the port on `127.0.0.1` and put an HTTPS reverse proxy in front of it, exactly as described in [Deployment](#deployment). It must pass on the original `Host` header and send `X-Forwarded-Proto: https`.
- **Check your token** with `docker exec nightjar node -e "fetch('https://api.themoviedb.org/3/configuration',{headers:{Authorization:'Bearer '+process.env.TMDB_TOKEN}}).then(r=>console.log(r.status===200?'token OK':'TMDB said '+r.status))"`.

**Updating** to the latest release keeps your data, because it lives in the volume. Schema migrations run on startup.

```bash
docker pull carlosinho/nightjar:latest
docker rm -f nightjar
# then run the same `docker run` command as above
```

To stay on one release instead, use a version tag such as `carlosinho/nightjar:0.1` or `:0.1.0`.

**Backups.** The image has no `sqlite3` CLI, so use `better-sqlite3`'s online backup, which is safe while the app is running, and then copy the file out:

```bash
docker exec nightjar node -e "new (require('better-sqlite3'))('data/nightjar.db').backup('data/nightjar-backup.db').then(() => console.log('done'))"
docker cp nightjar:/app/data/nightjar-backup.db ./nightjar-backup.db
```

To restore `nightjar-backup.db` from the current folder, stop the container, replace the database in the volume (removing the old `-wal` and `-shm` files with it), and start it again:

```bash
docker stop nightjar
docker run --rm -v nightjar-data:/app/data -v "$PWD":/backup --entrypoint sh carlosinho/nightjar:latest \
  -c 'rm -f data/nightjar.db-wal data/nightjar.db-shm && cp /backup/nightjar-backup.db data/nightjar.db'
docker start nightjar
```

**Start over** with `docker rm -f nightjar && docker volume rm nightjar-data`, which deletes all your data.

### Docker Compose

The same setup as a `compose.yaml`, with the settings in a `.env` file next to it (`TMDB_TOKEN=…` and `NIGHTJAR_PASSWORD=…`):

```yaml
services:
  nightjar:
    image: carlosinho/nightjar:latest
    restart: unless-stopped
    env_file: .env
    ports:
      - "3000:3000"
    volumes:
      - nightjar-data:/app/data

volumes:
  nightjar-data:
```

Start it with `docker compose up -d`, and update with `docker compose pull && docker compose up -d`.

### Building the image yourself

From a clone of the repository:

```bash
docker build -t nightjar .
```

Then use `nightjar` in place of `carlosinho/nightjar:latest` above. The [`Dockerfile`](Dockerfile) builds Next's standalone output (`NIGHTJAR_STANDALONE=1` switches it on in `next.config.ts`; `npm start` doesn't support it, so it's off otherwise) and copies only that into a slim Node 22 image.

### Publishing a release

Pushing a version tag publishes a new image. [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml) builds it for `linux/amd64` and `linux/arm64` and pushes it to Docker Hub as `latest`, `vX.Y.Z`, `X.Y.Z` and `X.Y`. Pushes to `main` publish nothing:

```bash
git tag v0.1.0
git push origin v0.1.0
```

The workflow needs two repository secrets: `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (a Docker Hub access token with read and write access).

## Data and backups

- Everything is in the SQLite file, `data/nightjar.db` by default, along with its `-wal` and `-shm` files (WAL mode). The `data/` folder is gitignored.
- **Back up** while the app is running with `sqlite3 data/nightjar.db ".backup nightjar-backup.db"`, or stop the server and copy all three files.
- **Start over** by stopping the server and deleting `data/nightjar.db*`. The schema is recreated on the next start.
- Movie and show details are cached copies of TMDB data. Your own data is the watchlist rows and the watch history.

## Routes and server actions

There is no REST or JSON API and there are no route handlers. Pages are server-rendered, and every change goes through a Next.js Server Action that re-renders the current page afterwards.

| Route | Purpose | Query parameters |
| --- | --- | --- |
| `/` | Dashboard: a random pick, Top 5, then TV shows and movies still to watch | none |
| `/login` | Password form. Only used when `NIGHTJAR_PASSWORD` is set; every other page redirects here until you sign in. | `next`: where to go after signing in; `error`: shows *"Wrong password."* |
| `/tv` | TV watchlist and TV search | `q`: search text |
| `/tv/[showId]` | One show's details and episodes. `showId` is Nightjar's internal show id, not the TMDB id. Unknown or removed shows render the not-found page. The first visit makes 1 TMDB call, for the cast. | `season`: which season to expand |
| `/movies` | Movie watchlist and movie search | `q`: search text |
| `/movies/[movieId]` | One movie's details. `movieId` is Nightjar's internal movie id. Unknown or removed movies render the not-found page. The first visit makes 1 TMDB call if the sync hasn't fetched the details yet. | none |

| Server Action | File | TMDB calls |
| --- | --- | --- |
| `addMovie`, `removeMovie`, `markMovieWatched` | `src/app/movies/actions.ts` | 0 |
| `addShow` | `src/app/tv/actions.ts` | 1 for shows with up to 20 seasons, plus 1 per further 20 |
| `removeShow`, `markEpisode`, `markUpTo`, `markSeason`, `markShow` | `src/app/tv/actions.ts` | 0 |
| `syncNow` (the **Check now** button) | `src/app/tv/actions.ts` | about 1 per show being checked, plus 1 per movie whose details haven't been fetched yet (once each) |
| `login`, `logout` | `src/app/login/actions.ts` | 0 |

Arguments and behaviour are documented in [ARCHITECTURE.md](ARCHITECTURE.md#routes-and-server-actions).

## Project structure

```
src/
  instrumentation.ts        starts the daily-check scheduler when the server boots
  proxy.ts                  sends signed-out requests to /login when NIGHTJAR_PASSWORD is set
  app/
    layout.tsx              header with logo + name (name hidden on narrow screens; links to /), TV shows / Movies tabs, colour theme dropdown, theme toggle, footer with TMDB attribution and Log out
    session.ts              reads the session cookie for Server Actions and the footer
    page.tsx                dashboard: to-watch shows and movies
    icon.png                logo, also used as the favicon
    error.tsx               error boundary ("Something went wrong" + Try again)
    not-found.tsx           not-found page
    login/page.tsx          password form
    login/actions.ts        login and logout Server Actions
    movies/page.tsx         movie search + watchlist
    movies/[movieId]/page.tsx  movie page with overview, genres, runtime and cast
    movies/actions.ts       movie Server Actions
    tv/page.tsx             TV search + watchlist + "Check now"
    tv/[showId]/page.tsx    show page with the episode checklist
    tv/actions.ts           TV Server Actions
  components/               nav tabs, theme toggle, colour theme dropdown, poster, show and movie grids, Top 5 row with its decade dropdown, hero banner with backdrop and breadcrumb (also used for the home banner), cast list, section heading, chip, debounced search box, search results, submit button, watched checkbox, remove button with confirmation dialog
  lib/
    db.ts, schema.ts        SQLite connection and append-only migrations
    tmdb.ts                 TMDB client
    search.ts               cached, filtered search
    movies.ts, shows.ts     watchlist and watched-state queries
    tv-import.ts            downloads a show with all its episodes
    movie-details.ts        fetches a movie's page details once
    show-details.ts         fetches a show's cast once
    ratings.ts              Top 5 and per-decade list selection, rating formatting
    sync.ts, scheduler.ts   daily new-episode check
    dates.ts, validate.ts   date helpers, Server Action argument checks
    auth.ts                 password check and signed session tokens
    *.test.ts               Vitest tests
scripts/tmdb-spike.mjs      one-off check of the TMDB behaviour the app relies on
Dockerfile                  Docker image (standalone build on Node 22)
.github/workflows/docker-publish.yml  builds and pushes the image to Docker Hub on v*.*.* tags
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on `127.0.0.1:3000` |
| `npm run build` | Production build |
| `npm start` | Production server on `127.0.0.1:3000`; needs `npm run build` first |
| `npm test` | Vitest suite (86 tests; in-memory SQLite and a fake TMDB, so no network needed) |
| `npm run lint` | ESLint |
| `npm run spike` | Calls TMDB with your token and prints what it returns for the requests the app depends on |

## Troubleshooting

- **The `better-sqlite3` import crashes the process with a segmentation fault:** `better-sqlite3` v13's bundled binary crashes on Node 22.11, which is why it's pinned to `^12`. Don't upgrade it unless you're also on a newer Node.
- **Vitest refuses to start, or `npm i vitest@5` fails:** Vitest 5 needs Node ≥ 22.12, so it's pinned to v4, and the config is `vitest.config.mts` because Node 22.11 can't `require()` ES modules.
- **Warning: "Next.js ignored package-lock.json in /Users/…":** a stray `package-lock.json` in a parent folder (here, your home directory) triggers this. It's harmless.
- **Typing in the search box does nothing:** this happened once on the very first `next dev` run, when the page never became interactive, and couldn't be reproduced. Restart `npm run dev`.
- **"Up to here" is missing:** it only appears when you hover over an episode row or focus it with the keyboard, so it can't be reached on touch screens.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Data and images are from [TMDB](https://www.themoviedb.org/), credited in the footer of every page.
