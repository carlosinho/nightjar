"use client";

import { useLayoutEffect } from "react";
import { THEME_KEY } from "./theme";

/** Same rule as `themeScript`, for when React resets <html> (Strict Mode's dev remount). */
function applyStoredTheme() {
  const stored = localStorage.getItem(THEME_KEY);
  const dark = stored === "dark" || (!stored && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/** Switches between light and dark and remembers the choice. The icon follows the `dark:` variant, so it needs no state. */
export function ThemeToggle() {
  useLayoutEffect(applyStoredTheme, []);

  function toggle() {
    const dark = document.documentElement.classList.toggle("dark");
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="rounded-md p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
    >
      <span className="dark:hidden">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-none stroke-current stroke-2">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
        <span className="sr-only">Switch to dark theme</span>
      </span>
      <span className="hidden dark:inline">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
        <span className="sr-only">Switch to light theme</span>
      </span>
    </button>
  );
}
