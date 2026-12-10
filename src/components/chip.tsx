import type { ReactNode } from "react";

const chipClass =
  "inline-flex items-center rounded-md border border-line bg-surface/70 px-2 py-0.5 text-xs font-medium backdrop-blur";

/** Class for a link drawn as a chip, e.g. "TMDB ↗" beside the rating chip. */
export const chipLinkClass = `${chipClass} gap-1 transition hover:bg-surface-muted`;

/** Small rounded label, e.g. "Series", "2008", "5 seasons". */
export function Chip({ children }: { children: ReactNode }) {
  return <span className={chipClass}>{children}</span>;
}
