import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { fmt } from "./fmt";

/* ------------------------------------------------------------------ *
 * STEAM·DECK primitives — zero-dependency, SVG micro-charts, tuned for
 * 11–12px dense panels. Everything renders in a fixed viewBox so panels
 * scale with their grid cell without layout thrash.
 * ------------------------------------------------------------------ */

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
        <span className="t">
          {title}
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
  const max = Math.max(...values, 1);
  return (
    <div className="spark" style={{ height }} title={title ? undefined : undefined}>
      {values.map((v, i) => {
        const cls = i === today ? "today" : weekend?.(i) ? "weekend" : "";
        return (
          <i
            key={i}
            className={v <= 0 ? `zero ${cls}` : cls}
            style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: color !== "indigo" && !cls ? `var(--${color})` : undefined }}
            title={title ? title(i, v) : `${v}`}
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
          <div className="lb">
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
        return <rect key={h} x={x} y={height - bh} width={8} height={bh} rx={1} fill={`var(--${band(h)})`} opacity={v > 0 ? 0.9 : 0.25}>
          <title>{fmtTip ? fmtTip(h, v) : `${h}:00 · ${v}`}</title>
        </rect>;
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
  const max = Math.max(...flat, 1);
  const WD = ["S", "M", "T", "W", "T", "F", "S"];
  return (
    <div>
      <div className="heat" style={{ gridTemplateColumns: labels ? `12px repeat(24, minmax(0, 1fr))` : `repeat(24, minmax(0, 1fr))` }}>
        {labels && <span />}
        {labels && [0, 6, 12, 18].map((h) => <span key={h} style={{ fontSize: 8, fontFamily: "var(--mono)", color: "var(--txt-3)", gridColumn: h + 2, gridRow: 1}}>{String(h).padStart(2, "0")}</span>)}
        {labels && [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23].map((h) => <span key={`s${h}`} />)}
        {grid.map((row, wd) => (
          <>
            {labels && <span key={`l${wd}`} style={{ fontSize: 8, fontFamily: "var(--mono)", color: wd === 0 || wd === 6 ? "var(--violet)" : "var(--txt-3)", alignSelf: "center" }}>{WD[wd]}</span>}
            {row.map((v, h) => {
              const l = v <= 0 ? 0 : v < max * 0.25 ? 1 : v < max * 0.5 ? 2 : v < max * 0.75 ? 3 : 4;
              return <i key={`${wd}-${h}`} data-l={l} title={cellTitle ? cellTitle(wd, h, v) : `${v}`} />;
            })}
          </>
        ))}
      </div>
      <div className="heat-legend" style={{ marginTop: 5, justifyContent: "flex-end" }}>
        <span>少</span>
        <i data-l="1" style={{ background: "rgba(124,140,255,0.25)" }} />
        <i style={{ background: "rgba(124,140,255,0.5)" }} />
        <i style={{ background: "rgba(124,140,255,0.85)" }} />
        <i style={{ background: "var(--amber)" }} />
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

export function Avatar(src: string | undefined | null, name: string, lg = false) {
  if (src) return <img className={`avatar${lg ? " lg" : ""}`} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
  return (
    <span className={`avatar avatar-fallback${lg ? " lg" : ""}`} style={{ display: "inline-grid" }}>
      {(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}
