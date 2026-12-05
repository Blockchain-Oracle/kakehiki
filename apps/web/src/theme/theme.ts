/** Light, dark or the system's choice; stored on this device only. */
export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "kakehiki-theme";

/**
 * Runs in <head> before first paint, so the page never flashes the wrong theme: reads the stored choice
 * (or the system's) and puts `dark` on <html>. Kept as a string because it runs before React loads.
 */
export const THEME_SCRIPT = `(()=>{try{var c=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var d=c==="dark"||((c===null||c==="system")&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;
