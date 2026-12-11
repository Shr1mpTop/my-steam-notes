/* ── Theme store — paper / CRT phosphor / forest / pixel dungeon ──
   One source of truth: persisted in localStorage, mirrored onto
   <html data-theme="…"> for CSS, broadcast as `sketch-theme` CustomEvent
   for the three.js stage (its materials flip per theme). */

export type ThemeName = "paper" | "txt" | "forest" | "night" | "pixel";
export const THEMES: readonly ThemeName[] = ["paper", "txt", "forest", "night", "pixel"];
export const THEME_LABEL: Record<ThemeName, string> = { paper: "纸面", txt: "磷光", forest: "森林", night: "夜林", pixel: "像素" };

function initial(): ThemeName {
  try {
    if (typeof window === "undefined") return "paper";
    const q = new URLSearchParams(window.location.search).get("theme");
    if (q && THEMES.includes(q as ThemeName)) return q as ThemeName;
    // legacy: the old boolean CRT toggle migrates to the theme list
    if (window.localStorage?.getItem("sketch.txt") === "1") return "txt";
    const t = window.localStorage?.getItem("sketch.theme");
    if (t && THEMES.includes(t as ThemeName)) return t as ThemeName;
  } catch {
    /* private mode — session-only */
  }
  return "paper";
}

let theme: ThemeName = initial();
const subs = new Set<() => void>();

// mirror onto <html> before first React paint so a reload into forest/pixel
// never flashes the paper theme
if (typeof document !== "undefined") document.documentElement.dataset.theme = theme;

export function getTheme(): ThemeName {
  return theme;
}

export function setTheme(next: ThemeName): void {
  const was = theme;
  theme = next;
  try {
    localStorage.setItem("sketch.theme", next);
  } catch {
    /* private mode — session-only */
  }
  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.dataset.theme = next;
    // CRT tube power-off morph when leaving txt-mode: a transient `txt-off`
    // class drives the html::before overlay animation in theme.css
    if (was === "txt" && next !== "txt") {
      root.classList.remove("txt-off");
      void root.offsetWidth; // force reflow so the animation replays
      root.classList.add("txt-off");
      window.setTimeout(() => root.classList.remove("txt-off"), 820);
    }
    window.dispatchEvent(new CustomEvent("sketch-theme", { detail: next }));
  }
  subs.forEach((fn) => fn());
}

export function cycleTheme(): void {
  setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]);
}

export function subscribeTheme(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}
