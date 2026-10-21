export const THEME_KEY = "theme";

/**
 * Inline <head> script: adds `.dark` to <html> before the first paint if dark was chosen,
 * or if nothing was chosen and the OS prefers dark. Keep in sync with `applyStoredTheme`.
 */
export const themeScript = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
