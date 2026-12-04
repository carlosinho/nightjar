"use client";

import { useLayoutEffect, useRef } from "react";
import { applyPalette, PALETTE_KEY, PALETTES, storedPalette } from "./theme";

/**
 * Picks the colour palette and remembers it. Uncontrolled: the server renders "Default" and the
 * stored choice is put in after mount, so there's no state and no hydration mismatch.
 * Below `sm` it shows only a palette icon (the select's text is transparent) so the header fits.
 */
export function PaletteSelect() {
  const ref = useRef<HTMLSelectElement>(null);

  useLayoutEffect(() => {
    if (ref.current) ref.current.value = storedPalette();
  }, []);

  function change(id: string) {
    applyPalette(id);
    if (id === "default") localStorage.removeItem(PALETTE_KEY);
    else localStorage.setItem(PALETTE_KEY, id);
  }

  return (
    <label className="relative text-muted hover:text-foreground">
      <span className="sr-only">Colour theme</span>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute left-2 top-2 size-4 fill-none stroke-current stroke-2 sm:hidden"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
        <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
        <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
        <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
        <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
      </svg>
      <select
        ref={ref}
        defaultValue="default"
        onChange={(e) => change(e.target.value)}
        className="block size-8 cursor-pointer appearance-none rounded-lg bg-transparent text-sm text-transparent hover:bg-surface-muted sm:h-auto sm:w-auto sm:appearance-auto sm:border sm:border-line sm:bg-surface sm:px-2 sm:py-1.5 sm:text-current sm:hover:bg-surface [&>option]:bg-surface [&>option]:text-foreground"
      >
        {PALETTES.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}
