import type { ReactNode } from "react";

/** Section title; `count` is shown muted after it, `action` on the right. */
export function SectionHeading({ children, count, action }: { children: ReactNode; count?: number; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <h2 className="text-lg font-semibold tracking-tight">
        {children} {count !== undefined && <span className="text-sm font-normal text-muted">({count})</span>}
      </h2>
      {action}
    </div>
  );
}
