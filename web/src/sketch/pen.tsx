/* ── ballpoint pen drawing system ──
 * 手绘圆珠笔风：蓝黑墨线、可变笔压（线宽）、交叉排线、轻微手抖。
 * 每一笔都是手工路径——这里只提供画笔，画什么由肖像组件决定。 */

export const PEN = "#24466b"; // 圆珠笔蓝黑
export const PEN_DARK = "#16304d"; // 重压

interface Stroke {
  d: string;
  w?: number;   // 线宽（笔压）
  o?: number;   // 不透明度 0-1
}

/** 生成一笔：带轻微手抖的折线路径 */
function tremor(pts: [number, number][], amp = 0.7): string {
  // 相邻控制点做轻微偏移，模拟手腕不稳
  let d = `M ${pts[0][0] + amp * 0.4} ${pts[0][1] - amp * 0.3}`;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i];
    const dx = (i % 2 === 0 ? 1 : -1) * amp * (0.5 + (i * 7) % 5 / 10);
    const dy = amp * ((i * 5) % 4 / 8);
    d += ` L ${x + dx} ${y + dy}`;
  }
  return d;
}

export function Stroke({ d, w = 1.6, o = 0.92 }: Stroke) {
  return <path className="bp-stroke" d={d} fill="none" stroke={PEN} strokeWidth={w} opacity={o} strokeLinecap="round" strokeLinejoin="round" />;
}

/** 折线笔触：点列 → 手抖折线 */
export function Poly({ pts, w = 1.6, o = 0.92, amp = 0.7 }: { pts: [number, number][]; w?: number; o?: number; amp?: number }) {
  return <Stroke d={tremor(pts, amp)} w={w} o={o} />;
}

/** 交叉排线：在 (x,y) 为中心的 w×h 区域画 n 条斜线 */
export function Hatch({ x, y, w, h, n = 4, angle = -38, o = 0.45, wline = 0.9 }: {
  x: number; y: number; w: number; h: number; n?: number; angle?: number; o?: number; wline?: number;
}) {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const lines = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const cx = x + w * t;
    const cy = y + h / 2;
    const len = h * 0.62;
    lines.push(
      <line
        key={i}
        x1={cx - (dx * len) / 2}
        y1={cy - (dy * len) / 2}
        x2={cx + (dx * len) / 2}
        y2={cy + (dy * len) / 2}
        stroke={PEN}
        strokeWidth={wline}
        opacity={o}
        strokeLinecap="round"
      />,
    );
  }
  return <g>{lines}</g>;
}

/** 第二层交叉排线（反向角） */
export function CrossHatch({ x, y, w, h, n = 4, o = 0.35 }: { x: number; y: number; w: number; h: number; n?: number; o?: number }) {
  return <Hatch x={x} y={y} w={w} h={h} n={n} angle={38} o={o} />;
}

/** 曲线笔触：手工弧线 */
export function Curve({ d, w = 1.6, o = 0.92 }: Stroke) {
  return <path d={d} fill="none" stroke={PEN} strokeWidth={w} opacity={o} strokeLinecap="round" />;
}
