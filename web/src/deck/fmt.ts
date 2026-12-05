/* ------------------------------------------------------------------ *
 * Formatting helpers (pure functions; kept out of kit.tsx so Fast Refresh
 * only sees components there)
 * ------------------------------------------------------------------ */
import type { ReactNode } from "react";
import { createElement } from "react";

/* ---------------- DataTip store (rendered by <DataTip/> in kit.tsx) ---------------- */

type TipState = { x: number; y: number; below: boolean; accent?: string; content: ReactNode } | null;
let tip: TipState = null;
const tipSubs = new Set<() => void>();

export function showTip(e: { currentTarget: Element }, content: ReactNode, accent?: string): void {
  const r = e.currentTarget.getBoundingClientRect();
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  // keep the centered card (max-width 300 -> half 150) clear of both edges
  const cx = Math.min(Math.max(r.left + r.width / 2, 165), Math.max(vw - 165, 166));
  tip = { x: cx, y: r.top, below: r.top < 110, accent, content };
  tipSubs.forEach((fn) => fn());
}

export function hideTip(): void {
  if (tip) {
    tip = null;
    tipSubs.forEach((fn) => fn());
  }
}

export function subscribeTip(cb: () => void): () => void {
  tipSubs.add(cb);
  return () => {
    tipSubs.delete(cb);
  };
}

export function getTip(): TipState {
  return tip;
}

/** Plain-text convenience: "\n" splits lines, first line becomes the header.
 *  Uses createElement (not JSX) so this pure-helper file stays .ts. */
export function tipLines(s: string): ReactNode {
  const lines = s.split("\n");
  return createElement(
    "div",
    null,
    createElement("div", { className: "dt-hd" }, lines[0]),
    ...lines.slice(1).map((l, i) =>
      createElement("div", { className: "dt-row", key: i }, createElement("span", { className: "dt-game" }, l)),
    ),
  );
}

/* ---------------- confetti state (rendered by kit <ConfettiLayer/>) ---------------- */

type ConfP = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; w: number; h: number; color: string };
const CONF_COLORS = ["#3ddc97", "#7c8cff", "#f5b942", "#58b6ff", "#b38cff", "#ff6b7a"];
const confParts: ConfP[] = [];
const confCtxBox: { ctx: CanvasRenderingContext2D | null } = { ctx: null };

/** Throw a handful of rotating paper rects from (x, y) — case #046. */
export function burstConfetti(x: number, y: number, count = 22): void {
  for (let i = 0; i < count; i++) {
    confParts.push({
      x, y,
      vx: (Math.random() - 0.5) * 320,
      vy: -160 - Math.random() * 220,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 12,
      life: 1.1 + Math.random() * 0.5,
      w: 3 + Math.random() * 4,
      h: 5 + Math.random() * 5,
      color: CONF_COLORS[Math.floor(Math.random() * CONF_COLORS.length)],
    });
  }
  if (confParts.length > 320) confParts.splice(0, confParts.length - 320);
}

export function confBind(ctx: CanvasRenderingContext2D | null): void {
  confCtxBox.ctx = ctx;
}
export function confPartsAll(): ConfP[] {
  return confParts;
}
export function confClear(): void {
  confParts.length = 0;
  confCtxBox.ctx = null;
}
export function confCtxGet(): CanvasRenderingContext2D | null {
  return confCtxBox.ctx;
}

/* ---------------- TEXT MODE — phosphor terminal palette (global) ---------------- */

let txtMode = (() => {
  try {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("txt")) return true;
    return window.localStorage?.getItem("deck.txt") === "1";
  } catch {
    return false;
  }
})();
const txtSubs = new Set<() => void>();

export function getTextMode(): boolean {
  return txtMode;
}

export function toggleTextMode(): void {
  txtMode = !txtMode;
  try {
    localStorage.setItem("deck.txt", txtMode ? "1" : "0");
  } catch {
    /* private mode — toggle still works this session */
  }
  txtSubs.forEach((fn) => fn());
}

export function subscribeTxt(cb: () => void): () => void {
  txtSubs.add(cb);
  return () => {
    txtSubs.delete(cb);
  };
}

export function fmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 10000) return `${(v / 1000).toFixed(1)}k`;
  if (a >= 100) return `${Math.round(v)}`;
  return v.toFixed(1);
}

export function hours(h: number): string {
  if (!Number.isFinite(h)) return "—";
  if (h >= 1000) return `${(h / 1000).toFixed(2)}k h`;
  if (h >= 100) return `${Math.round(h)} h`;
  return `${h.toFixed(1)} h`; // (>=10 branch removed: it returned the same string)
}

export function minutes(m: number): string {
  if (!Number.isFinite(m) || m <= 0) return "—";
  if (m < 60) return `${Math.round(m)}m`;
  const h = Math.floor(m / 60);
  const mm = Math.round(m % 60);
  return mm ? `${h}h${mm}m` : `${h}h`;
}

export function ago(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "—";
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export function daysAgo(ts: number, now = Date.now()): string {
  if (!ts) return "never";
  const d = Math.floor((now - ts * 1000) / 86_400_000);
  if (d <= 0) return "today";
  if (d === 1) return "1d";
  if (d < 60) return `${d}d`;
  if (d < 365) return `${Math.floor(d / 30)}mo`;
  return `${(d / 365).toFixed(1)}y`;
}

export function clock(d = new Date()): string {
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Singapore" });
}

export function dateStr(d = new Date()): string {
  return d.toLocaleDateString("zh-CN", { weekday: "short", month: "2-digit", day: "2-digit", timeZone: "Asia/Singapore" });
}

export const WD_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

/* ---------------- pure data helpers (shared across panels) ---------------- */

/** Quartile thresholds [t1,t2,t3] of the NONZERO distribution — level-by-quartiles
 *  shading so one giant outlier doesn't flatten everything into one dim tone.
 *  NOTE: keep aligned with the inline copy in kit.tsx <Heat/> (kit is frozen). */
export function nonzeroQuartiles(values: number[]): [number, number, number] {
  const nz = values.filter((v) => v > 0).sort((a, b) => a - b);
  const qp = (p: number) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1);
  return [qp(0.25), qp(0.5), qp(0.75)];
}

/** DataTip dt-bar width (px): proportional to max, min 4px, no top clamp —
 *  the exact expression used by matrix/levels/countries/sweeps/coplay/day tips. */
export function tipBar(v: number, max: number): number {
  return Math.max(4, Math.round((v / max) * 46));
}

/** Clamped dt-bar width (4–46px) with non-finite/zero-max guards — the shared
 *  proportional bar for the social-panel tips. */
export function barW(v: number, max: number): number {
  if (!Number.isFinite(v) || !Number.isFinite(max) || max <= 0) return 4;
  return Math.max(4, Math.min(46, Math.round((v / max) * 46)));
}

/** Rounded percentage share (callers guarantee total > 0). */
export function pctOf(v: number, total: number): number {
  return Math.round((v / total) * 100);
}

/** Matrix-cell duration label: hours once ≥60, else the raw minute count
 *  (a number renders identically to its string form in JSX). */
export function compactMin(m: number): string | number {
  return m >= 60 ? `${Math.round(m / 60)}h` : m;
}

/* ---------------- frozen design tokens (pure data) ----------------
 * New css vars (--ease-out, --dur-1..3, --glass, --glow-*, --radius-lg,
 * --txt-hi…) are owned by the css layer; every reference keeps a fallback
 * so styles hold before/if a token lands. Inline animation is restricted
 * to transform/opacity + transition — no other animated properties. */

export type Tone = "indigo" | "mint" | "ice" | "amber" | "violet" | "coral";

export const EASE = "var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1))";
export const DUR1 = "var(--dur-1, 0.12s)";

/** Shared row hover/micro-transition (background only). */
export const ROW_T = { transition: `background ${DUR1} ${EASE}` } as const;

/** 1px hairline divider — use as <div style={HAIR}/> inside a flex column. */
export const HAIR = { height: 1, background: "var(--line)" } as const;

/** Uppercase micro section label; spread it and add local overrides. */
export const SECT = { fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em", color: "var(--txt-3)" } as const;

const GRADS: Record<Tone, readonly [string, string]> = {
  indigo: ["var(--indigo)", "var(--violet)"],
  mint: ["var(--mint)", "var(--ice)"],
  ice: ["var(--ice)", "var(--indigo)"],
  amber: ["var(--amber)", "var(--coral)"],
  coral: ["var(--coral)", "var(--amber)"],
  violet: ["var(--violet)", "var(--indigo)"],
};

/** Hero figure: 26px gradient-clipped number + uppercase label (+ dim sub).
 *  createElement keeps this file .ts; pure — no state, no side effects.
 *  The number span is keyed by its rendered value: when a poll changes it,
 *  React remounts the span and .hero-v replays its bloom (alive data). */
export function heroNum(value: ReactNode, label: string, tone: Tone = "indigo", sub?: ReactNode): ReactNode {
  const [a, b] = GRADS[tone];
  return createElement(
    "div",
    { style: { display: "flex", alignItems: "baseline", gap: 8, minWidth: 0, flexWrap: "wrap", rowGap: 2 } },
    createElement(
      "span",
      {
        key: typeof value === "string" || typeof value === "number" ? String(value) : undefined,
        className: "num hero-v",
        style: {
          fontSize: 26,
          fontWeight: 800,
          letterSpacing: "-0.03em",
          lineHeight: 1.05,
          backgroundImage: `linear-gradient(120deg, ${a} 15%, ${b} 85%)`,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          WebkitTextFillColor: "transparent",
          color: "transparent",
        },
      },
      value,
    ),
    createElement(
      "span",
      { style: { fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--txt-3)", whiteSpace: "nowrap" } },
      label,
    ),
    ...(sub === undefined
      ? []
      : [createElement("span", { className: "dim", style: { fontSize: 10, whiteSpace: "nowrap" } }, sub)]),
  );
}
