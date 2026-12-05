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
  const cx = Math.min(Math.max(r.left + r.width / 2, 120), Math.max(vw - 120, 121));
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
  if (h >= 10) return `${h.toFixed(1)} h`;
  return `${h.toFixed(1)} h`;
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
