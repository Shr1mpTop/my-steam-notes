/* ── TEXT MODE store — phosphor CRT palette toggle (persisted) ── */

let txt = (() => {
  try {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("txt")) return true;
    return window.localStorage?.getItem("sketch.txt") === "1";
  } catch {
    return false;
  }
})();
const subs = new Set<() => void>();

export function getTextMode(): boolean {
  return txt;
}

export function toggleTextMode(): void {
  const was = txt;
  txt = !txt;
  try {
    localStorage.setItem("sketch.txt", txt ? "1" : "0");
  } catch {
    /* private mode — session-only */
  }
  // CRT tube power-off morph: leaving txt-mode sets a transient `txt-off`
  // class that drives the html::before overlay animation in theme.css.
  // (entering txt-mode needs no hook — the class-add itself starts the
  // power-on animation; removing txt-off afterwards idles the overlay.)
  if (was && typeof document !== "undefined") {
    const root = document.documentElement;
    root.classList.remove("txt-off"); // restart cleanly on rapid re-toggle
    void root.offsetWidth; // force reflow so the animation replays
    root.classList.add("txt-off");
    window.setTimeout(() => root.classList.remove("txt-off"), 820);
  }
  subs.forEach((fn) => fn());
}

export function subscribeTxt(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}
