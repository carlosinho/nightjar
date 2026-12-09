import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server in .next/standalone for the Docker image. Only the Dockerfile sets this,
  // because `next start` (npm start) doesn't support standalone output.
  output: process.env.NIGHTJAR_STANDALONE === "1" ? "standalone" : undefined,
  cacheComponents: true,
  experimental: {
    // Room for an import upload (capped at 5 MB in app/data/actions.ts) plus multipart overhead.
    serverActions: { bodySizeLimit: "6mb" },
  },
  partialPrefetching: true,
  images: {
    // TMDB already serves posters at fixed sizes, so skip Next's optimizer.
    remotePatterns: [new URL("https://image.tmdb.org/t/p/**")],
    unoptimized: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
