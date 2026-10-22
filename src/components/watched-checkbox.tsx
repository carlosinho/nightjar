import type { ReactNode } from "react";

/** Submit button drawn as a checkbox, for a form that toggles watched state. `children` is an optional visible label. */
export function WatchedCheckbox({ watched, label, children }: { watched: boolean; label: string; children?: ReactNode }) {
  return (
    <button
      type="submit"
      aria-label={label}
      aria-pressed={watched}
      className="group/checkbox flex items-center gap-2 text-xs text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs ${
          watched
            ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
            : "border-zinc-400 group-hover/checkbox:border-zinc-900 dark:group-hover/checkbox:border-zinc-100"
        }`}
      >
        {watched && "✓"}
      </span>
      {children}
    </button>
  );
}
