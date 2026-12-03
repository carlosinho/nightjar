import type { ReactNode } from "react";

/** Small rounded label, e.g. "Series", "2008", "5 seasons". */
export function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md border border-line bg-surface/70 px-2 py-0.5 text-xs font-medium backdrop-blur">
      {children}
    </span>
  );
}
