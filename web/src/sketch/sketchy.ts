/* sketch helpers — pure functions only (components live in frames.tsx) */

export function quartiles(values: number[]): [number, number, number] {
  const nz = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1);
  return [q(0.25), q(0.5), q(0.75)];
}

export function levelOf(v: number, T: [number, number, number]): number {
  return v <= 0 ? 0 : v <= T[0] ? 1 : v <= T[1] ? 2 : v <= T[2] ? 3 : 4;
}

export function densityRow(hours: number[], T: [number, number, number]): string {
  return hours.map((v) => densityChar(levelOf(v, T))).join("");
}

const DENSITY = ["·", "░", "▒", "▓", "█"];
export function densityChar(level: number): string {
  return DENSITY[Math.max(0, Math.min(4, level))];
}

/** block-char sparkline: ▁▂▃▄▅▆▇█ */
const BLOCKS = "▁▂▃▄▅▆▇█";
export function sparkChars(values: number[]): string {
  const max = Math.max(...values, 1);
  return values.map((v) => BLOCKS[Math.round((Math.max(0, v) / max) * (BLOCKS.length - 1))]).join("");
}

/** hand-drawn style char bar (paper ink) */
export function charBar(v: number, max: number, width = 16): string {
  const n = Math.max(0, Math.min(width, Math.round((v / Math.max(1, max)) * width)));
  return "▓".repeat(n) + "░".repeat(width - n);
}

export function hoursFmt(minutes: number): string {
  if (!Number.isFinite(minutes)) return "—";
  if (minutes >= 6000) return `${(minutes / 60 / 1000).toFixed(1)}k h`;
  if (minutes >= 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes)} m`;
}

export function fmtClock(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Singapore" });
}
