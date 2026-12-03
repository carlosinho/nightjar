import type { ReactNode } from "react";

/** Submit button drawn as a checkbox, for a form that toggles watched state. `children` is an optional visible label. */
export function WatchedCheckbox({ watched, label, children }: { watched: boolean; label: string; children?: ReactNode }) {
  return (
    <button
      type="submit"
      aria-label={label}
      aria-pressed={watched}
      className="group/checkbox flex items-center gap-2 text-xs text-muted hover:text-foreground"
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
          watched
            ? "border-accent bg-accent text-background"
            : "border-muted/60 group-hover/checkbox:border-accent"
        }`}
      >
        {watched && "✓"}
      </span>
      {children}
    </button>
  );
}
