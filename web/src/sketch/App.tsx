import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties, ErrorInfo, ReactNode } from "react";
import { usePoll, dashboardPath } from "./api";
import type { BansResp, CoplayResp, FriendDetailResp, FriendHourlyMatrixResp, FriendHourlyRow, FriendPollsResp, FriendRow, GenreRow, GenresResp, HotWeekResp, LeaderboardsResp, LibraryValueResp, MeResp, MoversResp, NewsResp, NightOwlsResp, PlayDailyResp, PlayRhythmResp, PollsResp, PresenceTodayResp, RareAchievementsResp, SharedResp } from "./api";
import type { DashboardData } from "../types";
import { RoughFrame } from "./frames";
import rough from "roughjs";
import type { RoughSVG } from "roughjs/bin/svg";
import { quartiles, levelOf, cellOpacity, hoursFmt, fmtClock, dispName, crayon, normGame } from "./sketchy";
import { WD_LABELS } from "./api";
import { getTheme, cycleTheme, subscribeTheme, type ThemeName } from "./theme";
import { subscribeTip, getTip, showTip, moveTip, hideTip, flashTip } from "./tip";
import { attachInkConfetti, inkBurst } from "./confetti";
import { Section, TopBar, SiteFooter, Hero } from "./shell";
import "./theme.css";

/* ═══════════════════════════════════════════════════════════════════
   STEAM·SKETCH — 好友动态数据台（纸墨版）
   main > section > .wrap；顶栏中文导航 + 十区目录；hero 三联 3/6/3。
   paper 主题不加载 three.js 舞台与边缘人物；其余主题保留原趣味。
   ═══════════════════════════════════════════════════════════════════ */

/* ── ink tooltip layer (sketch-native, follows the pointer) ── */
function TipLayer() {
  const tip = useSyncExternalStore(subscribeTip, getTip, getTip);
  useEffect(() => {
    const onScroll = () => hideTip();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!tip.visible || tip.lines.length === 0) return null;
  const W = 300;
  const H = 34 + tip.lines.length * 20;
  const x = Math.min(Math.max(8, tip.x + 16), window.innerWidth - W - 10);
  const y = Math.min(Math.max(8, tip.y + 16), window.innerHeight - H - 10);
  return (
    <div className="ink-tip" style={{ left: x, top: y }}>
      {tip.lines.map((l, i) => (
        <div key={i} className={i === 0 ? "hd" : ""}>{l}</div>
      ))}
    </div>
  );
}

/* ── shared note frame ── */
/* zero-width/invisible steam names (tag/format chars) render as blank rows —
   trim() won't drop them, so strip every invisible category before deciding */
const safeName = (n: string | null | undefined): string => {
  const visible = (n ?? "").replace(/[\p{C}\p{Z}]/gu, "").trim();
  return visible ? n! : "(unnamed)";
};
/* one reveal-once hook: adds .on when the element first crosses the fold —
   used for the word-highlight summary (content starts readable, never hidden) */
function useReveal<T extends HTMLElement>(threshold = 0.5) {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    /* reduced-motion / no-IO environments never reach the observer: the
       stylesheet shows the inked state there, so no sync setState needed */
    if (!("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, on] as const;
}

function Note({ seed, dy, rot, title, hint, count, mark, frame, frameLabel, children }: {
  seed: number; dy?: number; rot?: number; frame?: boolean; frameLabel?: string;
  title: string; hint?: string; count?: string; mark?: string; children: ReactNode;
}) {
  return (
    <article
      className={`note sway${frame ? " app-frame" : ""}`}
      data-mark={mark}
      role={frame ? "group" : undefined}
      aria-label={frame ? frameLabel : undefined}
      data-rot={rot ?? 0}
      style={{ "--dy": `${dy ?? 0}px`, "--rot": `${rot ?? 0}deg` } as CSSProperties}
    >
      <RoughFrame seed={seed} />
      <div className="note-title">
        {title}
        {hint && <small>{hint}</small>}
        {count && <span className="count">{count}</span>}
      </div>
      {children}
    </article>
  );
}

/* ── section-level error boundary: one bad payload must never blank the page ── */
class BandErrorBoundary extends Component<{ label: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[steam-sketch] ${this.props.label} 区块渲染失败`, error, info);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="section" aria-label={`${this.props.label}暂时无法显示`}>
        <div className="wrap">
          <div className="wire-row" role="alert">
            <span className="gm">{this.props.label}暂时无法显示 · 数据格式异常</span>
            <button type="button" className="idle-toggle" onClick={() => this.setState({ failed: false })}>
              重试本节
            </button>
          </div>
        </div>
      </section>
    );
  }
}

/* ── /api/bans runtime shape validation: {} or missing fields is an error,
   never a clean-bill claim and never an uncaught render exception ── */
type BansView = {
  checked: number;
  flagged: number;
  flaggedFriends: { steamid: string; name: string; daysSinceLastBan: number | null }[];
};

function normalizeBans(raw: unknown): { data: BansView | null; problem: string | null } {
  if (raw == null) return { data: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { data: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  if (typeof r.checked !== "number" || !Number.isFinite(r.checked) || r.checked < 0) {
    return { data: null, problem: "缺少 checked 计数" };
  }
  if (typeof r.flagged !== "number" || !Number.isFinite(r.flagged) || r.flagged < 0) {
    return { data: null, problem: "缺少 flagged 计数" };
  }
  if (!Array.isArray(r.flagged_friends)) return { data: null, problem: "缺少 flagged_friends 列表" };
  const flaggedFriends: BansView["flaggedFriends"] = [];
  for (const item of r.flagged_friends) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { data: null, problem: "flagged_friends 条目格式异常" };
    }
    const b = item as Record<string, unknown>;
    if (typeof b.steamid !== "string" || !b.steamid) {
      return { data: null, problem: "flagged_friends 缺少 steamid" };
    }
    const days = typeof b.days_since_last_ban === "number" && Number.isFinite(b.days_since_last_ban)
      ? b.days_since_last_ban
      : null;
    flaggedFriends.push({
      steamid: b.steamid,
      name: typeof b.name === "string" && b.name ? b.name : b.steamid,
      daysSinceLastBan: days,
    });
  }
  return { data: { checked: r.checked, flagged: r.flagged, flaggedFriends }, problem: null };
}

/* ── band 01: the day ledger — anyone, any day ── */
export interface PickedFriend { steamid: string; name: string; hours: number[]; total: number; games?: (string | null)[]; allHours?: number[]; allGames?: (string | null)[]; dayLabel?: string }

/* +08:00 calendar: the collector stamps local ISO dates, so the ledger
   labels live in that zone regardless of the browser's own offset */
function todayIso(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" }); // YYYY-MM-DD
}
/* 今天/昨天/前天 carry their MM-DD once they drift from today; older days
   read MM-DD 周X (with a year prefix only after crossing a year boundary) */
function dayLabel(iso: string): string {
  const noon = (s: string) => new Date(`${s}T12:00:00+08:00`).getTime();
  const diff = Math.round((noon(todayIso()) - noon(iso)) / 86400000);
  if (diff === 0) return "今天";
  if (diff === 1) return `昨天 ${iso.slice(5)}`;
  if (diff === 2) return `前天 ${iso.slice(5)}`;
  const yr = iso.slice(0, 4) === todayIso().slice(0, 4) ? "" : `${iso.slice(2, 4)}年`;
  return `${yr}${iso.slice(5)} ${WD_LABELS[new Date(`${iso}T12:00:00+08:00`).getUTCDay()]}`;
}
/* per-person game ledger for the picked day: fold the per-hour top-3 game
   sets into one per-game minutes list (poll counts ≈ minutes at 60s) */
function dayGameTotals(f: FriendHourlyRow): { game: string; minutes: number }[] {
  const acc = new Map<string, number>();
  for (const set of f.gsets ?? []) {
    for (const g of set ?? []) acc.set(g.game, (acc.get(g.game) ?? 0) + g.minutes);
  }
  return [...acc.entries()]
    .map(([game, minutes]) => ({ game, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.game.localeCompare(b.game));
}

/* ── 01 好友时段 — front page: self note + presence heat matrix ── */
function MeNote({ dash }: { dash: DashboardData | null }) {
  const me = usePoll<MeResp>("/api/me", 30000, 8);
  const avatar = dash?.player?.avatarfull;
  const p = me.data?.latest_presence;
  const st = p?.gameextrainfo ? `▸ ${p.gameextrainfo}` : p && p.personastate > 0 ? "在线" : "离线";
  return (
    <Note seed={0} dy={0} rot={0} title="个人概览" hint="me · 当前状态" count={st}>
      {/* avatarfull 为 184×184：写死宽高消除加载位移 */}
      {avatar && <img src={avatar} alt="" referrerPolicy="no-referrer" className="self-ava" width={184} height={184} loading="lazy" />}
      {/* overflow:hidden = BFC beside the floated .self-ava: the stat grid
          narrows and wraps in the remaining width instead of overlapping it */}
      <div style={{ display: "flex", gap: 20, marginTop: 10, flexWrap: "wrap", overflow: "hidden" }}>
        <div className="stat"><div className="n">{me.data ? hoursFmt(me.data.total_hours * 60) : "—"}</div><div className="l">总时长</div></div>
        <div className="stat"><div className="n">{me.data ? hoursFmt(me.data.two_week_hours * 60) : "—"}</div><div className="l">双周</div></div>
        <div className="stat"><div className="n">{me.data?.library_games ?? "—"}</div><div className="l">库存游戏</div></div>
      </div>
    </Note>
  );
}

function TodayBand({ dash, onPick }: { dash: DashboardData | null; onPick: (f: PickedFriend) => void }) {
  // "today" rides the live 60s poll; any picked date is an immutable
  // historical fetch (the phone caches past days for an hour)
  const [day, setDay] = useState<string>("today");
  // retry nonce: reselecting the current day (or pressing the retry button)
  // must issue a fresh request without changing the selected date
  const [dayTry, setDayTry] = useState(0);
  const m = usePoll<FriendHourlyMatrixResp>(
    `/api/friend-hourly-matrix?date=${day}${dayTry ? `&retry=${dayTry}` : ""}`,
    day === "today" ? 60000 : 3600000,
    8,
  );
  const all = usePoll<FriendHourlyMatrixResp>("/api/friend-hourly-matrix?date=all", 600000, 4);
  const today = todayIso();
  const sel = day === "today" ? today : day;
  const isToday = sel === today;
  // retained window: every distinct poll date the server knows (window
  // fetch first — it's cached/snapshotted and answers even while the
  // freshly-picked day is still in flight), plus today so the ledger is
  // navigable even before the day's first poll lands
  const navDays = useMemo(() => {
    const s = new Set(all.data?.days ?? []);
    for (const d of m.data?.days ?? []) s.add(d);
    s.add(today);
    return [...s].sort();
  }, [all.data, m.data, today]);
  const friends = useMemo(
    () => [...(m.data?.friends ?? [])].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    [m.data],
  );
  // day tally: what EVERYONE played that day, minutes-weighted
  const tally = useMemo(() => {
    const acc = new Map<string, { game: string; minutes: number; who: Set<string> }>();
    for (const f of friends) {
      for (const g of dayGameTotals(f)) {
        const a = acc.get(g.game) ?? { game: g.game, minutes: 0, who: new Set<string>() };
        a.minutes += g.minutes;
        a.who.add(f.name);
        acc.set(g.game, a);
      }
    }
    return [...acc.values()].sort((a, b) => b.minutes - a.minutes || a.game.localeCompare(b.game));
  }, [friends]);
  const flat = useMemo(() => friends.flatMap((f) => f.hours), [friends]);
  const T = useMemo(() => quartiles(flat), [flat]);
  const sum = useMemo(() => friends.reduce((a, f) => a + f.total, 0), [friends]);
  const players = friends.filter((f) => f.hours.some((v) => v > 0)).length;
  const toClock = m.data?.to ? fmtClock(m.data.to) : "—";
  const fromClock = m.data?.from ? fmtClock(m.data.from) : "—";
  // window reference row: per-hour Σ across ALL friends over the whole
  // retained window — the "typical day" silhouette for comparison
  const refVals = useMemo(() => {
    const totals = Array.from({ length: 24 }, () => 0);
    for (const f of all.data?.friends ?? []) f.hours.forEach((v, h) => { totals[h] += v; });
    return totals;
  }, [all.data]);
  const refT = useMemo(() => quartiles(refVals.filter((v) => v > 0)), [refVals]);
  const [showAll, setShowAll] = useState(false);
  /* self row identification: ONLY the collector's own steamid "me" —
     a friend literally named "ME" must never be mistaken for self */
  const isMeRow = (f: FriendHourlyRow) => f.steamid === "me";
  // the "friends with no playtime" tally must not count the self row
  const others = friends.filter((f) => !isMeRow(f));
  const active = friends.filter((f) => f.total > 0);
  const idle = others.filter((f) => f.total <= 0).length;
  const shown = showAll ? friends : active;
  const hasData = (iso: string) => (m.data?.days ?? []).includes(iso);
  const pickedDay = dayLabel(sel);
  // honesty gate: while a freshly-picked historical day is still in
  // flight, m.data may still hold the previous (e.g. today's) day — the
  // stats and the matrix must show a state, never pass old numbers off
  // as the picked day's
  const statsOn = m.data != null && (m.data.mode !== "day" || m.data.date === sel);

  /* roving tabindex on the day strip: the selected chip is the only tab
     stop (the window holds 200+ days — one Tab, not 200), ←/→/Home/End
     move the selection, and the strip scrolls ITSELF horizontally via
     scrollLeft math. Never scrollIntoView: the strip sits near the fold,
     and an effect-driven centering used to steal the first screen on
     every initial render / poll. Clicks select directly as before. */
  const stripRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  // set from the keyboard handler; consumed (and cleared) by the effect
  // below so focus follows the selection without ever scrolling the page
  const focusPending = useRef<string | null>(null);
  const centerChip = useCallback((iso: string) => {
    requestAnimationFrame(() => {
      const strip = stripRef.current;
      const chip = chipsRef.current.get(iso);
      if (!strip || !chip) return;
      // rect-difference math: independent of which ancestor is the
      // offsetParent, and immune to transform-induced offsets
      const stripBox = strip.getBoundingClientRect();
      const chipBox = chip.getBoundingClientRect();
      const start = chipBox.left - stripBox.left + strip.scrollLeft;
      const end = start + chipBox.width;
      if (start - 12 < strip.scrollLeft) strip.scrollLeft = Math.max(0, start - 12);
      else if (end + 12 > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = end + 12 - strip.clientWidth;
    });
  }, []);
  const pickDay = (iso: string) => {
    const next = iso === today ? "today" : iso;
    if (next === day) {
      // same date: explicit retry, deduped while a fetch is in flight
      if (!m.fetching) setDayTry((n) => n + 1);
      return;
    }
    setDay(next);
    setDayTry(0);
  };
  // retry button: keep the selected date, dedupe in-flight requests, and
  // keep keyboard focus on the selected day chip when the error row unmounts
  const retryDay = () => {
    if (m.fetching) return;
    setDayTry((n) => n + 1);
    chipsRef.current.get(sel)?.focus({ preventScroll: true });
  };
  const onStripKey = (e: React.KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    if (navDays.length === 0) return;
    const idx = navDays.indexOf(sel);
    let next = idx;
    if (e.key === "ArrowLeft") next = Math.max(0, idx - 1);
    if (e.key === "ArrowRight") next = Math.min(navDays.length - 1, idx + 1);
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = navDays.length - 1;
    if (next === idx) return;
    focusPending.current = navDays[next];
    pickDay(navDays[next]);
  };
  // keep the selected chip inside the strip (scrollLeft math on the strip
  // only — page Y never moves). Runs on selection change, when the day
  // list size settles after a load, when the strip itself resizes, and
  // once webfonts finish loading (chip widths change mid-session — the
  // reason the strip used to come to rest on a day in November instead
  // of today). "Today" simply pins to the end of the strip.
  useEffect(() => {
    const strip = stripRef.current;
    const seat = () => {
      if (!stripRef.current) return;
      if (sel === today) {
        stripRef.current.scrollLeft = stripRef.current.scrollWidth;
        return;
      }
      centerChip(sel);
    };
    seat();
    let ro: ResizeObserver | null = null;
    if (strip && "ResizeObserver" in window) {
      ro = new ResizeObserver(seat);
      ro.observe(strip);
    }
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(seat);
    }
    if (focusPending.current) {
      const el = chipsRef.current.get(focusPending.current);
      focusPending.current = null;
      // focus follows the selection; preventScroll keeps the page fixed —
      // the strip's own scrollLeft above does the positioning
      el?.focus({ preventScroll: true });
    }
    return () => ro?.disconnect();
  }, [sel, navDays.length, today, centerChip]);
  const openDossier = (f: FriendHourlyRow) => {
    const wrow = all.data?.friends.find((x) => x.steamid === f.steamid);
    onPick({
      steamid: f.steamid,
      name: f.name,
      hours: f.hours,
      total: f.total,
      games: f.games,
      allHours: wrow?.hours,
      allGames: wrow?.games,
      dayLabel: pickedDay,
    });
  };

  return (
    <Section no="01" title="好友时段" hint="个人与好友 × 24 小时热力 · 键盘 ←/→ 换日期，回车打开好友档案" tall>
      <div className="band-row" data-cols="a">
        <MeNote dash={dash} />
        <Note
          seed={1} dy={0} rot={0}
          title="好友 × 时刻"
          hint={isToday ? "好友 × 小时 · 今日游玩轮询" : "好友 × 小时 · 当日轮询账本"}
          count={m.data ? `${navDays.length} 天在档` : undefined}
          frame
          frameLabel="好友时段操作区：选择日期、查看好友 × 小时热力、回车打开好友档案"
        >
          {/* ── day filmstrip: one stamp per retained day ── */}
          <div className="daystrip" role="group" aria-label="选择日期（左右方向键切换）" ref={stripRef} onKeyDown={onStripKey}>
            {navDays.map((d) => {
              const on = d === sel;
              const nodata = !hasData(d);
              return (
                <button
                  key={d}
                  ref={(el) => {
                    if (el) chipsRef.current.set(d, el);
                    else chipsRef.current.delete(d);
                  }}
                  className={`daychip${on ? " on" : ""}${nodata ? " nodata" : ""}`}
                  tabIndex={on ? 0 : -1}
                  aria-pressed={on}
                  title={nodata ? `${dayLabel(d)}没有轮询记录` : undefined}
                  onClick={() => pickDay(d)}
                >
                  {d === today ? "今天" : dayLabel(d)}
                </button>
              );
            })}
          </div>
          <div className="heat-stats">
            <div className="stat"><div className="n">{statsOn ? hoursFmt(sum) : "—"}</div><div className="l">Σ 总时长 · {isToday ? "今日" : pickedDay}</div></div>
            <div className="stat"><div className="n">{statsOn ? players : "—"}</div><div className="l">玩过的人</div></div>
            <div className="stat"><div className="n">{statsOn ? (isToday ? toClock : `${fromClock}–${toClock}`) : "—"}</div><div className="l">{isToday ? "最近一次轮询" : "轮询区间 · 当日"}</div></div>
          </div>
          {/* the day at a glance: every game anyone played, minutes-weighted */}
          {statsOn && tally.length > 0 && (
            <div className="day-tally" aria-label="当日所有人玩过的游戏">
              <span className="dt-hd">{isToday ? "今日全场 ▸" : "当日全场 ▸"}</span>
              {tally.slice(0, 6).map((t) => {
                const lines = [t.game, `Σ ${hoursFmt(t.minutes)} · ${t.who.size} 人玩过`];
                const cc = crayon(t.game);
                return (
                  <span
                    key={t.game}
                    className="dg"
                    style={{ "--gc": cc.solid, "--gc-b": cc.bright, "--gc-line": cc.line } as CSSProperties}
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                      else flashTip(e.clientX, e.clientY, lines);
                    }}
                    onPointerMove={(e) => {
                      if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                    }}
                    onPointerLeave={() => hideTip()}
                  >
                    {t.game}<b>{hoursFmt(t.minutes)}</b>
                  </span>
                );
              })}
              {tally.length > 6 && <span className="dg more">+{tally.length - 6} 款</span>}
            </div>
          )}
          {/* the legend rides ABOVE the matrix: colours = games, depth =
              relative length (quartiles of that day's distribution — never
              fixed minute buckets) */}
          <div className="heat-legend" role="img" aria-label="颜色代表游戏，深浅代表相对时长：浅为短，深为长，按当日分布四分位分档">
            <span className="lg-hint">颜色 = 游戏 · 深浅 = 时长档位</span>
            <span className="lg-cell" style={{ opacity: cellOpacity(1) }} aria-hidden="true" />
            <span className="lg-cap">短</span>
            <span className="lg-cell" style={{ opacity: cellOpacity(2) }} aria-hidden="true" />
            <span className="lg-cell" style={{ opacity: cellOpacity(3) }} aria-hidden="true" />
            <span className="lg-cell" style={{ opacity: cellOpacity(4) }} aria-hidden="true" />
            <span className="lg-cap">长</span>
            <span className="lg-sub">按当日分布四分位</span>
          </div>
          {statsOn ? (
          <div className="heat">
            <div className="heat-row head">
              <span className="hn" />
              <span className="heat-cells ruler">
                {Array.from({ length: 24 }, (_, h) => (
                  <span key={h} className="hl">{h % 6 === 0 ? String(h).padStart(2, "0") : ""}</span>
                ))}
              </span>
              <span className="ht hhd">Σ</span>
            </div>
            {isToday && (
              <div className="heat-row ref" title="全窗口每小时合计 · 典型日轮廓对照">
                <span className="hn">窗口 Σ</span>
                <span className="heat-cells">
                  {refVals.map((v, h) => (
                    <span key={h} className="hc" style={{ opacity: cellOpacity(levelOf(v, refT)) * 0.55 }} />
                  ))}
                </span>
                <span className="ht" />
              </div>
            )}
            {shown.map((f) => {
              const isMe = isMeRow(f);
              const games = dayGameTotals(f);
              const live = isToday ? m.data?.now?.[f.steamid]?.game : undefined;
              const played = f.hours.map((v, h) => ({ v, h })).filter((x) => x.v > 0);
              const lines = [
                `${dispName(f.name)} · ${hoursFmt(f.total)} ${isToday ? "今日" : pickedDay}`,
                ...(live ? [`正在玩 · ${live}`] : []),
                ...(played.length ? played.map((x) => `${String(x.h).padStart(2, "0")}:00 ${f.games[x.h] ?? "?"} · ${x.v} 分钟`) : ["当日无记录"]),
                ...(isMe ? ["这是你"] : ["点击或回车打开档案"]),
              ];
              return (
                <div key={f.steamid} className={`ledger${isMe ? " is-me" : ""}`}>
                  <div
                    className="heat-row"
                    style={{ cursor: isMe ? "default" : "pointer" }}
                    onPointerMove={(e) => {
                      if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                    }}
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                      else flashTip(e.clientX, e.clientY, lines);
                    }}
                    onPointerLeave={() => hideTip()}
                    onClick={() => {
                      hideTip();
                      if (!isMe) openDossier(f);
                    }}
                  >
                    <span className="hn">
                      {isMe ? (
                        <>
                          {f.avatar ? <img className="hava" src={f.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
                          <em className="nm-t" style={{ color: "var(--mint)", fontWeight: 700 }}>{dispName(f.name)}</em>
                        </>
                      ) : (
                        /* keyboard path to the dossier: the name is a real
                           button (Tab + Enter), the row keeps pointer clicks */
                        <button
                          type="button"
                          className="hn-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            hideTip();
                            openDossier(f);
                          }}
                          aria-label={`打开 ${dispName(f.name)} 的游玩档案`}
                        >
                          {f.avatar ? <img className="hava" src={f.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
                          <em className="nm-t" style={{ color: f.total > 0 ? "var(--ink)" : "var(--ink-3)" }}>{dispName(f.name)}</em>
                          {live && <b className="now" title={live}>▶</b>}
                        </button>
                      )}
                    </span>
                    <span className="heat-cells">
                      {f.hours.map((v, h) => (
                        <span
                          key={h}
                          className="hc"
                          style={{
                            opacity: cellOpacity(levelOf(v, T)),
                            "--gc": f.games[h] ? crayon(f.games[h]!).solid : undefined,
                            "--gc-b": f.games[h] ? crayon(f.games[h]!).bright : undefined,
                          } as CSSProperties}
                        />
                      ))}
                    </span>
                    <span className="ht" style={isMe ? { color: "var(--mint)" } : undefined}>{hoursFmt(f.total)}</span>
                  </div>
                  {/* the "what + how long" line: games that day, best first */}
                  {games.length > 0 && (
                    <div className="day-games">
                      {games.slice(0, 4).map((g) => {
                        const gl = [g.game, `${hoursFmt(g.minutes)} ${isToday ? "今日" : pickedDay}`];
                        const cc = crayon(g.game);
                        return (
                          <span
                            key={g.game}
                            className="dg"
                            style={{ "--gc": cc.solid, "--gc-b": cc.bright, "--gc-line": cc.line } as CSSProperties}
                            onPointerEnter={(e) => {
                              if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, gl);
                              else flashTip(e.clientX, e.clientY, gl);
                            }}
                            onPointerMove={(e) => {
                              if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                            }}
                            onPointerLeave={() => hideTip()}
                          >
                            {g.game}<b>{hoursFmt(g.minutes)}</b>
                          </span>
                        );
                      })}
                      {games.length > 4 && <span className="dg more" title={`还有 ${games.length - 4} 款`}>+{games.length - 4}</span>}
                    </div>
                  )}
                </div>
              );
            })}
            {friends.length === 0 && (
              <div className="wire-row"><span className="gm">当日没有轮询记录 · 采集器可能未运行</span></div>
            )}
            {idle > 0 && (
              <button className="idle-toggle" onClick={() => setShowAll((s) => !s)}>
                {showAll ? "▾ 收起空闲好友" : `▸ ${idle} 位好友${isToday ? "今日" : "当日"}无游玩`}
              </button>
            )}
          </div>
          ) : (
            <div className="wire-row">
              <span className="gm">
                {m.error
                  ? m.fetching ? "记录加载失败 · 重试中…" : "记录加载失败 · 将自动重试"
                  : m.fetching ? "正在载入记录…" : "暂无当日记录"}
              </span>
              {m.error && (
                <button
                  type="button"
                  className="idle-toggle"
                  onClick={retryDay}
                  disabled={m.fetching}
                  aria-label="重试当前日期"
                >
                  重试当前日期
                </button>
              )}
            </div>
          )}
        </Note>
      </div>
    </Section>
  );
}

/* ── 02 动态与在线 — the wire (telegraph) + presence ── */
function WireBand() {
  const self = usePoll<PollsResp>("/api/polls?limit=24", 30000, 6);
  const fr = usePoll<FriendPollsResp>("/api/friend-polls?limit=36", 30000, 6);
  const pres = usePoll<PresenceTodayResp>("/api/presence-today", 120000, 5);
  const events = useMemo(() => {
    const a = (self.data?.polls ?? []).filter((p) => p.gameextrainfo).map((p) => ({ ts: p.timestamp, who: "ME", me: true, game: p.gameextrainfo }));
    const b = (fr.data?.friend_polls ?? []).filter((p) => p.gameextrainfo).map((p) => ({ ts: p.timestamp, who: p.personaname, me: false, game: p.gameextrainfo }));
    const sorted = [...a, ...b].sort((x, y) => (y.ts > x.ts ? 1 : -1));
    // merge consecutive same who+game runs (polling repeats one session
    // every 30s — the reader wants events, not heartbeats)
    const merged: { ts: string; tsEnd: string; who: string; me: boolean; game: string; count: number }[] = [];
    for (const e of sorted) {
      const last = merged[merged.length - 1];
      if (last && last.who === e.who && last.game === e.game) {
        last.count += 1;
        last.tsEnd = e.ts;
        continue;
      }
      merged.push({ ts: e.ts, tsEnd: e.ts, who: e.who, me: e.me, game: e.game, count: 1 });
    }
    return merged.slice(0, 12);
  }, [self.data, fr.data]);
  const top = (pres.data?.today ?? []).slice(0, 6);
  const maxMin = Math.max(...top.map((r) => r.minutes), 1);
  // one source failing without data means "unknown", not "nothing happened"
  const eventsFailed = (self.error != null && !self.data) || (fr.error != null && !fr.data);
  const eventsWaiting = !self.data && !fr.data;
  // fresh transmissions → ink confetti from the wire note (case #046)
  const lastTs = useRef<string | null>(null);
  // one-shot "new transmission" breath on the Telegraph frame (.note-hot) —
  // driven as a plain DOM class (imperative one-shot visual, no re-render)
  const hotTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (hotTimer.current !== null) window.clearTimeout(hotTimer.current);
  }, []);
  useEffect(() => {
    const first = events[0];
    if (!first) return;
    if (lastTs.current === null) {
      lastTs.current = first.ts; // first observation: don't celebrate history
      return;
    }
    if (first.ts > lastTs.current) {
      lastTs.current = first.ts;
      // one ink pulse near band 02's segment — stage.ts listens on
      // window (same decoupling as sketch-txt; the lazy chunk may not be
      // loaded yet and simply misses it, the next real event will pulse)
      window.dispatchEvent(new CustomEvent("sketch-wire-pulse"));
      const band = document.querySelector<HTMLElement>('[data-band="02"]');
      if (band) {
        const r = band.getBoundingClientRect();
        inkBurst(r.left + 70, Math.max(80, Math.min(r.top + 50, window.innerHeight - 140)), 16);
      }
      // Telegraph frame breath — same lastTs dedup guarantees; fully
      // skipped under prefers-reduced-motion (no class, no timer at all)
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const tel = document.querySelector<HTMLElement>('.note[data-mark="telegraph"]');
        if (tel) {
          if (!tel.classList.contains("note-hot")) tel.classList.add("note-hot");
          if (hotTimer.current !== null) window.clearTimeout(hotTimer.current);
          hotTimer.current = window.setTimeout(() => {
            tel.classList.remove("note-hot");
            hotTimer.current = null;
          }, 1250);
        }
      }
    }
  }, [events]);

  return (
    <Section no="02" title="动态与在线" hint="最近的游玩事件 · 今日在线分钟">
      <div className="band-row" data-cols="b">
        <Note seed={2} dy={0} rot={0} title="实时动态" hint="游戏事件 · 连续轮询已合并" mark="telegraph">
          {events.map((e, i) => {
            const count = e.count > 1 ? ` ×${e.count}` : "";
            const lines = [`${e.who} ▸ ${e.game}${count}`, `${fmtClock(e.tsEnd)} – ${fmtClock(e.ts)}`, new Date(e.ts).toLocaleString("zh-CN", { timeZone: "Asia/Singapore" })];
            return (
              <div
                key={`${e.ts}-${e.who}`}
                className="wire-row"
                style={{ animation: `wire-in 0.35s var(--ease) backwards`, animationDelay: `${Math.min(i, 10) * 55}ms` }}
                onPointerEnter={(ev) => {
                  if (ev.pointerType === "mouse") showTip(ev.clientX, ev.clientY, lines);
                }}
                onPointerMove={(ev) => {
                  if (ev.pointerType === "mouse") moveTip(ev.clientX, ev.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className="tm">{fmtClock(e.ts)}{e.count > 1 ? `–${fmtClock(e.tsEnd)}` : ""}</span>
                <span className={`who${e.me ? " me" : ""}`}>{e.who}</span>
                <span className="gm" style={{ "--gc": crayon(e.game).solid, "--gc-b": crayon(e.game).bright } as CSSProperties}>▸ {e.game}{count}</span>
              </div>
            );
          })}
          {events.length === 0 && (
            <div className="wire-row"><span className="gm">
              {eventsFailed
                ? "实时动态加载失败 · 将自动重试"
                : eventsWaiting
                  ? self.fetching || fr.fetching ? "正在载入动态…" : "暂无动态数据"
                  : "最近没有游玩记录"}
            </span></div>
          )}
        </Note>
        <Note seed={3} dy={0} rot={0} title="今日在线" hint="在线分钟 · 排行" count="今日">
          {(() => {
            // when every row sits at the poll cap the bars carry zero
            // information — fall back to a pure text ranking
            const allCapped = top.length > 1 && top.every((r) => Math.round((r.minutes / maxMin) * 100) >= 97);
            return top.map((r, i) => {
              const nm = dispName(r.name);
              const lines = [nm, `今日在线 ${hoursFmt(r.minutes)} · 第 ${i + 1} 名`];
              return (
                <div
                  key={r.name}
                  className="ladder-row"
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                    else flashTip(e.clientX, e.clientY, lines);
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                  }}
                  onPointerLeave={() => hideTip()}
                >
                  <span className="rk">{i + 1}</span>
                  <span className={`nm${r.avatar ? " has-ava" : ""}`}>
                    {r.avatar ? <img className="hava" src={r.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
                    <span className="nm-t">{nm}</span>
                  </span>
                  {!allCapped && <span className="cbar"><i style={{ width: Math.round((r.minutes / maxMin) * 100) + "%" }} /></span>}
                  <span className="hrs">{Math.round((r.minutes / maxMin) * 100) >= 97 ? "≥ " : ""}{hoursFmt(r.minutes)}</span>
                </div>
              );
            });
          })()}
          {top.length === 0 && <div className="wire-row"><span className="gm">今日还没有在线记录</span></div>}
        </Note>
      </div>
    </Section>
  );
}

/* ── 03 双周排行 — the ladder ── */
function LadderBand() {
  const l = usePoll<LeaderboardsResp>("/api/leaderboards", 120000, 5);
  const rows = (l.data?.leaderboard_2weeks ?? []).length > 0 ? l.data!.leaderboard_2weeks! : (l.data?.leaderboard_total ?? []).slice(0, 10);
  const hrsOf = (r: { two_week_hours?: number; hours: number }) => (l.data?.leaderboard_2weeks ? (r.two_week_hours ?? 0) : r.hours);
  const max = Math.max(...rows.map((r) => hrsOf(r)), 1);
  const sum2w = rows.reduce((a, r) => a + hrsOf(r), 0);
  const ladderFailed = l.error != null && !l.data;
  const ladderLoading = !l.data && l.fetching;
  return (
    <Section no="03" title="双周排行" hint="近两周时长 · 全员，我的行高亮">
      <div className="band-row" data-cols="f">
        <Note seed={4} dy={0} rot={0} title="两周 · 天梯" hint="时长 · 所有人" count={`${rows.length} 名上榜`}>
          <div className="stat-row">
            <div className="stat"><div className="n">{l.data ? hoursFmt(sum2w * 60) : "—"}</div><div className="l">Σ 双周总时长</div></div>
            <div className="stat"><div className="n">{rows.length}</div><div className="l">上榜人数</div></div>
          </div>
          {rows.map((r, i) => {
            const hrs = hrsOf(r);
            const nm = dispName(r.name);
            const lines = [`${nm}`, `第 ${i + 1} 名 · ${hoursFmt(hrs * 60)}`, l.data?.leaderboard_2weeks ? "双周窗口" : "终身时长"];
            return (
              <div
                key={r.name + i}
                className={`ladder-row${r.is_self ? " me" : ""}`}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                  else flashTip(e.clientX, e.clientY, lines);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className={`rk${i < 3 ? " top" : ""}`}>{String(i + 1).padStart(2, "0")}</span>
                <span className={`nm${r.avatar ? " has-ava" : ""}`}>
                  {r.avatar ? <img className="hava" src={r.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
                  <span className="nm-t">{nm}</span>
                </span>
                <span className="cbar"><i style={{ width: Math.round((hrs / max) * 100) + "%" }} /></span>
                <span className={`hrs${hrs < 60 ? " weak" : ""}`}>{hoursFmt(hrs * 60)}</span>
              </div>
            );
          })}
          {rows.length === 0 && (
            <div className="wire-row"><span className="gm">
              {ladderFailed ? "排行加载失败 · 将自动重试" : ladderLoading ? "正在载入排行…" : "暂无排行数据"}
            </span></div>
          )}
        </Note>
      </div>
    </Section>
  );
}

/* ── 04 我的时间 — 60-day char history + weekly rhythm (surface ground,
   the boundary line carries the accent colour once on enter) ── */
function RhythmNote() {
  const r = usePoll<PlayRhythmResp>("/api/play-rhythm", 600000, 3);
  const wd = r.data?.weekday ?? [];
  const maxA = Math.max(...wd.map((x) => x.avg_h), 1);
  const hourly = useMemo(
    () => (r.data?.me_hourly ? Object.entries(r.data.me_hourly).map(([h, v]) => ({ h: Number(h), v })).sort((a, b) => a.h - b.h) : []),
    [r.data],
  );
  const T = useMemo(() => quartiles(hourly.map((x) => x.v).filter((v) => v > 0)), [hourly]);
  const tipFor = (x: { wd: number; days: number; played_days: number; avg_h: number; max_h: number }) =>
    [`${WD_LABELS[x.wd]} · 平均 ${x.avg_h.toFixed(1)} 小时`, `峰值 ${x.max_h.toFixed(1)} 小时 · ${x.played_days}/${x.days} 天有游玩`];
  const tip = (x: number, y: number, t: string, lines: string[]) => (t === "mouse" ? showTip(x, y, lines) : flashTip(x, y, lines));
  return (
    <Note seed={17} dy={0} rot={0} title="每周节奏" hint="平均小时 · 按星期" count={r.data ? "7 天" : undefined}>
      {wd.map((x) => {
        const lines = tipFor(x);
        return (
          <div
            key={x.wd}
            className="ladder-row"
            onPointerEnter={(e) => tip(e.clientX, e.clientY, e.pointerType, lines)}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
            }}
            onPointerLeave={() => hideTip()}
          >
            <span className="rk">{WD_LABELS[x.wd]}</span>
            <span className="cbar"><i style={{ width: Math.round((x.avg_h / maxA) * 100) + "%" }} /></span>
            <span className="hrs">{x.avg_h.toFixed(1)} h</span>
          </div>
        );
      })}
      {hourly.length > 0 && (
        <>
          <div className="dossier-sec" style={{ marginTop: 8 }}>我的小时热力</div>
          <div className="heat-cells mini" title="按时刻的游玩密度 · 自身四分位">
            {hourly.map((x) => (
              <span key={x.h} className="hc" style={{ opacity: cellOpacity(levelOf(x.v, T)) }} />
            ))}
          </div>
        </>
      )}
    </Note>
  );
}

function MyTimeBand() {
  const d = usePoll<PlayDailyResp>("/api/play-daily?days=60", 300000, 5);
  const daily = useMemo(() => d.data?.daily ?? [], [d.data]);
  const maxH = Math.max(...daily.map((x) => x.hours), 1);
  const W = daily.length * 8 || 1;
  const best = daily.reduce<{ d: string; hours: number } | null>((b, x) => (!b || x.hours > b.hours ? { d: x.d, hours: x.hours } : b), null);
  const total60 = daily.reduce((a, x) => a + x.hours, 0);
  const streak = (() => {
    let s = 0;
    for (let i = daily.length - 1; i >= 0 && daily[i].hours > 0; i--) s++;
    return s;
  })();
  // the real summary, set as one statement — key figures ink themselves in
  // once on enter (word-highlight); muted ink first, never hidden content
  const s = d.data?.summary;
  const [sumRef, sumOn] = useReveal<HTMLParagraphElement>();
  return (
    <Section no="04" title="我的时间" hint="近 60 天每日曲线 · 每周节奏" tone="surface" lcc tall>
      <div className="band-row" data-cols="c">
        <RhythmNote />
        <Note seed={5} dy={0} rot={0} title="六十天曲线" hint="每日小时 · 一天一点" count={`${streak} 天连续`}>
          <svg className="spark" viewBox={`0 0 ${W} 44`} preserveAspectRatio="none" role="img" aria-label="最近 60 天每日游玩时长，峰值日已标出">
            <line x1="0" y1="41.5" x2={W} y2="41.5" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" />
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={daily.map((x, i) => `${i * 8 + 4},${41 - (x.hours / maxH) * 36}`).join(" ")}
            />
            {best && daily.findIndex((x) => x === best) >= 0 && (
              <circle cx={daily.findIndex((x) => x === best) * 8 + 4} cy={41 - (best.hours / maxH) * 36} r="3" fill="currentColor" />
            )}
          </svg>
          <div className="stat-row">
            <div className="stat"><div className="n">{hoursFmt(total60 * 60)}</div><div className="l">Σ · 近 60 天</div></div>
            <div className="stat"><div className="n">{best ? hoursFmt(best.hours * 60) : "—"}</div><div className="l">峰值日 {best ? `· ${best.d.slice(5)}` : ""}</div></div>
          </div>
          <p className={`sum-line${sumOn ? " on" : ""}`} ref={sumRef}>
            近 60 天共 <em className="wh">{hoursFmt(total60 * 60)}</em>，连续游玩{" "}
            <em className="wh">{streak}</em> 天
            {best && (
              <>，峰值在 {best.d.slice(5)} 的 <em className="wh">{hoursFmt(best.hours * 60)}</em></>
            )}
            {s && (
              <>；近 7 天平均 <em className="wh">{s.avg_7d.toFixed(1)}</em> 小时</>
            )}
            。
          </p>
        </Note>
      </div>
    </Section>
  );
}

/* ── 05 游戏库 — the vault: library value (surface ground continues) ── */
function VaultBand() {
  const v = usePoll<LibraryValueResp>("/api/library-value", 300000, 4);
  const g = usePoll<GenresResp>("/api/genres", 600000, 3);
  const s = v.data?.summary;
  const top = (v.data?.top_value ?? []).slice(0, 6);
  const maxV = Math.max(...top.map((t) => t.usd), 1);
  const genres = (g.data?.mix ?? []).slice(0, 7);
  const maxG = Math.max(...genres.map((x) => x.hours), 1);
  const gTip = (x: GenreRow) => [x.genre, `${x.games} 款游戏 · 终身 ${hoursFmt(x.hours * 60)}`];
  const gt = (e: { pointerType: string; clientX: number; clientY: number }, x: GenreRow) => (e.pointerType === "mouse" ? showTip(e.clientX, e.clientY, gTip(x)) : flashTip(e.clientX, e.clientY, gTip(x)));
  return (
    <Section no="05" title="游戏库" hint="库存价值 · 类型分布 · 最贵的游戏" tone="surface-end" tall>
      <div className="band-row" data-cols="d">
        <Note seed={6} dy={0} rot={0} title="库存价值" hint="已定价的游戏" count={s ? `$${Math.round(s.value_usd).toLocaleString("en-US")}` : "—"}>
          <div style={{ display: "grid", gap: 4 }}>
            <div className="ladder-row"><span className="nm">拥有</span><span className="cbar"><i style={{ width: "100%" }} /></span><span className="hrs">{s?.owned ?? "—"}</span></div>
            <div className="ladder-row"><span className="nm">已定价</span><span className="cbar"><i style={{ width: Math.round(((s?.priced ?? 0) / (s?.owned ?? 1)) * 100) + "%" }} /></span><span className="hrs">{s?.priced ?? "—"}</span></div>
            <div className="ladder-row"><span className="nm">沉睡中</span><span className="cbar"><i style={{ width: Math.round(((s?.dormant_n ?? 0) / (s?.owned ?? 1)) * 100) + "%" }} /></span><span className="hrs">{s?.dormant_n ?? "—"}</span></div>
            <div className="ladder-row"><span className="nm">$/小时</span><span className="hrs">{s ? `$${s.usd_per_hour.toFixed(2)}` : "—"}</span></div>
          </div>
        </Note>
        <Note seed={18} dy={0} rot={0} title="类型分布" hint="按小时加权" count={`${g.data?.mix?.length ?? 0}`}>
          {genres.map((x) => {
            return (
              <div
                key={x.genre}
                className="ladder-row"
                onPointerEnter={(e) => gt(e, x)}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className="nm">{x.genre}</span>
                <span className="cbar"><i style={{ width: Math.round((x.hours / maxG) * 100) + "%" }} /></span>
                <span className="hrs">{hoursFmt(x.hours * 60)}</span>
              </div>
            );
          })}
          {genres.length === 0 && <div className="wire-row"><span className="gm">暂无类型数据</span></div>}
        </Note>
        <Note seed={7} dy={0} rot={0} title="最贵游戏" hint="按价格排序">
          {top.map((t) => (
            /* 长名可折行，价格保持在右，条形图独占一行不与文字重叠 */
            <div key={t.fmt} className="ladder-row wrap-row">
              <span className="nm">{t.name ?? t.fmt}</span>
              <span className="cbar"><i style={{ width: Math.round((t.usd / maxV) * 100) + "%" }} /></span>
              <span className="hrs">${Math.round(t.usd)}</span>
            </div>
          ))}
          {top.length === 0 && <div className="wire-row"><span className="gm">暂无估值数据</span></div>}
        </Note>
      </div>
    </Section>
  );
}

/* ── friend dossier: click a name anywhere → the dossier note ── */
function FriendDossier({ pick, onClose }: { pick: PickedFriend; onClose: () => void }) {
  const d = usePoll<FriendDetailResp>(`/api/friend/${pick.steamid}`, 60000, 7);
  const sh = usePoll<SharedResp>("/api/shared?limit=200", 600000, 1);
  // games this friend shares with me, most-played-by-them first
  const shared = (sh.data?.shared_games ?? [])
    .filter((s) => s.friends.some((f) => f.name === pick.name))
    .sort((a, b) => {
      const fa = b.friends.find((f) => f.name === pick.name)?.hours ?? 0;
      const fb = a.friends.find((f) => f.name === pick.name)?.hours ?? 0;
      return fb - fa;
    })
    .slice(0, 5);
  // dialog focus: open → the close button; Tab stays inside; unmount
  // (Esc, ×, backdrop) hands focus back to whatever opened the sheet.
  // Runs once per mount — the parent passes a stable useCallback close.
  const boxRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    restoreRef.current = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    box?.querySelector<HTMLElement>(".x")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !box) return;
      const focusables = box.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      restoreRef.current?.focus({ preventScroll: true });
    };
  }, [onClose]);
  const live = d.data?.live;
  const games = (d.data?.games ?? []).slice(0, 8);
  const maxH = Math.max(...games.map((g) => g.hours), 1);
  // picked day vs the FULL recorded window (date=all — the collector's
  // whole retention period, not a 7-day week), each self-quartiled
  const T = useMemo(() => quartiles(pick.hours.filter((v) => v > 0)), [pick.hours]);
  const T7 = useMemo(() => quartiles((pick.allHours ?? []).filter((v) => v > 0)), [pick.allHours]);
  return (
    <div className="mask" onClick={onClose} role="presentation">
      <div className="dossier" ref={boxRef} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="好友游玩档案">
        <RoughFrame seed={11} />
        <div className="dossier-head">
          {live?.avatarfull && (
            <img src={live.avatarfull} alt="" referrerPolicy="no-referrer" className="dossier-ava" />
          )}
          <div>
            {live?.profileurl ? (
              <a className="nm" href={live.profileurl} target="_blank" rel="noreferrer" title="打开 Steam 个人主页" style={{ color: "inherit", textDecoration: "none" }}>
                {live.personaname ?? pick.name}
              </a>
            ) : (
              <div className="nm">{live?.personaname ?? pick.name}</div>
            )}
            <div className="st">
              {live?.gameextrainfo ? <span className="on">{live.gameextrainfo}</span> : live && live.personastate > 0 ? <span>在线</span> : <span>离线</span>}
              {d.data?.level?.player_level != null && <span> · 等级 {d.data.level.player_level}</span>}
              {d.data?.shared_count != null && <span> · 共同游戏 {d.data.shared_count}</span>}
            </div>
          </div>
          <button className="x" onClick={onClose} aria-label="关闭档案">×</button>
        </div>
        <div className="dossier-body">
          <div className="dossier-sec">{pick.dayLabel ?? "今天"} 与完整记录周期对比</div>
          <div className="heat-row">
            <span className="hn">{(() => {
              // 2-char CJK relative labels ride as-is; dated ones get 当日
              const tok = pick.dayLabel?.split(" ")[0] ?? "今";
              return /^[\u4e00-\u9fff]{2}$/.test(tok) ? tok : "当日";
            })()}</span>
            <span className="heat-cells mini">
              {pick.hours.map((v, h) => (
                <span key={h} className="hc" style={{ opacity: cellOpacity(levelOf(v, T)), "--gc": pick.games?.[h] ? crayon(pick.games[h]!).solid : undefined, "--gc-b": pick.games?.[h] ? crayon(pick.games[h]!).bright : undefined } as CSSProperties} />
              ))}
            </span>
          </div>
          {pick.allHours && (
            <div className="heat-row">
              <span className="hn">全程</span>
              <span className="heat-cells mini">
                {pick.allHours.map((v, h) => (
                  <span key={h} className="hc" style={{ opacity: cellOpacity(levelOf(v, T7)), "--gc": pick.allGames?.[h] ? crayon(pick.allGames[h]!).solid : undefined, "--gc-b": pick.allGames?.[h] ? crayon(pick.allGames[h]!).bright : undefined } as CSSProperties} />
                ))}
              </span>
            </div>
          )}
          <div className="dossier-sec">常玩游戏 · 全周期</div>
          {games.map((g) => {
            const lines = [
              g.name,
              `TA ${hoursFmt(g.hours * 60)}`,
              g.my_hours != null && g.my_hours > 0 ? `我 ${hoursFmt(g.my_hours * 60)} · 共有` : "不在我的库里",
            ];
            return (
              <div
                key={g.appid}
                className="ladder-row"
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                  else flashTip(e.clientX, e.clientY, lines);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className={`nm${/^App \d+$/.test(g.name ?? "") ? " dim" : ""}`}>
                  {/^App \d+$/.test(g.name ?? "") ? (
                    <a href={`https://store.steampowered.com/app/${g.appid}/`} target="_blank" rel="noreferrer" style={{ color: "inherit" }} title="未解析名称 — 按 appid 打开 Steam 商店页">{g.name}</a>
                  ) : (
                    g.name
                  )}
                </span>
                <span className="cbar"><i style={{ width: Math.round((g.hours / maxH) * 100) + "%" }} /></span>
                <span className="hrs">{hoursFmt(g.hours * 60)}</span>
              </div>
            );
          })}
          {games.length === 0 && <div className="wire-row"><span className="gm">没有游玩记录</span></div>}
          {(d.data?.games ?? []).length > 8 && (
            <div className="wire-row"><span className="gm">TA 的库里还有 {(d.data?.games ?? []).length - 8} 款游戏</span></div>
          )}
          {shared.length > 0 && (
            <>
              <div className="dossier-sec">你们共有的游戏</div>
              {shared.map((s) => {
                const fh = s.friends.find((f) => f.name === pick.name)?.hours ?? 0;
                const lines = [s.name, `TA ${hoursFmt(fh * 60)} · 我 ${hoursFmt((s.my_hours || 0) * 60)}`];
                return (
                  <div
                    key={s.appid}
                    className="ladder-row"
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                      else flashTip(e.clientX, e.clientY, lines);
                    }}
                    onPointerLeave={() => hideTip()}
                  >
                    <span className="nm">{s.name}</span>
                    <span className="cbar"><i style={{ width: Math.round((fh / Math.max(fh, s.my_hours || 0, 1)) * 100) + "%" }} /></span>
                    <span className="hrs">{hoursFmt(fh * 60)}</span>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── 06 更新与成就 — the world: news, rare, risk ── */
function WorldBand() {
  const news = usePoll<NewsResp>("/api/news?limit=8", 300000, 3);
  const rare = usePoll<RareAchievementsResp>("/api/rare-achievements", 600000, 3);
  // local retry nonce: /api/bans ignores unknown query params; a new path
  // key makes usePoll start a fresh fetch while keeping this block isolated
  const [bansTry, setBansTry] = useState(0);
  const bans = usePoll<BansResp>(bansTry ? `/api/bans?retry=${bansTry}` : "/api/bans", 600000, 3);
  const bansView = useMemo(() => normalizeBans(bans.data as unknown), [bans.data]);
  const bd = bansView.data;
  const retryBans = () => {
    if (bans.fetching) return;
    setBansTry((n) => n + 1);
  };
  return (
    <Section no="06" title="更新与成就" hint="最新补丁公告 · 稀有成就 · 封禁记录" tall>
      <div className="band-row" data-cols="d">
        <Note seed={8} dy={0} rot={0} title="更新公告" hint="最新补丁 · 点击打开" count={`${news.data?.news?.length ?? 0}`}>
          {(news.data?.news ?? []).slice(0, 6).map((n) => (
            <a
              key={`${n.appid}-${n.title}`}
              className="wire-row news-row"
              href={n.url}
              target="_blank"
              rel="noreferrer"
              title={`${n.game_name} · ${new Date(n.date * 1000).toLocaleDateString("zh-CN", { timeZone: "Asia/Singapore" })}`}
            >
              <span className="tm">{n.update_type}</span>
              <span className="nb">
                <span className="who">{n.game_name}</span>
                <span className="gm">{n.title}</span>
              </span>
            </a>
          ))}
          {(news.data?.news ?? []).length === 0 && <div className="wire-row"><span className="gm">暂无更新公告</span></div>}
        </Note>
        <Note seed={9} dy={0} rot={0} title="稀有成就" hint="全球解锁率 · 条长 = 稀有度" count={`${rare.data?.rare?.length ?? 0}`}>
          {(rare.data?.rare ?? []).slice(0, 5).map((r) => {
            const lines = [r.label ?? r.apiname, `${r.game} · 全服 ${r.pct}% 解锁${typeof r.days_ago === "number" ? ` · ${r.days_ago} 天前` : ""}`];
            return (
              <div
                key={r.apiname}
                className="ladder-row"
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                  else flashTip(e.clientX, e.clientY, lines);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className="nm">{r.label ?? r.apiname}</span>
                <span className="cbar"><i style={{ width: Math.round(((100 - r.pct) / 100) * 100) + "%" }} /></span>
                <span className="hrs">{r.pct.toFixed(1)}%</span>
              </div>
            );
          })}
          {(rare.data?.rare ?? []).length === 0 && <div className="wire-row"><span className="gm">暂无稀有成就</span></div>}
        </Note>
        <Note seed={10} dy={0} rot={0} title="封禁记录" hint="在案封禁" count={bd ? `${bd.flagged}` : "—"}>
          {bd && bd.flaggedFriends.slice(0, 5).map((b) => (
            <div key={b.steamid} className="ladder-row">
              <span className="nm">{safeName(b.name)}</span>
              <span className="cbar">
                <i style={{ width: Math.round(((b.daysSinceLastBan ?? 0) / 3650) * 100) + "%" }} />
              </span>
              <span className="hrs">
                {b.daysSinceLastBan == null ? "—" : b.daysSinceLastBan > 3650 ? "久远" : `${b.daysSinceLastBan} 天前`}
              </span>
            </div>
          ))}
          {/* missing/malformed or 无数据时绝不声称清白；有数据时按实际 checked/flagged 去重显示 */}
          {!bans.data && (
            <div className="wire-row">
              <span className="gm">{bans.error ? "封禁数据请求失败 · 将自动重试" : "加载中…"}</span>
              {bans.error && (
                <button type="button" className="idle-toggle" onClick={retryBans} disabled={bans.fetching}>
                  重试封禁数据
                </button>
              )}
            </div>
          )}
          {bans.data && !bd && (
            <div className="wire-row" role="alert">
              <span className="gm">封禁数据格式异常（{bansView.problem ?? "字段缺失"}）· 未显示记录</span>
              <button type="button" className="idle-toggle" onClick={retryBans} disabled={bans.fetching}>
                重试封禁数据
              </button>
            </div>
          )}
          {bd && bd.flaggedFriends.length > 0 && bd.checked > bd.flagged && (
            <div className="ladder-row"><span className="nm dim">{bd.checked - bd.flagged} 位好友 · 记录清白</span></div>
          )}
          {bd && bd.flaggedFriends.length === 0 && (
            <div className="wire-row"><span className="gm">
              {bd.checked > 0 ? `已检查 ${bd.checked} 位好友 · 无人被封禁` : "已检查 0 位好友 · 暂无封禁记录"}
            </span></div>
          )}
          {bd && bans.error && (
            <div className="wire-row"><span className="gm">刷新失败 · 显示上次结果</span></div>
          )}
        </Note>
      </div>
    </Section>
  );
}

/* ── 07 共玩趋势 — ebb & flow: coplay + movers + hot week ── */
function RhythmBand() {
  const cop = usePoll<CoplayResp>("/api/coplay", 300000, 3);
  const mov = usePoll<MoversResp>("/api/movers", 300000, 3);
  const hot = usePoll<HotWeekResp>("/api/hot-week?limit=6", 300000, 3);
  const gainers = (mov.data?.gainers ?? []).slice(0, 4);
  const losers = (mov.data?.losers ?? []).slice(0, 3);
  return (
    <Section no="07" title="共玩趋势" hint="同一时刻的共玩 · 双周增减 · 本周热门" tall>
      <div className="band-row" data-cols="d">
        <Note seed={12} dy={0} rot={0} title="共玩时刻" hint="同一游戏 · 同一时刻" count={cop.data ? "30 天" : undefined}>
          {(cop.data?.moments ?? []).slice(0, 6).map((m) => {
            const who = m.names || "好友们";
            const mins = m.my_polls || 0;
            const hh = String(m.h).padStart(2, "0");
            const lines = [`${m.d.slice(5)} ${hh}:00 前后 · 和 ${who}`, `一起玩 ${m.name} · 约 ${hoursFmt(mins)}`];
            return (
              <div
                key={`${m.d}-${m.h}-${m.name}`}
                className="coplay-row"
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                  else flashTip(e.clientX, e.clientY, lines);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                {/* 日期+小时在第一行、时长在右；对象与游戏第二行 —— 同日同友多条不再难分 */}
                <span className="cr-when">{m.d.slice(5)} {hh}:00</span>
                <span className="cr-hrs">{hoursFmt(mins)}</span>
                <span className="cr-line">
                  和 <span className="cr-who">{who}</span>
                  {" · "}
                  <span className="cr-game" style={{ "--gc": crayon(m.name).solid } as CSSProperties}>{m.name}</span>
                </span>
              </div>
            );
          })}
          {(cop.data?.moments ?? []).length === 0 && (
            <div className="wire-row"><span className="gm">
              {cop.error && !cop.data ? "请求失败 · 自动重试中" : cop.data ? "最近 30 天没有共玩记录" : "加载中…"}
            </span></div>
          )}
        </Note>
        <Note seed={13} dy={0} rot={0} title="双周增减" hint="两周差值">
          {gainers.map((g) => (
            <div key={g.name} className="ladder-row">
              <span className="nm">{g.name}</span>
              <span className="hrs" style={{ color: "var(--mint)" }}>+{hoursFmt(Math.abs(g.d_total) * 60)}</span>
            </div>
          ))}
          {losers.map((g) => (
            <div key={g.name} className="ladder-row">
              <span className="nm">{g.name}</span>
              <span className="hrs" style={{ color: "var(--coral)" }}>−{hoursFmt(Math.abs(g.d_total) * 60)}</span>
            </div>
          ))}
          {gainers.length + losers.length === 0 && (
            <div className="wire-row"><span className="gm">
              {mov.error && !mov.data ? "请求失败 · 自动重试中" : mov.data ? "暂无增减数据" : "加载中…"}
            </span></div>
          )}
        </Note>
        <Note seed={14} dy={0} rot={0} title="本周热门" hint="好友总小时">
          {(hot.data?.hot_games ?? []).slice(0, 6).map((h) => (
            <div key={h.appid} className="ladder-row">
              <span className={`nm${/^App \d+$/.test(h.name ?? "") ? " dim" : ""}`}>{h.name}</span>
              <span className="cbar"><i style={{ width: Math.round((h.week_hours / Math.max(...(hot.data?.hot_games ?? []).map((x) => x.week_hours), 1)) * 100) + "%" }} /></span>
              <span className="hrs">{hoursFmt(h.week_hours * 60)}</span>
            </div>
          ))}
          {(hot.data?.hot_games ?? []).length === 0 && (
            <div className="wire-row"><span className="gm">
              {hot.error && !hot.data ? "请求失败 · 自动重试中" : hot.data ? "暂无热门数据" : "加载中…"}
            </span></div>
          )}
        </Note>
      </div>
    </Section>
  );
}

/* ── 08 游戏架 — covers as flat cards on the wrap's grid ── */
function ShelfBand({ live }: { live: Map<string, number> }) {
  const g = usePoll<{ games: { appid: number; name: string; header_image: string | null; hours: number }[] }>("/api/games?limit=48", 600000, 3);
  const covers = (g.data?.games ?? []).filter((x) => x.header_image).slice(0, 24).sort((a, b) => b.hours - a.hours);
  // rank-based tiers (list is sorted by hours) → hole-free mosaic rows:
  // 3 heroes span 4 (12) / 4 mid span 3 (12) / 17 smalls span 2 (six per row)
  const tierOf = (i: number): "l" | "m" | "s" => (i < 3 ? "l" : i < 7 ? "m" : "s");
  // the LIVE stamp-in replays only when the playing MAP actually changes —
  // the signature carries title+count, so a 1→3 count change updates the
  // number WITHOUT replaying the stamp (already-live covers are skipped by
  // the prev-set diff); only newly lit covers (0 → positive) get the 0.5s
  // ink reveal, and a drop to 0 just removes the tag. Identical polls
  // (same titles AND counts) never touch the animation.
  // Reduced motion: static tag, no stamp class at all.
  const sig = [...live.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${k}:${n}`).join("|");
  const prevSig = useRef<string | null>(null);
  const stampTimer = useRef<number | null>(null);
  useEffect(() => {
    if (prevSig.current === null) {
      prevSig.current = sig; // baseline: first data renders static tags only
      return;
    }
    if (sig === prevSig.current) return;
    const prev = new Set((prevSig.current ?? "").split("|").filter(Boolean));
    prevSig.current = sig;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll<HTMLElement>(".cover-note.live-cover").forEach((el) => {
      if (prev.has(el.dataset.norm ?? "")) return;
      el.classList.add("live-wake");
    });
    if (stampTimer.current !== null) window.clearTimeout(stampTimer.current);
    stampTimer.current = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>(".cover-note.live-wake").forEach((el) => el.classList.remove("live-wake"));
      stampTimer.current = null;
    }, 600);
  }, [sig]);
  useEffect(() => () => {
    if (stampTimer.current !== null) window.clearTimeout(stampTimer.current);
  }, []);
  return (
    <Section no="08" title="游戏架" hint="按时长排布的封面墙" tall>
      <div className="shelf-row">
        {covers.map((game, i) => {
          const tier = tierOf(i);
          const liveCount = live.get(normGame(game.name)) ?? 0;
          return (
          <a
            key={game.appid}
            className={`cover-note cover-${tier}${live.has(normGame(game.name)) ? " live-cover" : ""}`}
            data-norm={normGame(game.name)}
            href={`https://store.steampowered.com/app/${game.appid}/`}
            target="_blank"
            rel="noreferrer"
            // live covers get the friend count in BOTH the tooltip and the
            // accessible name (aria-label overrides content naming); quiet
            // covers keep the original name — no aria-live anywhere (the
            // 45s poll would chatter), no focus stealing on data changes
            title={liveCount > 0
              ? `${game.name} · ${hoursFmt(game.hours * 60)} · ${liveCount} 位好友正在玩 · 打开 Steam 商店页`
              : `${game.name} · ${hoursFmt(game.hours * 60)} · 打开 Steam 商店页`}
            aria-label={liveCount > 0
              ? `${game.name}，${hoursFmt(game.hours * 60)}，${liveCount} 位好友正在玩，打开 Steam 商店页`
              : undefined}
          >
            <RoughFrame seed={20 + (i % 12)} />
            {liveCount > 0 && (
              <span className="cover-live" aria-hidden="true"><i />在玩{liveCount > 1 ? ` · ${liveCount}` : ""}</span>
            )}
            {game.header_image && (
              <img
                src={game.header_image}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="cover-img"
                onError={(e) => {
                  // weak-network fallback: a clean empty frame, never a broken icon
                  const el = e.currentTarget;
                  el.style.visibility = "hidden";
                  el.closest(".cover-note")?.classList.add("no-img");
                }}
              />
            )}
            <div className="cover-meta">
              <span className="nm">{game.name}</span>
              <span className="hrs">{hoursFmt(game.hours * 60)}</span>
            </div>
          </a>
          );
        })}
        {covers.length === 0 && <div className="wire-row"><span className="gm">暂无游戏架数据</span></div>}
      </div>
    </Section>
  );
}

/* ── 09 共同游戏 — common ground: shared games + night owls ── */
function CommonBand() {
  const sh = usePoll<SharedResp>("/api/shared", 600000, 3);
  const nowl = usePoll<NightOwlsResp>("/api/night-owls", 600000, 3);
  const shared = (sh.data?.shared_games ?? []).slice(0, 8);
  const maxSh = Math.max(...shared.map((s) => s.my_hours + s.friend_hours_total), 1);
  const owls = (nowl.data?.night_owls ?? []).slice(0, 8);
  const maxN = Math.max(...owls.map((o) => o.night_hours), 1);
  // when every owl sits at the poll cap the bars carry zero information —
  // fall back to a pure text ranking (same rule as presence-today)
  const owlsCapped = owls.length > 1 && owls.every((o) => o.night_hours / maxN >= 0.97);
  return (
    <Section no="09" title="共同游戏" hint="我们共有的游戏 · 00–06 点的夜猫子">
      <div className="band-row" data-cols="e">
        <Note seed={15} dy={0} rot={0} title="共同游戏" hint="我 · 好友 · 同一个库" count={`${sh.data?.count ?? 0}`}>
          {shared.map((s) => {
            const friendTop = [...s.friends].sort((a, b) => b.hours - a.hours)[0];
            const lines = [
              s.name,
              `我 ${hoursFmt(s.my_hours * 60)} · ${s.friend_count} 位好友共 ${hoursFmt(s.friend_hours_total * 60)}`,
              `最投入的好友 ${friendTop ? `${friendTop.name} · ${hoursFmt(friendTop.hours * 60)}` : "—"}`,
            ];
            const tip = (x: number, y: number, t: string) => (t === "mouse" ? showTip(x, y, lines) : flashTip(x, y, lines));
            return (
              <div
                key={s.appid}
                className="ladder-row"
                onPointerEnter={(e) => tip(e.clientX, e.clientY, e.pointerType)}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className="nm">{s.name}</span>
                <span className="cbar"><i style={{ width: Math.round(((s.my_hours + s.friend_hours_total) / maxSh) * 100) + "%" }} /></span>
                <span className="hrs">{hoursFmt((s.my_hours + s.friend_hours_total) * 60)}</span>
              </div>
            );
          })}
          {shared.length === 0 && <div className="wire-row"><span className="gm">暂无共同游戏记录</span></div>}
        </Note>
        <Note seed={16} dy={0} rot={0} title="夜猫子榜" hint="00–06 点 · 终身" count={`${nowl.data?.count ?? 0}`}>
          {owls.map((o) => {
            const lines = [o.name, `终身在 00:00–06:00 之间玩了 ${hoursFmt(o.night_hours * 60)}`];
            const tip = (x: number, y: number, t: string) => (t === "mouse" ? showTip(x, y, lines) : flashTip(x, y, lines));
            return (
              <div
                key={o.name}
                className="ladder-row"
                onPointerEnter={(e) => tip(e.clientX, e.clientY, e.pointerType)}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={() => hideTip()}
              >
                <span className="nm">{safeName(o.name)}</span>
                {!owlsCapped && <span className="cbar"><i style={{ width: Math.round((o.night_hours / maxN) * 100) + "%" }} /></span>}
                <span className="hrs">{hoursFmt(o.night_hours * 60)}</span>
              </div>
            );
          })}
          {owls.length === 0 && <div className="wire-row"><span className="gm">暂无深夜（00–06 点）游玩记录</span></div>}
        </Note>
      </div>
    </Section>
  );
}

/* ── app theme hook ── */
function useTheme(): ThemeName {
  return useSyncExternalStore(subscribeTheme, getTheme, () => "paper");
}

/* ── 10 场景漫游 — THE PORTAL — gaussian splatting gallery ──
   real captured scenes (radiance fields) served from /scenes; the viewer
   library is a lazy chunk, files stream with progressiveLoad, and every
   scene is one card on the desk. */
type SplatScene = {
  file: string;
  title: string;
  tag: string;
  mb: number;
  /** external scenes stream straight from the source CDN (no repo weight) */
  url?: string;
  /** offline mirror: byte-parts under /scenes, reassembled client-side when
      the primary CDN is unreachable (garden's file exceeds GitHub limits) */
  parts?: string[];
  /** the captured thumbnail is unusable (black frame) — draw a typographic
     poster instead, echoing the print language; scene itself unaffected */
  poster?: boolean;
  up: [number, number, number];
  pos: [number, number, number];
  look: [number, number, number];
};
const SPLAT_SCENES: SplatScene[] = [
  { file: "luigi.ply", title: "Luigi's Mansion", tag: "ply · 游戏场景", mb: 0.9, up: [0, 1, 0], pos: [0, 1.2, 5.5], look: [0, 0.6, 0] },
  // poses below are computed from each cloud's centroid (tools-splat-center.mjs)
  { file: "bicycle-7k-mini.splat", title: "Bicycle Rack", tag: "splat · 街角", mb: 17.3, up: [0, -1, 0], pos: [0, 0.4, 3], look: [0, -0.27, 0.15] },
  { file: "counter-7k.splat", title: "The Counter", tag: "splat · 室内", mb: 31.4, up: [0, -1, 0], pos: [0.04, 0.9, 4.5], look: [0.04, 0.27, 0.52] },
  { file: "kitchen-7k.splat", title: "The Kitchen", tag: "splat · 厨房", mb: 51.4, up: [0, 0, -1], pos: [-0.2, 12, 0.31], look: [-0.2, 0.43, 0.31] },
  { file: "playroom-7k.splat", title: "The Playroom", tag: "splat · 游戏室", mb: 52.9, up: [0, -1, 0], pos: [-0.05, -0.2, 5.5], look: [-0.05, -0.82, 1.02] },
  { file: "room-7k.splat", title: "The Living Room", tag: "splat · 客厅", mb: 34.5, up: [0, -1, 0], pos: [0.9, 0.6, 4.5], look: [0.9, -0.8, -0.84] },
  { file: "bonsai-7k.splat", title: "Bonsai", tag: "splat · 盆栽", mb: 35.3, up: [-0.24, 0.76, 0.61], pos: [-3.72, 1.98, -0.29], look: [-4.58, 2.11, -0.79] },
  {
    file: "garden-7k.splat",
    title: "The Garden",
    tag: "☁ HF 云端 · 花园",
    mb: 133.9,
    url: "https://huggingface.co/datasets/dylanebert/3dgs/resolve/main/garden/garden-7k.splat",
    parts: ["garden-parts/garden.part0", "garden-parts/garden.part1"],
    up: [0, -1, -0.54],
    pos: [-3.16, -0.17, -0.52],
    look: [1.53, 2.28, 1.66],
  },
  { file: "colosseo1.splat", title: "The Colosseum", tag: "☁ HF 云端 · 罗马斗兽场", mb: 29, url: "https://huggingface.co/datasets/pdxmusic/splats/resolve/main/colosseo1.splat", up: [0, 1, 0], pos: [0, 0.5, 3], look: [0, 0, 0] },
  { file: "earth.splat", title: "The Earth", tag: "☁ HF 云端 · 星球", mb: 3.2, url: "https://huggingface.co/datasets/solaaaa/sample-gaussian-splats/resolve/main/Earth/earth.splat", up: [0, 1, 0], pos: [0, 0.5, 3], look: [0, 0, 0] },
  { file: "church.splat", title: "The Church", tag: "☁ HF 云端 · 教堂", mb: 52.4, url: "https://huggingface.co/datasets/Nehc/splats/resolve/main/church.splat", poster: true, up: [0, -1, 0], pos: [0, 0.8, 3.4], look: [0, 0.3, 0] },
  { file: "angel.splat", title: "The Angel", tag: "☁ HF 云端 · 雕像", mb: 16.5, url: "https://huggingface.co/datasets/Nehc/splats/resolve/main/angel.splat", up: [0, -1, 0], pos: [-2.47, 2.9, 5.2], look: [-2.47, 1.52, 1.68] },
];

type SplatsViewer = import("@mkkellogg/gaussian-splats-3d").Viewer;

/** scene file → served URL (respects the app base in dev) */
function sceneAssetUrl(file: string): string {
  return new URL(`scenes/${file}`, document.baseURI).href;
}

/** race a scene load against a timeout — the splat lib swallows fetch
    failures on progressive loads, so a dead source would hang forever */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`${label} timeout ${ms}ms`)), ms);
    p.then((v) => { clearTimeout(timer); res(v); }, (e) => { clearTimeout(timer); rej(e); });
  });
}

function SplatViewer({ scene, onClose, roamInfo, returnFocus }: {
  scene: SplatScene; onClose: () => void; roamInfo?: { index: number; total: number };
  returnFocus?: HTMLElement | null;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<SplatsViewer | null>(null);
  const [status, setStatus] = useState("正在召唤光点…");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const host = hostRef.current;
    const overlay = overlayRef.current;
    let dead = false;
    let viewer: SplatsViewer | null = null;
    let cleanupOrbit: (() => void) | null = null;
    // modal focus: open -> close button; Tab stays inside; on close/Esc/unmount
    // focus returns to the card that opened the scene.
    const restoreTarget = returnFocus && returnFocus.isConnected
      ? returnFocus
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    overlay?.querySelector<HTMLElement>(".splat-hud .x")?.focus();
    (async () => {
      try {
        const GS = await import("@mkkellogg/gaussian-splats-3d");
        if (dead || !host) return;
        const v = new GS.Viewer({
          cameraUp: scene.up,
          initialCameraPosition: scene.pos,
          initialCameraLookAt: scene.look,
          rootElement: host,
          useBuiltInControls: true,
          // the sort worker falls back to regular transferables — no
          // COOP/COEP headers required on the host server
          sharedMemoryForWorkers: false,
          sharedModeForSplatBuffers: false,
          showLoadingUI: false,
        });
        viewer = v;
        viewerRef.current = v;
        // primary path: local file / external CDN stream. The garden mirror
        // byte-parts (garden-parts/) catch a dead CDN via the progressive
        // + blob route (the NON-progressive blob path renders empty — lib
        // quirk, documented below); primary timeout 20s → mirror.
        const loadWith = (url: string, progressive: boolean, format?: number): Promise<unknown> =>
          v.addSplatScene(url, { progressiveLoad: progressive, showLoadingUI: false, ...(format !== undefined ? { format } : {}) });
        if (scene.url && scene.parts?.length) {
          try {
            await withTimeout(loadWith(scene.url, true), 20000, "cdn");
          } catch {
            if (dead) return;
            setStatus("云端源不可达 — 切换本地镜像…");
            const chunks: BlobPart[] = [];
            for (const part of scene.parts) {
              const res = await fetch(sceneAssetUrl(part));
              if (!res.ok) throw new Error(`mirror part ${part}: HTTP ${res.status}`);
              chunks.push(await res.blob());
              setStatus(`本地镜像 ${chunks.length}/${scene.parts.length}…`);
            }
            const mirrorUrl = URL.createObjectURL(new Blob(chunks));
            v.optimizeSplatData = false;
            await withTimeout(loadWith(mirrorUrl, true, 0), 120000, "mirror");
          }
        } else {
          await withTimeout(loadWith(sceneAssetUrl(scene.file), true), 60000, "scene");
        }
        if (dead) return;
        v.start();
        // the lib measured the host before the overlay grid settled — nudge a resize
        window.dispatchEvent(new Event("resize"));
        setStatus("拖拽环绕 · 滚轮缩放 · ESC 离开");
        // cinematic auto-orbit: the camera slowly circles the scene until the
        // user grabs it (Rodrigues rotation around the pose's up axis)
        const camera = v.camera;
        if (camera) {
          const [tx, ty, tz] = scene.look;
          const kx = scene.up[0], ky = scene.up[1], kz = scene.up[2];
          const kl = Math.hypot(kx, ky, kz) || 1;
          const kxn = kx / kl, kyn = ky / kl, kzn = kz / kl;
          let orbiting = true;
          let raf = 0;
          const stopOrbit = () => { orbiting = false; };
          host.addEventListener("pointerdown", stopOrbit, { capture: true });
          const tickOrbit = () => {
            raf = requestAnimationFrame(tickOrbit);
            if (!orbiting) { cancelAnimationFrame(raf); return; }
            const dx = camera.position.x - tx;
            const dy = camera.position.y - ty;
            const dz = camera.position.z - tz;
            const a = 0.0025;
            const c = Math.cos(a), s = Math.sin(a);
            const kxv_x = kyn * dz - kzn * dy;
            const kxv_y = kzn * dx - kxn * dz;
            const kxv_z = kxn * dy - kyn * dx;
            const kdotv = kxn * dx + kyn * dy + kzn * dz;
            camera.position.set(
              tx + dx * c + kxv_x * s + kxn * kdotv * (1 - c),
              ty + dy * c + kxv_y * s + kyn * kdotv * (1 - c),
              tz + dz * c + kxv_z * s + kzn * kdotv * (1 - c),
            );
            camera.lookAt(tx, ty, tz);
          };
          raf = requestAnimationFrame(tickOrbit);
          cleanupOrbit = () => {
            cancelAnimationFrame(raf);
            host.removeEventListener("pointerdown", stopOrbit, { capture: true });
          };
        }
      } catch (err) {
        // keep the technical cause in diagnostics only; never surface a
        // module URL / stack fragment in the visible HUD
        console.error(`[splat] 场景加载失败 (${scene.file})`, err);
        if (dead) return;
        setFailed(true);
        setStatus("场景加载失败 · 资源暂时不可用，请关闭后重试");
        overlay?.querySelector<HTMLElement>(".splat-hud .x")?.focus();
      }
    })();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !overlay) return;
      const focusables = overlay.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!overlay.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      dead = true;
      window.removeEventListener("keydown", onKey);
      cleanupOrbit?.();
      try {
        viewer?.stop();
        viewer?.dispose();
      } catch {
        /* the lib may already be torn down */
      }
      if (host) host.innerHTML = "";
      viewerRef.current = null;
      if (restoreTarget && restoreTarget.isConnected) restoreTarget.focus({ preventScroll: true });
    };
  }, [scene, onClose, returnFocus]);
  return createPortal(
    <div className="splat-overlay" role="dialog" aria-modal="true" aria-label={`光场场景：${scene.title}`} ref={overlayRef}>
      <div className="splat-hud">
        <span className="sh-title">{scene.title}</span>
        <span className="sh-meta">{scene.tag} · {scene.mb.toFixed(1)} MB</span>
        {roamInfo && <span className="sh-roam">漫游 {roamInfo.index}/{roamInfo.total}</span>}
        <span className={`sh-status${failed ? " bad" : ""}`} role={failed ? "alert" : "status"} aria-live="polite">{status}</span>
        <button className="x" onClick={onClose} aria-label="关闭光场漫游">×</button>
      </div>
      <div className="splat-host" ref={hostRef} />
    </div>,
    // body portal: .section's non-none translate would otherwise hijack the
    // position:fixed containing block and squeeze the overlay into the band
    document.body,
  );
}

function PortalBand() {
  const total = SPLAT_SCENES.reduce((a, s) => a + s.mb, 0);
  const [pick, setPick] = useState<SplatScene | null>(null);
  const [roam, setRoam] = useState(false);
  const [roamIdx, setRoamIdx] = useState(0);
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(null);
  // roam mode: cycle every scene — open, orbit ~16s, advance; ESC/X stops
  useEffect(() => {
    if (!roam) return;
    // async open — synchronous setState in an effect cascades renders
    const openTimer = setTimeout(() => {
      setReturnFocus(null);
      setPick(SPLAT_SCENES[roamIdx % SPLAT_SCENES.length]);
    }, 60);
    const timer = setTimeout(() => setRoamIdx((i) => (i + 1) % SPLAT_SCENES.length), 16000);
    return () => { clearTimeout(openTimer); clearTimeout(timer); };
  }, [roam, roamIdx]);
  const closePortal = useCallback(() => {
    setPick(null);
    setRoam(false);
    setRoamIdx(0);
  }, [setPick, setRoam, setRoamIdx]);
  return (
    <Section no="10" title="场景漫游" hint="高斯泼溅光场 · 点击走入真实照片的内部" tall>
      <div className="band-row" data-cols="f">
        <Note
          seed={23} dy={0} rot={0}
          title="光场画廊"
          hint="高斯泼溅 · 点击走入照片"
          count={`共 ${total.toFixed(0)} MB 光场`}
        >
          <div className="portal-actions">
            <button className={`roam-toggle${roam ? " on" : ""}`} onClick={() => { setRoam((r) => !r); setPick(null); }} aria-pressed={roam}>
              {roam ? "⏸ 停止漫游" : "▶ 漫游模式"}
            </button>
            <span className="roam-hint">{roam ? `自动轮播 ${SPLAT_SCENES.length} 个场景 · ESC 退出` : "点卡片走入 · 或开启漫游"}</span>
          </div>
          <div className="portal-grid">
            {SPLAT_SCENES.map((s) => {
              const lines = [s.title, `${s.tag} · ${s.mb.toFixed(1)} MB · 点击走入`];
              return (
                <button
                  key={s.file}
                  className="portal-card"
                  data-title={s.title}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                    else flashTip(e.clientX, e.clientY, lines);
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                  }}
                  onPointerLeave={() => hideTip()}
                  onClick={(e) => {
                    setReturnFocus(e.currentTarget);
                    setPick(s);
                  }}
                >
                  {s.poster ? (
                    <span className="pc-poster" aria-hidden="true">
                      <b>{s.title}</b>
                      <i>{s.tag}</i>
                    </span>
                  ) : (
                    <img
                      className="pc-thumb"
                      src={sceneAssetUrl(`thumbs/${s.file.replace(/\.\w+$/, "")}.jpg`)}
                      alt=""
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        // clear fallback: a typographic plate, never a
                        // broken icon or a black frame
                        e.currentTarget.style.display = "none";
                        e.currentTarget.closest(".portal-card")?.classList.add("no-thumb");
                      }}
                    />
                  )}
                  <span className="pc-name">{s.title}</span>
                  <span className="pc-meta">{s.tag}</span>
                  <span className="pc-mb">{s.mb.toFixed(1)} MB</span>
                </button>
              );
            })}
          </div>
        </Note>
      </div>
      {pick && (
        <SplatViewer
          scene={pick}
          roamInfo={roam ? { index: (roamIdx % SPLAT_SCENES.length) + 1, total: SPLAT_SCENES.length } : undefined}
          onClose={closePortal}
          returnFocus={returnFocus}
        />
      )}
    </Section>
  );
}

/* ── ink range: the 60-day play curve rebuilt as a hand-drawn mountain
   range behind the whole desk — data as landscape (non-paper themes
   only; paper keeps its clean print hero) ── */
function InkRange() {
  const d = usePoll<PlayDailyResp>("/api/play-daily?days=60", 300000, 5);
  const ref = useRef<SVGSVGElement>(null);
  const skyRef = useRef<SVGGElement>(null);
  const farRef = useRef<SVGGElement>(null);
  const midRef = useRef<SVGGElement>(null);
  const nearRef = useRef<SVGGElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setSize((p) => (p[0] === el.clientWidth && p[1] === el.clientHeight ? p : [el.clientWidth, el.clientHeight]));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // parallax depth: ridges drift at different rates while scrolling
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        if (farRef.current) farRef.current.style.transform = `translateY(${y * 0.03}px)`;
        if (midRef.current) midRef.current.style.transform = `translateY(${y * 0.06}px)`;
        if (nearRef.current) nearRef.current.style.transform = `translateY(${y * 0.09}px)`;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  const daily = useMemo(() => d.data?.daily ?? [], [d.data]);
  useEffect(() => {
    const svg = ref.current;
    const [w, h] = size;
    if (!svg || w < 8 || h < 8) return;
    // per-group wipe — svg.innerHTML="" would detach the parallax <g> refs
    const wipe = (g: SVGGElement | null) => { if (g) g.innerHTML = ""; };
    wipe(skyRef.current); wipe(farRef.current); wipe(midRef.current); wipe(nearRef.current);
    const rc = rough.svg(svg) as RoughSVG;
    // sun by day, moon + stars by night — the orb sweeps with local hour
    const hr = new Date().getHours() + new Date().getMinutes() / 60;
    const dayArc = hr >= 6 && hr < 18;
    const frac = dayArc ? (hr - 6) / 12 : hr >= 18 ? (hr - 18) / 12 : (hr + 6) / 12;
    const orbX = (0.08 + frac * 0.84) * w;
    const orbY = h * 0.3 - Math.sin(frac * Math.PI) * h * 0.14;
    const sky = skyRef.current;
    if (sky) {
      sky.appendChild(
        rc.circle(orbX, orbY, dayArc ? 56 : 34, {
          stroke: "currentColor", strokeWidth: 1.4, roughness: 1.1,
          fill: "currentColor", fillStyle: "hachure", hachureGap: 9, fillWeight: 0.7, seed: 5,
        }),
      );
      if (!dayArc) {
        for (let s = 0; s < 3; s++) {
          const sx = w * (0.16 + 0.3 * s);
          const sy = h * (0.16 + 0.09 * ((s * 7) % 3));
          sky.appendChild(rc.line(sx - 5, sy, sx + 5, sy, { stroke: "currentColor", strokeWidth: 1.1, roughness: 0.9, seed: 11 + s }));
          sky.appendChild(rc.line(sx, sy - 5, sx, sy + 5, { stroke: "currentColor", strokeWidth: 1.1, roughness: 0.9, seed: 17 + s }));
        }
      }
    }
    // three ridges from the 60-day curve
    const vals = daily.map((x) => Math.sqrt(Math.max(0, x.hours)));
    const maxV = Math.max(...vals, 1);
    const smooth = (arr: number[], win: number) =>
      arr.map((_, i) => {
        let s = 0, c = 0;
        for (let j = i - win; j <= i + win; j++) {
          const k = Math.min(arr.length - 1, Math.max(0, j));
          s += arr[k]; c++;
        }
        return s / c;
      });
    const ridge = (g: SVGGElement | null, yBase: number, heightFrac: number, win: number, seed: number, style: "hachure" | "zigzag", gap: number) => {
      if (!g || vals.length < 2) return;
      const pts: [number, number][] = [[0, yBase]];
      smooth(vals, win).forEach((v, i) => pts.push([(i / (vals.length - 1)) * w, yBase - (v / maxV) * h * heightFrac]));
      pts.push([w, yBase]);
      g.appendChild(
        rc.polygon(pts, {
          stroke: "currentColor", strokeWidth: 1.3, roughness: 1.6, bowing: 1.4,
          fill: "currentColor", fillStyle: style, hachureGap: gap, fillWeight: 0.75, seed,
        }),
      );
    };
    ridge(farRef.current, h * 0.8, 0.13, 7, 21, "hachure", 16);
    ridge(midRef.current, h * 0.9, 0.2, 4, 33, "hachure", 11);
    ridge(nearRef.current, h * 0.99, 0.3, 2, 47, "zigzag", 11);
    // today flag rides the near ridge's rightmost point
    const today = daily[daily.length - 1];
    if (today && vals.length >= 2 && nearRef.current) {
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", String(w - 12));
      t.setAttribute("y", String(h * 0.99 - (vals[vals.length - 1] / maxV) * h * 0.3 - 12));
      t.setAttribute("text-anchor", "end");
      t.textContent = `今日 ${today.hours.toFixed(0)}h ▾`;
      nearRef.current.appendChild(t);
    }
  }, [size, daily]);
  return (
    <svg ref={ref} className="ink-range" width={size[0]} height={size[1]} aria-hidden="true">
      <g ref={skyRef} />
      <g ref={farRef} />
      <g ref={midRef} />
      <g ref={nearRef} />
    </svg>
  );
}

// active ink weight per kind, plus how fast it grows with playing friends:
// 1 player = the plain active weight, +0.025 per EXTRA player, hard-capped
// at +0.10 (paper tops out at 0.52, canvas 0.44, cut 0.48) — a data
// texture, never a hero visual
const ACTIVE_OPACITY: Record<string, number> = { paper: 0.42, canvas: 0.34, cut: 0.38 };

function DeskChars({ counts }: { counts: Map<string, number> }) {
  // the wake breath replays ONLY when the lit SET actually changes (the
  // count map's KEYS) — a 1→3 count change just eases the ink weight via
  // the --dc-a custom property; an identical poll recomputes the same
  // signature and never touches the animation. Reduced motion: static
  // per-count weight, no breath class.
  const sig = [...counts.keys()].sort().join("|");
  const prevSig = useRef<string | null>(null);
  const wakeTimer = useRef<number | null>(null);
  useEffect(() => {
    if (prevSig.current === null) {
      prevSig.current = sig; // baseline: never celebrate initial history
      return;
    }
    if (sig === prevSig.current) return;
    prevSig.current = sig;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.querySelectorAll<HTMLElement>(".desk-chars .dc-active").forEach((el) => el.classList.add("dc-wake"));
    if (wakeTimer.current !== null) window.clearTimeout(wakeTimer.current);
    wakeTimer.current = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>(".desk-chars .dc-wake").forEach((el) => el.classList.remove("dc-wake"));
      wakeTimer.current = null;
    }, 650);
  }, [sig]);
  useEffect(() => () => {
    if (wakeTimer.current !== null) window.clearTimeout(wakeTimer.current);
  }, []);
  return (
    <div className="desk-chars" aria-hidden="true">
      {DESK_CHARS.map((c) => {
        const n = counts.get(c.id) ?? 0;
        const active = n > 0;
        // --dc-a = the static active ink weight for THIS resident; CSS
        // keyframes breathe from the same variable (no endpoint snap).
        // CRT overrides opacity wholesale at a fixed low 0.55.
        const style = active
          ? ({ ...c.style, "--dc-a": (ACTIVE_OPACITY[c.kind] + Math.min(n - 1, 4) * 0.025).toFixed(3) } as CSSProperties)
          : c.style;
        return (
          <figure key={c.name} className={`dc dc-${c.kind} dc-${c.side}${active ? " dc-active" : ""}`} data-resident={c.id} style={style}>
            {/* NO loading="lazy" here: the figure's width comes from the image
                itself (height-only layout), so an unloaded image collapses the
                box to a ~4px sliver and Chromium never fires the lazy
                intersection — the posters then vanish/clump at the margins */}
            <img src={c.src} alt="" />
            <figcaption>{c.name}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

/* ── desk characters: large pencil portraits melted into the paper as
   faint watermarks (non-paper themes). `kind` picks the per-material CSS
   treatment (paper = white-bg graphite · canvas = textured wide poster ·
   cut = transparent png); `side` pins the caption to the inner edge.
   Anchored to the document via body{position:relative} → top is a %
   of the whole page: residents scatter down the margins with big
   paper gaps. Heights alternate per edge (no uniform strip); bleeds
   differ per poster — see the .dc-* rules in theme.css ── */
import gta5Art from "./chars/gta5.jpg";
import mirageArt from "./chars/mirage.jpg";
import valkyrieArt from "./chars/Valkyrie.jpg";
import octaneArt from "./chars/动力小子.png";
import steveArt from "./chars/steve.jpg";

const DESK_CHARS: { src: string; id: string; name: string; kind: "paper" | "canvas" | "cut"; side: "l" | "r"; style: CSSProperties }[] = [
  { src: gta5Art, id: "gta", kind: "paper", side: "l", name: "GTA 三兄弟", style: { top: "6%", left: "-24px", rotate: "0.5deg", height: 430 } },
  { src: mirageArt, id: "mirage", kind: "paper", side: "l", name: "Mirage", style: { top: "30%", left: "-72px", rotate: "0.8deg", height: 460 } },
  { src: valkyrieArt, id: "valkyrie", kind: "canvas", side: "r", name: "Valkyrie", style: { top: "44%", right: "-60px", rotate: "-1deg", height: 360 } },
  { src: octaneArt, id: "octane", kind: "cut", side: "l", name: "动力小子", style: { top: "58%", left: "-18px", rotate: "1deg", height: 490 } },
  { src: steveArt, id: "steve", kind: "paper", side: "r", name: "Steve · Minecraft", style: { top: "73%", right: "-24px", rotate: "-0.6deg", height: 380 } },
];

/* current-game → resident wake table: ONLY explicit title matches light a
   resident. Match boundaries (trimmed, case-insensitive, Steam-loose
   titles are fine):
     GTA   whole tokens only — "GTA V" / "GTA 5" / "GTA: San Andreas" /
           "Grand Theft Auto V" match; any stray *gta* substring does NOT.
     Apex  the full "Apex Legends" title only ("Apex Legends™" / "-Mobile"
           match); bare "Apex", bare "Legends" and "League of Legends" do
           NOT — they would false-wake the whole Apex trio.
     KCD / Minecraft — substring, unchanged behaviour.
   Anything unmatched stays at rest (no guessing); several games playing
   at once wake several residents independently. */
const GAME_RESIDENTS: [RegExp, string[]][] = [
  [/\b(?:gta|grand theft auto)\b/i, ["gta"]],
  [/kingdom come|天国拯救/i, ["henry"]],
  [/\bapex legends\b/i, ["mirage", "valkyrie", "octane"]],
  [/minecraft/i, ["steve"]],
];

export function SketchApp() {
  const [pick, setPick] = useState<PickedFriend | null>(null);
  // stable close identity: the dossier's focus-trap effect must not
  // re-run (and re-grab focus) on every parent re-render
  const closeDossier = useCallback(() => setPick(null), []);
  const [liveSec, setLiveSec] = useState<string | null>(null);
  const theme = useTheme();
  // paper is the clean print: no three.js stage, no edge residents, no
  // fixed mountain range behind the text — the lazy chunks never load
  const stageOn = theme !== "paper";
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.dispatchEvent(new CustomEvent("sketch-theme", { detail: theme }));
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "t" || e.key === "T") cycleTheme();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [theme]);
  // live beacon: the section under the viewport centre lights its index —
  // the top bar's nav mirrors it (aria-current + the accent underline)
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const mid = window.innerHeight * 0.45;
        let current: string | null = null;
        document.querySelectorAll<HTMLElement>(".section[data-band]").forEach((b) => {
          const r = b.getBoundingClientRect();
          const isLive = r.top <= mid && r.bottom >= mid;
          b.classList.toggle("live", isLive);
          if (isLive && b.dataset.band) current = b.dataset.band;
        });
        setLiveSec((prev) => (prev === current ? prev : current));
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  const dash = usePoll<DashboardData>(dashboardPath(), 60000).data;
  const friends = usePoll<{ friends: FriendRow[] }>("/api/friends", 45000, 8);
  const playing = (friends.data?.friends ?? []).filter((f) => f.gameextrainfo).length;
  // ambient activity → stage desk dust (sketch-activity, integer only).
  // Dispatch only when the count ACTUALLY changes: idle polls never touch
  // the animation, and the stage never resets its drift mid-session.
  const lastActivity = useRef<number | null>(null);
  useEffect(() => {
    if (lastActivity.current === playing) return;
    lastActivity.current = playing;
    window.dispatchEvent(new CustomEvent("sketch-activity", { detail: playing }));
  }, [playing]);
  // currently-played games → marginal residents (GAME_RESIDENTS table),
  // with per-resident friend counts driving a graduated ink weight
  const residentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of friends.data?.friends ?? []) {
      const g = (f.gameextrainfo ?? "").trim();
      if (!g) continue;
      for (const [re, keys] of GAME_RESIDENTS) {
        if (re.test(g)) keys.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
      }
    }
    return counts;
  }, [friends.data]);
  // games friends are playing RIGHT NOW with per-title friend counts,
  // normalised for the shelf's exact LIVE match (see normGame)
  const playingCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of friends.data?.friends ?? []) {
      const g = f.gameextrainfo?.trim();
      if (!g) continue;
      const k = normGame(g);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [friends.data]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // the 3D stage (three.js = 536KB) loads on idle, ONLY outside paper —
  // first paint stays light, the furniture fades in a beat later
  const stageCleanRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    attachInkConfetti();
  }, []);
  useEffect(() => {
    if (!stageOn) return;
    if (!canvasRef.current) return;
    let dead = false;
    const kick = () => {
      if (dead) return;
      import("./stage")
        .then((m) => {
          if (dead || !canvasRef.current) return;
          stageCleanRef.current = m.attachStage(canvasRef.current);
          m.setStageTheme(document.documentElement.dataset.theme ?? "paper");
          // launch race: the stage loads long after the first /api/friends
          // poll may have dispatched — replay the LATEST playing count so
          // the dust starts at the real level without waiting for a change.
          // Duplicate values are safe: the stage target assignment is
          // idempotent and never resets the drift or replays an animation.
          if (lastActivity.current !== null) {
            window.dispatchEvent(new CustomEvent("sketch-activity", { detail: lastActivity.current }));
          }
        })
        .catch(() => {});
    };
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
    if (ric) ric(kick);
    else window.setTimeout(kick, 900);
    // scrollytelling reveal (non-paper themes style the pre-vis state) with
    // a guaranteed-visible safety: if IO never fires everything reveals
    const all = [...document.querySelectorAll<HTMLElement>(".section[data-band]")];
    if (!("IntersectionObserver" in window)) {
      all.forEach((b) => b.classList.add("vis"));
      return () => {
        dead = true;
        stageCleanRef.current?.();
      };
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add("vis");
            io.unobserve(en.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.04 },
    );
    all.forEach((b) => io.observe(b));
    const safety = window.setTimeout(() => all.forEach((b) => b.classList.add("vis")), 1600);
    return () => {
      io.disconnect();
      window.clearTimeout(safety);
      dead = true;
      stageCleanRef.current?.();
    };
  }, [stageOn]);
  return (
    <>
      <a className="skip-link" href="#main">跳至正文</a>
      <TopBar live={liveSec} />
      <main id="main">
        <Hero friends={friends} />
        <BandErrorBoundary label="好友时段"><TodayBand dash={dash} onPick={setPick} /></BandErrorBoundary>
        <BandErrorBoundary label="动态与在线"><WireBand /></BandErrorBoundary>
        <BandErrorBoundary label="双周排行"><LadderBand /></BandErrorBoundary>
        <BandErrorBoundary label="我的时间"><MyTimeBand /></BandErrorBoundary>
        <BandErrorBoundary label="游戏库"><VaultBand /></BandErrorBoundary>
        <BandErrorBoundary label="更新与成就"><WorldBand /></BandErrorBoundary>
        <BandErrorBoundary label="共玩趋势"><RhythmBand /></BandErrorBoundary>
        <BandErrorBoundary label="游戏架"><ShelfBand live={playingCounts} /></BandErrorBoundary>
        <BandErrorBoundary label="共同游戏"><CommonBand /></BandErrorBoundary>
        <BandErrorBoundary label="场景漫游"><PortalBand /></BandErrorBoundary>
      </main>
      <SiteFooter />
      {stageOn && <InkRange />}
      {stageOn && <DeskChars counts={residentCounts} />}
      {stageOn && <canvas ref={canvasRef} className="stage-canvas" />}
      <TipLayer />
      {pick && <FriendDossier pick={pick} onClose={closeDossier} />}
      {/* watercolor edge-grain (forest/night ferns) + pixel posterize: one
          shared displacement/quantize filter pair referenced from theme.css */}
      <svg className="wc-defs" width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
        <defs>
          <filter id="wc-grain" x="-15%" y="-15%" width="130%" height="130%">
            <feTurbulence type="fractalNoise" baseFrequency="0.09 0.12" numOctaves="3" seed="11" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G" />
          </filter>
          {/* pixel dungeon: 5-step posterization quantizes every bitmap
              (avatars, covers) into retro palette bands */}
          <filter id="px-posterize">
            <feComponentTransfer>
              <feFuncR type="discrete" tableValues="0 0.22 0.44 0.66 0.88 1" />
              <feFuncG type="discrete" tableValues="0 0.22 0.44 0.66 0.88 1" />
              <feFuncB type="discrete" tableValues="0 0.22 0.44 0.66 0.88 1" />
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>
    </>
  );
}
