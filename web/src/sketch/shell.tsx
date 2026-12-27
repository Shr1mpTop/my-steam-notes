import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { FriendHourlyMatrixResp, FriendRow, PollState } from "./api";
import { usePoll } from "./api";
import { hoursFmt } from "./sketchy";
import { COMMON, SECTIONS, summarizePlaying, useAge, type SectionDef } from "./sections";
import { THEME_LABEL, cycleTheme, getTheme, subscribeTheme, type ThemeName } from "./theme";
import henryArt from "./chars/henry.jpg";

/* ── theme toggle chip (T key cycles too; label mirrors THEME_LABEL) ── */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "paper" as ThemeName);
  return (
    <button
      type="button"
      className="theme-chip"
      onClick={cycleTheme}
      title="主题（T）"
      aria-label={`主题：${THEME_LABEL[theme]} — 按 T 循环切换`}
    >
      {THEME_LABEL[theme]}
    </button>
  );
}

/* ── paper-page mark: the little clipped note that brands the desk ── */
function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <i className="bm-note" />
      <i className="bm-clip" />
    </span>
  );
}

/* ── fixed top bar: wordmark + centred Chinese nav + theme + catalog ──
   The catalog (目录) reaches all nine sections; Esc closes and returns
   focus to the button that opened it; any link inside the bar closes it. ── */
export function TopBar({ live }: { live: string | null }) {
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  // the toggle that opened the panel — Esc hands focus back to it
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        // focus may land on a hidden (mobile/desktop) twin — fall back
        const t = triggerRef.current;
        if (t && t.offsetParent !== null) t.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (barRef.current && e.target instanceof Node && !barRef.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  const navLink = (s: SectionDef) => (
    <a
      key={s.no}
      className="topnav-link"
      href={`#${s.id}`}
      aria-current={live === s.no ? "true" : undefined}
    >
      {s.label}
    </a>
  );
  const dirLink = (s: SectionDef) => (
    <a key={s.no} className="topdir-link" href={`#${s.id}`}>
      <b>{s.no}</b>
      {s.label}
    </a>
  );
  // one toggle behaviour for both triggers — the panel is a plain
  // disclosure: every click flips it, mobile included
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    triggerRef.current = e.currentTarget;
    setOpen((o) => !o);
  };
  return (
    <header
      className="topbar"
      ref={barRef}
      onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}
    >
      <div className="wrap topbar-row">
        <a className="brand" href="#top" aria-label="STEAM·SKETCH — 回到页首">
          <BrandMark />
          <span className="brand-name">STEAM·SKETCH</span>
        </a>
        <nav className="topnav" aria-label="常用区块">
          {SECTIONS.filter((s) => COMMON.has(s.no)).map(navLink)}
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-controls="topdir"
            onClick={toggle}
          >
            目录<span className="nav-caret" aria-hidden="true" />
          </button>
        </nav>
        <div className="topbar-actions">
          <ThemeToggle />
          <button
            type="button"
            className="nav-toggle nav-toggle--m"
            aria-expanded={open}
            aria-controls="topdir"
            onClick={toggle}
          >
            目录<span className="nav-caret" aria-hidden="true" />
          </button>
        </div>
      </div>
      {/* all nine sections, reachable in two taps from anywhere */}
      <div id="topdir" className="topdir" hidden={!open}>
        <nav aria-label="全部区块目录">
          {SECTIONS.map(dirLink)}
        </nav>
      </div>
    </header>
  );
}

/* ── main > section: one idea, one h2, one .wrap; lcc = the boundary
   line that carries the accent colour into a new ground once, on enter ── */
export function Section({ no, title, hint, tone, lcc, tall, children }: {
  no: string; title: string; hint?: string;
  tone?: "surface" | "surface-end"; lcc?: boolean; tall?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!lcc) return;
    const el = ref.current;
    if (!el) return;
    /* reduced-motion / no-IO environments show the line via the
       stylesheet — the observer is the only state writer */
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [lcc]);
  const cls = [
    "section",
    tall ? "sec-tall" : "",
    tone === "surface" ? "sec-surface" : "",
    tone === "surface-end" ? "sec-surface sec-surface-end" : "",
    lcc ? "sec-lcc" : "",
  ].filter(Boolean).join(" ");
  return (
    <section ref={ref} className={cls} id={`s${no}`} data-band={no} aria-labelledby={`sec-h-${no}`}>
      {lcc && <span className="lcc-line" aria-hidden="true" data-on={on || undefined} />}
      <div className="wrap">
        <header className="sec-head">
          {/* number and title share one h2 on the left line; the hint
              follows beneath, left-aligned — never right-floating */}
          <h2 className="sec-title" id={`sec-h-${no}`}>
            <span className="sec-no" aria-hidden="true">{no}</span>
            {title}
          </h2>
          {hint && <p className="sec-hint">{hint}</p>}
        </header>
        {children}
      </div>
    </section>
  );
}

/* ── footer-columns: wordmark echo + the nine sections in two columns +
   a legal row of real facts only (source, date/timezone convention) ── */
export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <a className="brand" href="#top" aria-label="STEAM·SKETCH — 回到页首">
            <BrandMark />
            <span className="brand-name">STEAM·SKETCH</span>
          </a>
          <p className="footer-lede">实时的 Steam 好友游玩看板。</p>
        </div>
        <nav className="footer-col" aria-label="区块（前半）">
          <h3>区块</h3>
          <ul>
            {SECTIONS.slice(0, 5).map((s) => (
              <li key={s.no}><a href={`#${s.id}`}><b>{s.no}</b> {s.label}</a></li>
            ))}
          </ul>
        </nav>
        <nav className="footer-col" aria-label="区块（后半）">
          <h3>更多</h3>
          <ul>
            {SECTIONS.slice(5).map((s) => (
              <li key={s.no}><a href={`#${s.id}`}><b>{s.no}</b> {s.label}</a></li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="wrap footer-legal">
        <span>© {new Date().getFullYear()} STEAM·SKETCH</span>
        <span className="rule" aria-hidden="true" />
        <span>数据源 steam.db · 日期与小时均按 UTC+8 记录</span>
      </div>
    </footer>
  );
}

/* ── hero—triptych: 3/6/3 — h1 + live stats / the print + hour scale /
   正在玩 list + the one primary action ──
   Data states are explicit: no data yet (fetching), source unavailable
   (error without data), cached snapshot (error WITH data — labelled
   缓存), and a true zero (loaded, nobody playing). A missing value
   renders "—", never a fabricated 0. ── */
export function Hero({ friends }: { friends: PollState<{ friends: FriendRow[] }> }) {
  const list = friends.data?.friends ?? null;
  const groups = useMemo(() => summarizePlaying(list), [list]);
  const playing = groups ? groups.reduce((a, g) => a + g.count, 0) : null;
  const onlineIdle = list ? list.filter((f) => !(f.gameextrainfo ?? "").trim() && f.personastate > 0).length : null;
  const total = list ? list.length : null;
  const age = useAge(friends.updatedAt);
  // snapshot contract (mirrors dashboard.json snapshot_ttl_seconds = 86400):
  // a snapshot older than 24h is expired and must show its full UTC+8 date,
  // never just a clock time that reads as today.
  const SNAPSHOT_TTL_MIN = 24 * 60;
  const TZ = "Asia/Shanghai";
  const fullStamp = friends.updatedAt
    ? `${new Date(friends.updatedAt).toLocaleDateString("en-CA", { timeZone: TZ })} ${new Date(friends.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ })} UTC+8`
    : "";
  const expired = age.mins != null && age.mins >= SNAPSHOT_TTL_MIN;
  // dd must not repeat the dt's 同步: state first, then the stamp
  // short dd — the four stats share one row on phones; the full sentence
  // rides the title attribute (the dt already says 同步)
  const syncCls = friends.error || expired ? "fresh-stale" : age.cls;
  const staleTail = age.mins != null && age.mins >= 15
    ? ` ·${age.mins >= 60 ? `${Math.floor(age.mins / 60)}时` : `${age.mins}分`}前`
    : "";
  const syncText = !friends.data && friends.error
    ? "失败 · 重试中"
    : expired
      ? `已过期 · ${fullStamp || age.stamp}`
      : friends.error && age.stamp
        ? `缓存 ${fullStamp || age.stamp}`
        : age.stamp
          ? `${age.stamp}${staleTail}`
          : "—";
  const syncTitle = !friends.data && friends.error
    ? "同步失败，正在自动重试"
    : expired
      ? `本地缓存快照已过期（超过 24 小时有效期）· 采集时间 ${fullStamp || age.stamp} · 继续显示最后可用结果${friends.error ? " · 同步失败，自动重试中" : ""}`
      : friends.error && age.stamp
        ? `当前显示 ${fullStamp || age.stamp} 的本地缓存快照 · 同步失败，自动重试中`
        : age.mins != null
          ? `快照时间 ${fullStamp || age.stamp} · ${age.mins} 分钟前更新`
          : undefined;

  /* today's play across EVERYONE, shared entry with band 01's "today"
     poll — the bars are the hour scale of the print, labelled 今日合计 */
  const m = usePoll<FriendHourlyMatrixResp>("/api/friend-hourly-matrix?date=today", 60000, 8);
  const dayHours = useMemo(() => {
    const totals = Array.from({ length: 24 }, () => 0);
    for (const f of m.data?.friends ?? []) f.hours.forEach((v, h) => { totals[h] += v; });
    return m.data ? totals : null;
  }, [m.data]);
  const nowHour = Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", hour12: false }));
  const maxMin = Math.max(...(dayHours ?? [0]), 1);
  const dayTotal = dayHours ? dayHours.reduce((a, v) => a + v, 0) : null;

  const enter = (i: number): CSSProperties => ({ "--ei": i } as CSSProperties);
  return (
    <section className="hero hero--triptych" id="top" data-enter aria-labelledby="hero-h">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 className="hero-h1" id="hero-h" data-e style={enter(0)}>
            {/* the space before <br> collapses on desktop (line break) and
                becomes the single-line gap on phones, where the br hides */}
            Steam{" "}<br />好友动态
          </h1>
          <dl className="hero-stats" data-e style={enter(1)}>
            <div className="hs">
              <dt>正在玩</dt>
              <dd>{playing ?? "—"}<span className="hs-u"> 人</span></dd>
            </div>
            <div className="hs">
              <dt>在线未玩</dt>
              <dd>{onlineIdle ?? "—"}<span className="hs-u"> 人</span></dd>
            </div>
            <div className="hs">
              <dt>好友总数</dt>
              <dd>{total ?? "—"}<span className="hs-u"> 人</span></dd>
            </div>
            <div className="hs hs-sync">
              <dt>同步</dt>
              <dd className={syncCls} title={syncTitle}>{syncText}</dd>
            </div>
          </dl>
        </div>
        <div className="hero-art" data-e style={enter(2)}>
          <span className="art-disc" aria-hidden="true" />
          {/* sparse cartographic engraving: horizon, ticks, corner crosses */}
          <svg className="art-lines" viewBox="0 0 600 700" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="586" x2="600" y2="586" />
            <line x1="70" y1="578" x2="70" y2="594" />
            <line x1="180" y1="578" x2="180" y2="594" />
            <line x1="300" y1="578" x2="300" y2="594" />
            <line x1="420" y1="578" x2="420" y2="594" />
            <line x1="530" y1="578" x2="530" y2="594" />
            <path d="M46 88 h16 M54 80 v16" />
            <path d="M546 150 h14 M553 143 v14" />
            <path d="M40 470 h12 M46 464 v12" />
            <path d="M60 88 V586" strokeDasharray="2 10" />
          </svg>
          {/* intrinsic 525×700 keeps the hero free of layout shift */}
          <img className="art-print" src={henryArt} width={525} height={700} alt="铅笔画：Henry 骑在马上，肩扛旗帜（天国拯救）" />
          <div
            className="art-scale"
            role="img"
            aria-label={dayHours
              ? `今日全体好友游玩小时分布，合计 ${hoursFmt(dayTotal!)}`
              : "今日全体好友游玩小时分布 · 暂无数据"}
          >
            <span className="art-cap">今日合计 · {dayHours ? hoursFmt(dayTotal!) : "—"}</span>
            <div className="art-bars" aria-hidden="true">
              {Array.from({ length: 24 }, (_, h) => {
                const v = dayHours?.[h] ?? 0;
                const pct = dayHours ? Math.round((v / maxMin) * 100) : 0;
                return (
                  <i
                    key={h}
                    className={h === nowHour ? "now" : v <= 0 ? "zero" : ""}
                    style={{ "--h": `${pct}%` } as CSSProperties}
                  />
                );
              })}
            </div>
            <div className="art-ticks" aria-hidden="true">
              <span>00</span><span>06</span><span>12</span><span>18</span><span>23</span>
            </div>
          </div>
        </div>
        <div className="hero-side" data-e style={enter(3)}>
          {/* a list label, not a heading — the h1 is the page's only h1
              and the sections' h2s follow in order */}
          <span className="hero-side-h">正在玩</span>
          <ul className="playing-list">
            {groups === null && !friends.error && (
              <li className="pl-state" aria-live="polite">{friends.fetching ? "加载中…" : "暂无数据"}</li>
            )}
            {groups === null && friends.error && (
              <li className="pl-state bad">好友列表暂不可用 · 自动重试</li>
            )}
            {groups?.map((g) => (
              <li key={g.name}>
                <span className="pl-name">{g.name}</span>
                <b className="pl-n">×{g.count}</b>
              </li>
            ))}
            {groups !== null && groups.length === 0 && (
              <li className="pl-state">空闲 · 此刻无人在玩</li>
            )}
          </ul>
          <a className="btn btn-primary" href="#s01">查看好友动态</a>
        </div>
      </div>
    </section>
  );
}
