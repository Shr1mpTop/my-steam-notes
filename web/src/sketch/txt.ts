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
  txt = !txt;
  try {
    localStorage.setItem("sketch.txt", txt ? "1" : "0");
  } catch {
    /* private mode — session-only */
  }
  subs.forEach((fn) => fn());
}

export function subscribeTxt(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}
