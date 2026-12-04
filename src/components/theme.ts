export const THEME_KEY = "theme";
export const PALETTE_KEY = "palette";

/** Colour palettes, each with light and dark variants in globals.css. "default" sets no `data-palette`. */
export const PALETTES = [
  { id: "default", label: "Default" },
  { id: "fiery", label: "Fiery Palette" },
  { id: "crimson", label: "Crimson Hues" },
  { id: "princeton", label: "Princeton Red" },
] as const;

const PALETTE_IDS = JSON.stringify(PALETTES.filter((p) => p.id !== "default").map((p) => p.id));

/**
 * Inline <head> script, run before the first paint: adds `.dark` to <html> if dark was chosen,
 * or if nothing was chosen and the OS prefers dark, and sets `data-palette` to a stored, known
 * palette. Keep in sync with `applyStoredTheme`.
 */
export const themeScript = `try{var d=document.documentElement,t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))d.classList.add("dark");var p=localStorage.getItem("${PALETTE_KEY}");if(${PALETTE_IDS}.indexOf(p)>=0)d.dataset.palette=p}catch(e){}`;

/** Same rule as `themeScript`, for when React resets <html> (Strict Mode's dev remount). */
export function applyStoredTheme() {
  const root = document.documentElement;
  const stored = localStorage.getItem(THEME_KEY);
  const dark = stored === "dark" || (!stored && matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  applyPalette(storedPalette());
}

/** The stored palette id, or "default" if none or unknown. */
export function storedPalette(): string {
  const stored = localStorage.getItem(PALETTE_KEY);
  return PALETTES.some((p) => p.id === stored && p.id !== "default") ? stored! : "default";
}

export function applyPalette(id: string) {
  const root = document.documentElement;
  if (id === "default") delete root.dataset.palette;
  else root.dataset.palette = id;
}
