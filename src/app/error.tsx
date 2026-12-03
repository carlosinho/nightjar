"use client";

import { useEffect } from "react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="space-y-3">
      <h1 className="text-3xl font-bold tracking-tight">Something went wrong</h1>
      <p className="text-sm text-muted">
        If you were adding a show, TMDB may be unreachable. Check your connection and the TMDB_TOKEN in .env.local.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium hover:bg-surface-muted"
      >
        Try again
      </button>
    </section>
  );
}
