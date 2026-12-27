/* sketch helpers — pure functions only (components live in frames.tsx) */

export function quartiles(values: number[]): [number, number, number] {
  const nz = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1);
  return [q(0.25), q(0.5), q(0.75)];
}

export function levelOf(v: number, T: [number, number, number]): number {
  return v <= 0 ? 0 : v <= T[0] ? 1 : v <= T[1] ? 2 : v <= T[2] ? 3 : 4;
}

/** opacity ramp for heat cells: level 0 = faint base, 4 = near-solid ink */
export function cellOpacity(level: number): number {
  return level === 0 ? 0.14 : 0.3 + (level - 1) * 0.22;
}

export function hoursFmt(minutes: number): string {
  if (!Number.isFinite(minutes)) return "—";
  // k-format at >= 600h so a single column doesn't mix scales halfway
  if (minutes >= 36000) return `${(minutes / 60000).toFixed(1)}k h`;
  if (minutes >= 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes)} m`;
}

export function fmtClock(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Singapore" });
}

/** identity fallback: strip invisible chars, collapse raw steamids to #last4 */
export function dispName(name: string | null | undefined): string {
  const s = (name ?? "").replace(/[\p{C}\p{Z}]/gu, "").trim();
  if (!s) return "(unnamed)";
  if (/^\d{6,}$/.test(s)) return "#" + s.slice(-4);
  return s;
}

/** normalise a Steam title for LIVE matching: trim, lowercase, collapse
 *  whitespace, drop trademark/copyright ornaments — nothing else, so the
 *  match stays EXACT (equality, never fuzzy contains) */
export const normGame = (s: string): string =>
  s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[®™©]/g, "").trim();

/** crayon box: every game name hashes to a stable hue (golden-angle spread
 *  keeps similar names apart) — the same game draws with the same crayon
 *  everywhere on the desk: chips, heat cells, telegraph. Deterministic, so
 *  the assignment survives reloads without a server round-trip.
 *  `bright` is the dark-theme variant (higher lightness on night/pixel). */
export function crayon(game: string): { solid: string; bright: string; line: string } {
  let h = 0;
  for (let i = 0; i < game.length; i++) h = (h * 31 + game.charCodeAt(i)) >>> 0;
  const hue = Math.round((h * 137.508) % 360);
  return {
    solid: `hsl(${hue} 42% 42%)`,
    bright: `hsl(${hue} 45% 64%)`,
    line: `hsl(${hue} 42% 42% / 0.5)`,
  };
}