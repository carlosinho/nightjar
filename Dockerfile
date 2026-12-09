# Build stage: full dependencies plus a toolchain, in case better-sqlite3 has no
# prebuilt binary for the target platform and has to compile from source.
FROM node:22-bookworm-slim AS build
WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NIGHTJAR_STANDALONE=1
RUN npm run build

# Runtime stage: only Next's standalone output (server.js plus the traced node_modules).
FROM node:22-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# The SQLite database lives here (NIGHTJAR_DB defaults to <cwd>/data/nightjar.db).
RUN mkdir -p data && chown node:node data

USER node
EXPOSE 3000
VOLUME /app/data
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
