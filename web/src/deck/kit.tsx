import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import { fmt, showTip, hideTip, tipLines, subscribeTip, getTip, subscribeTxt, getTextMode, confBind, confPartsAll, confClear } from "./fmt";

/* ------------------------------------------------------------------ *
 * STEAM·DECK primitives — zero-dependency, SVG micro-charts, tuned for
 * 11–12px dense panels. Everything renders in a fixed viewBox so panels
 * scale with their grid cell without layout thrash.
 * ------------------------------------------------------------------ */

/* ---------------- DataTip — the global hover card renderer ---------------- *
 * Elements opt in via showTip/hideTip (from ./fmt); this component renders
 * the single card. It auto-flips below narrow top rows and stays clear of
 * viewport edges. */
export function DataTip() {
  const st = useSyncExternalStore(subscribeTip, getTip, () => null);
  // the card is position:fixed — any scroll (panel scrollers included) would
  // leave it pinned in viewport space while the anchor row moves away
  useEffect(() => {
    const onScroll = () => hideTip();
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true } as EventListenerOptions);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  if (!st) return null;
  // anchor: horizontally centered on st.x, card bottom (or top, flipped) at st.y
  const tf = st.below
    ? `translate(${st.x}px, ${st.y + 22}px) translate(-50%, 0)`
    : `translate(${st.x}px, ${st.y - 8}px) translate(-50%, -100%)`;
  return (
    <div className={`datatip${st.accent ? ` accent-${st.accent}` : ""}`} style={{ transform: tf }}>
      {st.content}
    </div>
  );
}

/* ---------------- Panel ---------------- */

/* Collapsed-panel registry: click a panel title to fold it; the set is
 * persisted so the layout you build survives reloads. Module-level store +
 * useSyncExternalStore so 32 panels share one subscription without context. */
const FOLD_KEY = "deck.folded";
const foldListeners = new Set<() => void>();
let folded: Set<string> = new Set(
  (() => {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(FOLD_KEY) : null;
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  })(),
);

function subscribeFold(cb: () => void): () => void {
  foldListeners.add(cb);
  return () => {
    foldListeners.delete(cb);
  };
}

function toggleFold(title: string): void {
  // FLIP the column before/after the fold so neighbouring panels glide into
  // their new slots instead of teleporting (Codrops case #100, no GSAP)
  flipSnapshot();
  const next = new Set(folded);
  if (next.has(title)) next.delete(title);
  else next.add(title);
  folded = next;
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify([...next]));
  } catch {
    /* private mode / quota — fold just won't persist */
  }
  foldListeners.forEach((fn) => fn());
  flipPlay();
}

let flipFirst: Map<string, DOMRect> | null = null;

function flipSnapshot(): void {
  flipFirst = new Map(
    [...document.querySelectorAll<HTMLElement>(".deck-col .panel")].map(
      (p) => [p.dataset.title ?? "", p.getBoundingClientRect()] as const,
    ),
  );
}

function flipPlay(): void {
  const first = flipFirst;
  flipFirst = null;
  if (!first || first.size === 0) return;
  // double rAF: land after React has committed the fold/unfold layout.
  // Animates the `translate` property so per-panel tilt (rotate) survives.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.querySelectorAll<HTMLElement>(".band-grid > .panel").forEach((p) => {
        const last = first.get(p.dataset.title ?? "");
        if (!last) return;
        const now = p.getBoundingClientRect();
        const dy = last.top - now.top;
        if (Math.abs(dy) < 1.5) return;
        p.animate(
          [{ translate: `0 ${dy}px` }, { translate: "0 0px" }],
          { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
        );
      });
    });
  });
}

export function Panel({
  title,
  sub,
  meta,
  className = "",
  body = "",
  accent,
  scroll,
  children,
}: {
  title: string;
  sub?: ReactNode;
  meta?: ReactNode;
  className?: string;
  body?: string;
  accent?: "indigo" | "mint" | "amber" | "ice" | "violet" | "coral";
  scroll?: boolean;
  children: ReactNode;
}) {
  const isFolded = useSyncExternalStore(
    subscribeFold,
    () => folded.has(title),
    () => false,
  );
  return (
    <section
      className={`panel${accent ? ` accent-${accent}` : ""}${className ? ` ${className}` : ""}${isFolded ? " folded" : ""}`}
      data-title={title}
    >
      {/* cursor spotlight: composited transform layer — no background repaint */}
      <span className="spot" aria-hidden="true" />
      <i className="clip" aria-hidden="true" />
      <i className="tape" aria-hidden="true" />
      <header
        className="ph"
        onClick={(e) => {
          // don't fold when the user is clicking a control inside the header (seg buttons, links)
          if ((e.target as HTMLElement).closest("button, a")) return;
          toggleFold(title);
        }}
        style={{ cursor: "pointer", userSelect: "none" }}
        title={isFolded ? "expand" : "fold"}
      >
        <span className="t" aria-label={title}>
          {[...title].map((c, i) => (
            <span
              key={`${i}-${c}`}
              className="tc"
              aria-hidden="true"
              style={{ animationDelay: `${i * 22}ms`, transitionDelay: `${i * 14}ms` }}
            >
              {c}
            </span>
          ))}
          {sub && <i>{sub}</i>}
        </span>
        <span className="fold">
          {isFolded ? "+" : "–"}
        </span>
        {meta && <span className="m">{meta}</span>}
      </header>
      {isFolded ? null : scroll ? (
        <div className={`panel-body scroller ${body}`}>{children}</div>
      ) : (
        <div className={`panel-body ${body}`}>{children}</div>
      )}
    </section>
  );
}

/* ---------------- Sparkline strip (vertical bars, e.g. 60-day history) ---------------- */

export function Spark({
  values,
  height = 56,
  weekend,
  today,
  color = "indigo",
  title,
}: {
  values: number[];
  height?: number;
  weekend?: (i: number) => boolean;
  today?: number;
  color?: string;
  title?: (i: number, v: number) => string;
}) {
  const txt = useSyncExternalStore(subscribeTxt, getTextMode, () => false);
  const max = Math.max(...values, 1);
  // TEXT MODE: the sparkline IS text — block-char plot on one line
  if (txt) {
    const ramp = "▁▂▃▄▅▆▇█";
    const line = values.map((v) => ramp[Math.round((Math.max(0, v) / max) * (ramp.length - 1))]).join("");
    return <pre className="spark-ascii num" aria-hidden="true">{line}</pre>;
  }
  return (
    <div className="spark" style={{ height }}>
      {values.map((v, i) => {
        const cls = i === today ? "today" : weekend?.(i) ? "weekend" : "";
        const tipProps = title
          ? {
              onMouseEnter: (e: { currentTarget: Element }) => showTip(e, tipLines(title(i, v)), color),
              onMouseLeave: hideTip,
            }
          : {};
        return (
          <i
            key={i}
            className={v <= 0 ? `zero ${cls}` : cls}
            style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: color !== "indigo" && !cls ? `var(--${color})` : undefined, animationDelay: `${i * 8}ms` }}
            {...tipProps}
          />
        );
      })}
    </div>
  );
}

/* ---------------- Horizontal bars (label + track + value) ---------------- */

export function HBars({
  rows,
  max,
  color = "indigo",
  rankTop = 3,
  onHover,
}: {
  rows: { key: string; label: ReactNode; value: number; right?: ReactNode; sub?: ReactNode; color?: string; me?: boolean }[];
  max?: number;
  color?: string;
  rankTop?: number;
  onHover?: (key: string | null) => void;
}) {
  const m = Math.max(max ?? 0, ...rows.map((r) => r.value), 1);
  return (
    <>
      {rows.map((r, i) => (
        <div
          className="hbar-row"
          key={r.key}
          onMouseEnter={onHover ? () => onHover(r.key) : undefined}
          onMouseLeave={onHover ? () => onHover(null) : undefined}
          style={r.me ? { background: "var(--indigo-dim)", margin: "0 -4px", padding: "0 4px", borderRadius: 3 } : undefined}
        >
          <div className="lb" style={{ cursor: "default" }} onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{r.label} <span>{r.right ?? fmt(r.value)}</span></div>
              {r.sub && <div className="dt-row"><span className="dt-game">{r.sub}</span></div>}
            </>
          ), r.color ?? color)} onMouseLeave={hideTip}>
            {rows.length > 4 && <span className={`rk${i < rankTop ? " top" : ""}`}>{i + 1}</span>}
            <span style={r.me ? { color: "var(--indigo)", fontWeight: 600 } : undefined}>{r.label}</span>
          </div>
          <div className="val" style={{ color: `var(--${r.color ?? color})` }}>
            {r.right ?? fmt(r.value)}
          </div>
          <div className="track">
            <i className={r.color ?? color} style={{ width: `${Math.max(1.5, (r.value / m) * 100)}%` }} />
          </div>
          {r.sub && <div className="dim" style={{ gridColumn: "1 / -1", fontSize: 9.5, marginTop: -2 }}>{r.sub}</div>}
        </div>
      ))}
    </>
  );
}

/* ---------------- Donut ---------------- */

export function Donut({
  slices,
  size = 72,
  thickness = 8,
  center,
  label,
}: {
  slices: { value: number; color: string; title?: string }[];
  size?: number;
  thickness?: number;
  center?: ReactNode;
  label?: string;
}) {
  const total = slices.reduce((a, s) => a + Math.max(0, s.value), 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  // cumulative offset per slice (computed up-front, no mutation inside render)
  const withOff = slices.reduce<{ s: (typeof slices)[number]; frac: number; o: number }[]>((arr, s) => {
    const frac = Math.max(0, s.value) / total;
    const o = arr.length ? arr[arr.length - 1].o + arr[arr.length - 1].frac : 0;
    arr.push({ s, frac, o });
    return arr;
  }, []);
  return (
    <div className="donut-wrap" style={{ width: size, height: size }}>
      <svg className="chart" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={thickness} />
        {withOff.map(({ s, frac, o }, i) => {
          const dash = `${frac * c} ${c}`;
          return (
            <circle
              key={i}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={thickness}
              strokeDasharray={dash}
              strokeDashoffset={-o * c}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
              style={{ transition: "stroke-dasharray 0.5s ease-out" }}
            >
              {s.title && <title>{s.title}</title>}
            </circle>
          );
        })}
      </svg>
      {(center || label) && (
        <div className="c">
          <b>{center}</b>
          {label && <span>{label}</span>}
        </div>
      )}
    </div>
  );
}

/* ---------------- Hourly columns (24 bars with band colour) ---------------- */

export function HourCols({
  values,
  height = 60,
  labels = true,
  fmtTip,
}: {
  values: number[];
  height?: number;
  labels?: boolean;
  fmtTip?: (h: number, v: number) => string;
}) {
  const max = Math.max(...values, 1);
  const band = (h: number) => (h < 6 ? "violet" : h < 12 ? "amber" : h < 18 ? "ice" : "mint");
  return (
    <svg className="chart" viewBox={`0 0 240 ${height + 12}`} preserveAspectRatio="none" style={{ height: height + 12 }}>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} className="gl" x1={0} x2={240} y1={height * f} y2={height * f} />
      ))}
      {values.map((v, h) => {
        const x = h * 10 + 1;
        const bh = Math.max(v > 0 ? 1.5 : 0, (v / max) * (height - 2));
        return <rect key={h} className="hcol-bar" x={x} y={height - bh} width={8} height={bh} rx={1} fill={`var(--${band(h)})`} opacity={v > 0 ? 0.9 : 0.25}
          onMouseEnter={(e) => showTip(e, tipLines(fmtTip ? fmtTip(h, v) : `${h}:00 · ${v}`), band(h))}
          onMouseLeave={hideTip}
          style={{ cursor: "default", animationDelay: `${h * 14}ms` }}
        />;
      })}
      {labels &&
        [0, 6, 12, 18].map((h) => (
          <text key={h} x={h * 10 + 5} y={height + 10} textAnchor="middle">{String(h).padStart(2, "0")}</text>
        ))}
    </svg>
  );
}

/* ---------------- Heat grid (7 × 24) ---------------- */

export function Heat({
  grid,
  cellTitle,
  labels = true,
}: {
  grid: number[][];
  cellTitle?: (wd: number, h: number, v: number) => string;
  labels?: boolean;
}) {
  const flat = grid.flat();
  // quantile shading: one giant value should not flatten the rest into a
  // single dim tone — level by quartiles of the NONZERO distribution
  const nz = flat.filter((v) => v > 0).sort((a, b) => a - b);
  const qp = (p: number) => (nz.length ? nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] : 1);
  const t1 = qp(0.25);
  const t2 = qp(0.5);
  const t3 = qp(0.75);
  const vmax = Math.max(...flat, 1);
  const WD = ["S", "M", "T", "W", "T", "F", "S"];
  return (
    <div>
      <div className="heat" style={{ gridTemplateColumns: labels ? `12px repeat(24, minmax(0, 1fr))` : `repeat(24, minmax(0, 1fr))` }}>
        {labels && <span />}
        {labels && [0, 6, 12, 18].map((h) => <span key={h} style={{ fontSize: 8, fontFamily: "var(--mono)", color: "var(--txt-3)", gridColumn: h + 2, gridRow: 1}}>{String(h).padStart(2, "0")}</span>)}
        {labels && [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23].map((h) => <span key={`s${h}`} />)}
        {grid.map((row, wd) => (
          <Fragment key={wd}>
            {labels && <span key={`l${wd}`} style={{ fontSize: 8, fontFamily: "var(--mono)", color: wd === 0 || wd === 6 ? "var(--violet)" : "var(--txt-3)", alignSelf: "center" }}>{WD[wd]}</span>}
            {row.map((v, h) => {
              const l = v <= 0 ? 0 : v <= t1 ? 1 : v <= t2 ? 2 : v <= t3 ? 3 : 4;
              const tipProps = cellTitle
                ? {
                    onMouseEnter: (e: { currentTarget: Element }) => showTip(e, tipLines(cellTitle(wd, h, v)), "indigo"),
                    onMouseLeave: hideTip,
                  }
                : {};
              return <i key={`${wd}-${h}`} data-l={l} {...tipProps} style={{ cursor: "default" }} />;
            })}
          </Fragment>
        ))}
      </div>
      <div className="heat-legend" style={{ marginTop: 5, justifyContent: "flex-end" }}>
        <span>少</span>
        <i data-l="1" style={{ background: "rgba(124,140,255,0.25)" }} />
        <span className="num">{t1}</span>
        <i data-l="2" style={{ background: "rgba(124,140,255,0.5)" }} />
        <span className="num">{t2}</span>
        <i data-l="3" style={{ background: "rgba(124,140,255,0.85)" }} />
        <span className="num">{t3}</span>
        <i data-l="4" style={{ background: "var(--amber)" }} />
        <span className="num">{vmax}</span>
        <span>多</span>
      </div>
    </div>
  );
}

/* ---------------- Tiny inline stat ---------------- */

export function Stat({ v, l, tone, className = "" }: { v: ReactNode; l: string; tone?: string; className?: string }) {
  return (
    <div className={`stat${tone ? ` ${tone}` : ""} ${className}`}>
      <div className="v num">{v}</div>
      <div className="l">{l}</div>
    </div>
  );
}

export function Skeleton({ n = 4, h = 10 }: { n?: number; h?: number }) {
  return (
    <div style={{ display: "grid", gap: 5 }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="skel" style={{ height: h, width: `${100 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Err({ error }: { error: string }) {
  return <div className="err">{error}</div>;
}

/* ---------------- CursorTrail — gravity mouse trail (case #081) ---------------- *
 * A fixed overlay canvas spawning tiny glowing particles behind the pointer;
 * gravity pulls them down, drag slows them out. Skips itself entirely under
 * prefers-reduced-motion, throttles to dpr≤2, pauses when the tab hides. */
export function CursorTrail(): null {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const cv = document.createElement("canvas");
    cv.className = "cursor-trail";
    document.body.appendChild(cv);
    const ctx = cv.getContext("2d");
    if (!ctx) {
      cv.remove();
      return;
    }
    let w = 0;
    let h = 0;
    const dpr = 1; // trail is tiny translucent dots — dpr 1 halves the fill cost
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    type P = { x: number; y: number; vx: number; vy: number; life: number; rgb: string };
    const COLORS = ["61,220,151", "88,182,255", "124,140,255"];
    const parts: P[] = [];
    let px = -100;
    let py = -100;
    let lastMove = 0;
    let raf = 0;
    let last = 0;
    const onMove = (e: PointerEvent) => {
      px = e.clientX;
      py = e.clientY;
      lastMove = performance.now();
    };
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      // spawn only while the pointer is actually moving — no idle fountain
      if (performance.now() - lastMove < 160 && parts.length < 220) {
        parts.push({
          x: px, y: py,
          vx: (Math.random() - 0.5) * 46,
          vy: -24 - Math.random() * 34,
          life: 0.55,
          rgb: COLORS[Math.floor(Math.random() * COLORS.length)],
        });
      }
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) {
          parts.splice(i, 1);
          continue;
        }
        p.vy += 340 * dt; // gravity
        p.vx *= 1 - 1.6 * dt; // drag
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const a = Math.max(0, p.life / 0.55);
        ctx.fillStyle = `rgba(${p.rgb},${(a * 0.5).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1 + a * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    };
    const onVis = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      cancelAnimationFrame(raf);
      cv.remove();
    };
  }, []);
  return null;
}

/* ---------------- CustomCursor — dot + lagging ring (Codrops hallmark) ---------------- *
 * Fine-pointer devices only; native cursor hidden via .has-cursor (inputs keep
 * the I-beam), the ring lags behind with lerp and swells over interactives. */
export function CustomCursor(): ReactNode {
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const [enabled] = useState(() =>
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: fine)").matches === true &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches !== true,
  );
  useEffect(() => {
    if (!enabled) return;
    document.documentElement.classList.add("has-cursor");
    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 2;
    let rx = tx;
    let ry = ty;
    let raf = 0;
    let hover = false;
    const onMove = (e: PointerEvent) => {
      tx = e.clientX;
      ty = e.clientY;
      if (dotRef.current) dotRef.current.style.transform = `translate(${tx}px, ${ty}px) translate(-50%, -50%)`;
      const h = !!(e.target as Element | null)?.closest?.("a, button, .row.click, .kpi, .ph, .mx-cell");
      if (h !== hover && ringRef.current) {
        hover = h;
        ringRef.current.classList.toggle("cur-hover", h);
      }
    };
    const tick = () => {
      rx += (tx - rx) * 0.16;
      ry += (ty - ry) * 0.16;
      // write-gate: don't touch the compositor while the ring has settled
      if (Math.abs(tx - rx) > 0.25 || Math.abs(ty - ry) > 0.25) {
        if (ringRef.current) ringRef.current.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
      document.documentElement.classList.remove("has-cursor");
    };
  }, [enabled]);
  if (!enabled) return null;
  return (
    <>
      <div ref={dotRef} className="cur-dot" aria-hidden="true" />
      <div ref={ringRef} className="cur-ring" aria-hidden="true" />
    </>
  );
}

/* ---------------- ConfettiLayer — paper drops on live events (case #046) ---------------- *
 * One shared canvas; burstConfetti(x, y) (from ./fmt) throws rotating paper
 * rects with gravity. Mount <ConfettiLayer/> once. */
export function ConfettiLayer(): ReactNode {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const cv = document.createElement("canvas");
    cv.className = "cursor-trail";
    document.body.appendChild(cv);
    const ctx = cv.getContext("2d");
    if (!ctx) {
      cv.remove();
      return;
    }
    confBind(ctx);
    let w = 0;
    let h = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
      last = t;
      const parts = confPartsAll();
      if (parts.length === 0) return; // idle: no clear, no draw
      const txtNow = getTextMode();
      ctx.clearRect(0, 0, w, h);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0 || p.y > h + 30) {
          parts.splice(i, 1);
          continue;
        }
        p.vy += 780 * dt; // gravity
        p.vx *= 1 - 0.9 * dt; // drag
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.globalAlpha = Math.min(1, p.life * 1.6);
        if (txtNow) {
          // TEXT MODE: the drops are characters
          ctx.font = "10px monospace";
          ctx.fillStyle = p.color;
          ctx.fillText("▓", p.x, p.y);
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    };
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
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      cancelAnimationFrame(raf);
      confClear();
      cv.remove();
    };
  }, []);
  return null;
}

export function Avatar(src: string | undefined | null, name: string, lg = false) {
  if (src) return <img className={`avatar${lg ? " lg" : ""}`} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
  return (
    <span className={`avatar avatar-fallback${lg ? " lg" : ""}`} style={{ display: "inline-grid" }}>
      {(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

/* ---------------- AsciiImg — text-image.com style portrait ---------------- *
 * Renders an image as ASCII characters on a canvas (luminance → char ramp).
 * Steam CDN sends permissive CORS headers, so getImageData works; if it ever
 * taints, the component silently renders nothing. */
const ASCII_RAMP = " .':-=+*#%@";

export function AsciiImg({ src, cols = 44, rows = 22, className, style }: {
  src: string;
  cols?: number;
  rows?: number;
  className?: string;
  style?: CSSProperties;
}) {
  // store the source with the art so a stale render never shows a previous
  // image's characters while a new one decodes (no setState-in-effect)
  const [done, setDone] = useState<{ src: string; cols: number; rows: number; art: string } | null>(null);
  useEffect(() => {
    if (!src) return;
    let dead = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      try {
        const cv = document.createElement("canvas");
        cv.width = cols;
        cv.height = rows;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, cols, rows);
        const { data } = ctx.getImageData(0, 0, cols, rows);
        let out = "";
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const o = (y * cols + x) * 4;
            const lum = ((data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114) / 255) * (data[o + 3] / 255);
            out += ASCII_RAMP[Math.round(lum * (ASCII_RAMP.length - 1))];
          }
          out += "\n";
        }
        if (!dead) setDone({ src, cols, rows, art: out });
      } catch {
        /* tainted canvas — skip the ascii layer entirely */
      }
    };
    img.src = src;
    return () => {
      dead = true;
    };
  }, [src, cols, rows]);
  const art = done && done.src === src && done.cols === cols && done.rows === rows ? done.art : "";
  if (!art) return null;
  return (
    <pre className={className} style={style} aria-hidden="true">{art}</pre>
  );
}

/* ---------------- BootSequence — one-shot terminal intro (once/session) ---------------- *
 * The Isometric1 brand draws line by line, a few boot log lines append, then
 * the overlay dissolves and the deck's own cascade takes over. Skips on
 * click/key, skips entirely under prefers-reduced-motion. */
const BOOT_ART = String.raw`      ___            ___            ___            ___            ___                      ___            ___            ___            ___
     /\  \          /\  \          /\  \          /\  \          /\__\                    /\  \          /\  \          /\  \          /\__\
    /::\  \         \:\  \        /::\  \        /::\  \        /::|  |                  /::\  \        /::\  \        /::\  \        /:/  /
   /:/\ \  \         \:\  \      /:/\:\  \      /:/\:\  \      /:|:|  |                 /:/\:\  \      /:/\:\  \      /:/\:\  \      /:/__/
  _\:\~\ \  \        /::\  \    /::\~\:\  \    /::\~\:\  \    /:/|:|__|__              /:/  \:\__\    /::\~\:\  \    /:/  \:\  \    /::\__\____
 /\ \:\ \ \__\      /:/\:\__\  /:/\:\ \:\__\  /:/\:\ \:\__\  /:/ |::::\__\            /:/__/ \:|__|  /:/\:\ \:\__\  /:/__/ \:\__\  /:/\:::::\__\
 \:\ \:\ \/__/     /:/  \/__/  \:\~\:\ \/__/  \/__\:\/:/  /  \/__/~~/:/  /            \:\  \ /:/  /  \:\~\:\ \/__/  \:\  \  \/__/  \/_|:|~~|~
  \:\ \:\__\      /:/  /        \:\ \:\__\         \::/  /         /:/  /              \:\  /:/  /    \:\ \:\__\     \:\  \           |:|  |
   \:\/:/  /      \/__/          \:\ \/__/         /:/  /         /:/  /                \:\/:/  /      \:\ \/__/      \:\  \          |:|  |
    \::/  /                       \:\__\          /:/  /         /:/  /                  \::/__/        \:\__\         \:\__\         |:|  |
     \/__/                         \/__/          \/__/          \/__/                    ~~             \/__/          \/__/          \|__|`;

const BOOT_LOGS = [
  "mount collector link ......... OK",
  "steam.db ..................... WAL",
  "friends roster ............... 45",
  "matrix api ................... 38 endpoints",
  "render deck .................. GO",
];

export function BootSequence(): ReactNode {
  // once per browser session; reduced-motion browsers go straight to the deck
  const [phase, setPhase] = useState<"typing" | "out" | "gone">(() => {
    try {
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "gone";
      return sessionStorage.getItem("deck.boot") ? "gone" : "typing";
    } catch {
      return "gone";
    }
  });
  useEffect(() => {
    if (phase !== "typing") return;
    const skip = () => setPhase("out");
    window.addEventListener("keydown", skip, { once: true });
    const t1 = window.setTimeout(() => setPhase("out"), 2500);
    return () => {
      window.removeEventListener("keydown", skip);
      window.clearTimeout(t1);
    };
  }, [phase]);
  useEffect(() => {
    if (phase !== "out") return;
    const skip = () => setPhase("gone");
    window.addEventListener("keydown", skip, { once: true });
    const t2 = window.setTimeout(() => setPhase("gone"), 650);
    try {
      sessionStorage.setItem("deck.boot", "1");
    } catch {
      /* private mode — replay is harmless */
    }
    return () => {
      window.removeEventListener("keydown", skip);
      window.clearTimeout(t2);
    };
  }, [phase]);
  if (phase === "gone") return null;
  const artLines = BOOT_ART.split("\n");
  return (
    <div
      className={`boot${phase === "out" ? " boot-out" : ""}`}
      onClick={() => setPhase("out")}
      role="presentation"
    >
      <div className="boot-in">
        <pre className="boot-art" aria-label="STEAM DECK">
          {artLines.map((l, i) => (
            <span key={i} className="boot-line" style={{ animationDelay: `${i * 95}ms` }}>
              {l}
              {"\n"}
            </span>
          ))}
        </pre>
        <div className="boot-log num">
          {BOOT_LOGS.map((l, i) => (
            <div key={l} className="boot-logline" style={{ animationDelay: `${1150 + i * 130}ms` }}>
              <span className="boot-ok">›</span> {l}
            </div>
          ))}
        </div>
        <div className="boot-hint dim">click / any key to skip</div>
      </div>
    </div>
  );
}
