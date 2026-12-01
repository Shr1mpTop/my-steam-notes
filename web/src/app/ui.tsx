import type { CSSProperties, ReactNode } from "react";

export function Card({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div className={`pcard${className ? ` ${className}` : ""}`} style={style}>
      {children}
    </div>
  );
}

export function SectionCard({
  kicker,
  title,
  meta,
  className = "",
  children,
}: {
  kicker: string;
  title?: string;
  meta?: ReactNode;
  /** visual variant: pcard-dark (ink), pcard-tone-violet / -ice / -amber / -mint, pcard-accent (left bar) */
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`pcard${className ? ` ${className}` : ""}`}>
      <div className="psec-head">
        <div>
          <div className="pkicker">{kicker}</div>
          {title && <div className="ptitle">{title}</div>}
        </div>
        {meta && <div className="pmeta">{meta}</div>}
      </div>
      {children}
    </section>
  );
}

export function BarRow({
  label,
  sub,
  value,
  max,
  right,
  tone = "mint",
}: {
  label: ReactNode;
  sub?: ReactNode;
  value: number;
  max: number;
  right?: ReactNode;
  tone?: "mint" | "coral" | "amber" | "violet" | "ice";
}) {
  const pct = Math.max(2, Math.min(100, (value / Math.max(1e-9, max)) * 100));
  return (
    <div className="brow">
      <div className="brow-top">
        <span className="brow-label">{label}</span>
        <span className="brow-right">{right}</span>
      </div>
      <div className="brow-track">
        <div className={`brow-fill t-${tone}`} style={{ width: `${pct}%` }} />
      </div>
      {sub && <div className="brow-sub">{sub}</div>}
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="stat-cell">
      <div className={`stat-val${tone ? ` c-${tone}` : ""}`}>{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="pempty">{children}</div>;
}

export function StateDot({ state }: { state: "playing" | "online" | "offline" }) {
  return <span className={`sdot ${state}`} />;
}

export function ErrorNote({ error }: { error: string }) {
  return <div className="perr">加载失败 · {error}</div>;
}

export function Skeleton({ rows = 3, tall = false }: { rows?: number; tall?: boolean }) {
  return (
    <div className="skel-wrap">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skel${tall ? " tall" : ""}`} style={{ width: `${100 - i * 14}%` }} />
      ))}
    </div>
  );
}
