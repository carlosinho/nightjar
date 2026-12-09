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

Then open `http://YOUR_SERVER_IP:3000`.

- **Keep `NIGHTJAR_PASSWORD`.** `-p 3000:3000` makes the app reachable from your whole network, and without a password anyone who can reach the port can read and change your watchlist. To keep it reachable from this machine only, publish the port as `-p 127.0.0.1:3000:3000` instead.
- **Your data** is in the `nightjar-data` volume, at `/app/data/nightjar.db` inside the container. It survives restarts, updates and removing the container. Leave `NIGHTJAR_DB` unset so the database stays in the volume, and run only one container per volume (see [Deployment](#deployment)).
- **Other settings** from [Configuration](#configuration), such as `TMDB_LANGUAGE`, are passed the same way with `-e`. To keep secrets out of your shell history, put them in a file (`cp .env.example nightjar.env`) and use `--env-file nightjar.env` instead of the `-e` flags.
- **The server log**, including the daily `[sync]` lines, is in `docker logs -f nightjar`. `docker ps` shows the container as `healthy` once it answers requests.
- **On a VPS**, publish the port on `127.0.0.1` and put an HTTPS reverse proxy in front of it, exactly as described in [Deployment](#deployment). It must pass on the original `Host` header and send `X-Forwarded-Proto: https`.
- **Check your token** with `docker exec nightjar node -e "fetch('https://api.themoviedb.org/3/configuration',{headers:{Authorization:'Bearer '+process.env.TMDB_TOKEN}}).then(r=>console.log(r.status===200?'token OK':'TMDB said '+r.status))"`.

If port `3000` is already used on the server, change the host side of `-p`. For example, this maps host port `40172` to the container's internal port `3000`:

```bash
docker run -d \
  --name nightjar \
  --restart unless-stopped \
  -p 40172:3000 \
  -e TMDB_TOKEN='your-tmdb-api-read-access-token' \
  -e NIGHTJAR_PASSWORD='replace-this-with-a-real-password' \
  -v nightjar-data:/app/data \
  carlosinho/nightjar:latest
```

Then open `http://YOUR_SERVER_IP:40172`.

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
