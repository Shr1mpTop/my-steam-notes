/* ────────────────────────────────────────────────────────────
 * Ink confetti — sketch-style paper drops. A self-contained
 * canvas layer appended to <body>; inkBurst(x, y) throws a
 * handful of small ink+paper rects with gravity. Cheap: rAF
 * stops while no particles are alive.
 * ──────────────────────────────────────────────────────────── */

type P = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; w: number; h: number; color: string };
const parts: P[] = [];
const COLORS = ["#21201c", "#0a9d55", "#a8741a", "#3d55cc", "#cc4538"];
let raf = 0;
let last = 0;
let cv: HTMLCanvasElement | null = null;
let cw = 0;
let ch = 0;
let ctx: CanvasRenderingContext2D | null = null;

function tick(t: number): void {
  raf = requestAnimationFrame(tick);
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
  last = t;
  if (!ctx) return;
  ctx.clearRect(0, 0, cw, ch);
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0 || p.y > ch + 30) {
      parts.splice(i, 1);
      continue;
    }
    p.vy += 820 * dt; // gravity
    p.vx *= 1 - 0.8 * dt; // drag
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life * 1.4);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  if (parts.length === 0) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
}

export function attachInkConfetti(): void {
  if (cv) return;
  cv = document.createElement("canvas");
  cv.className = "ink-confetti";
  document.body.appendChild(cv);
  const ctx2 = cv.getContext("2d");
  if (!ctx2) {
    cv.remove();
    cv = null;
    return;
  }
  ctx = ctx2;
  const resize = () => {
    cw = window.innerWidth;
    ch = window.innerHeight;
    if (cv) {
      cv.width = cw;
      cv.height = ch;
    }
  };
  resize();
  window.addEventListener("resize", resize);
  const onVis = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };
  document.addEventListener("visibilitychange", onVis);
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}

export function inkBurst(x: number, y: number, count = 16): void {
  attachInkConfetti();
  for (let i = 0; i < count; i++) {
    parts.push({
      x: x + (Math.random() - 0.5) * 30,
      y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 300,
      vy: -140 - Math.random() * 200,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 10,
      life: 1 + Math.random() * 0.6,
      w: 3 + Math.random() * 3,
      h: 5 + Math.random() * 5,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    });
  }
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}
