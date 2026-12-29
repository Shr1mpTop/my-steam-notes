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
let shownAt = 0;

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

/** when the current tip was shown — the TipLayer uses it to tell the tap
 *  that OPENED a flash from the outside tap that should dismiss it */
export function tipShownAt(): number {
  return shownAt;
}

export function showTip(x: number, y: number, lines: string[]): void {
  tip = { visible: true, x, y, lines };
  shownAt = Date.now();
  emit();
}

export function moveTip(x: number, y: number): void {
  if (!tip.visible) return;
  tip = { ...tip, x, y };
  emit();
}

export function hideTip(): void {
  if (!tip.visible) return;
  tip = { ...tip, visible: false };
  emit();
}

/** touch has no pointerleave — flash the tip LOCKED: it stays until a tap
 *  outside it, Esc or scroll (TipLayer listens for all three), so the only
 *  detail on screen never disappears after 2.4 s mid-read */
export function flashTip(x: number, y: number, lines: string[]): void {
  showTip(x, y, lines);
}
