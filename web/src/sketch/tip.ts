/* sketch-native tooltip store — replaces sluggish native titles.
 * lines[0] renders as the heading, the rest as body rows. */

export interface TipState {
  visible: boolean;
  x: number;
  y: number;
  lines: string[];
}

let tip: TipState = { visible: false, x: 0, y: 0, lines: [] };
const subs = new Set<() => void>();
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function emit(): void {
  subs.forEach((fn) => fn());
}

export function subscribeTip(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

export function getTip(): TipState {
  return tip;
}

export function showTip(x: number, y: number, lines: string[]): void {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  tip = { visible: true, x, y, lines };
  emit();
}

export function moveTip(x: number, y: number): void {
  if (!tip.visible) return;
  tip = { ...tip, x, y };
  emit();
}

export function hideTip(): void {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (!tip.visible) return;
  tip = { ...tip, visible: false };
  emit();
}

/** touch has no pointerleave — flash the tip briefly */
export function flashTip(x: number, y: number, lines: string[], ms = 2400): void {
  showTip(x, y, lines);
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(hideTip, ms);
}
