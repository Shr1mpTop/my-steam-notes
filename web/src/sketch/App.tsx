import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, ErrorInfo, ReactNode } from "react";
import { usePoll, dashboardPath } from "./api";
import type { BansResp, CoplayResp, FriendDetailResp, FriendHourlyMatrixResp, FriendHourlyRow, FriendPollsResp, FriendRow, GenreRow, GenresResp, HotWeekResp, LeaderboardsResp, LibraryValueResp, MeResp, MoversResp, NewsResp, NightOwlsResp, PlayDailyResp, PlayRhythmResp, PollsResp, PollState, PresenceTodayResp, RareAchievementsResp, SharedResp } from "./api";
import type { DashboardData } from "../types";
import { quartiles, levelOf, cellOpacity, hoursFmt, fmtClock, dispName, crayon, normGame } from "./sketchy";
import { WD_LABELS } from "./api";
import { subscribeTip, getTip, showTip, moveTip, hideTip, flashTip, tipShownAt } from "./tip";
import { Section, TopBar, SiteFooter, Hero } from "./shell";
import { SECTIONS, useAge } from "./sections";
import "./theme.css";

/* ═══════════════════════════════════════════════════════════════════
   STEAM·SKETCH — 好友动态数据台（纸墨版）
   main > section > .wrap；顶栏中文导航 + 九区目录；hero 三联 3/6/3。
   任何主题都不再挂载 three.js 舞台、墨迹彩屑与 rough 边框：主题切换只改变量。
   ═══════════════════════════════════════════════════════════════════ */

/* ── ink tooltip layer (sketch-native, follows the pointer) ── */
function TipLayer() {
  const tip = useSyncExternalStore(subscribeTip, getTip, getTip);
  useEffect(() => {
    const onScroll = () => hideTip();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  /* B3 touch lock: a flashed tip stays put until a tap outside it, Esc or
     scroll — the old 2.4 s auto-hide let the page's only detail vanish
     mid-read. The pointerdown that opens a flash is part of the same
     gesture, so events within 600 ms of the flash never dismiss it. */
  useEffect(() => {
    if (!tip.visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hideTip();
    };
    const onDown = (e: PointerEvent) => {
      if (Date.now() - tipShownAt() < 600) return;
      const t = e.target as Element | null;
      if (t?.closest?.(".ink-tip")) return;
      hideTip();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [tip.visible]);
  if (!tip.visible || tip.lines.length === 0) return null;
  const W = 300;
  const H = 34 + tip.lines.length * 20;
  /* §5: the tip keeps 12 px to every viewport edge, never under the fold */
  const x = Math.min(Math.max(12, tip.x + 16), window.innerWidth - W - 12);
  const y = Math.min(Math.max(12, tip.y + 16), window.innerHeight - H - 12);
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

/* `seed` drove the rough.js hand-drawn frame; A2 unmounted that frame (the
   stylesheet already hid it) and the prop stays in the type only, so the
   eighteen call sites keep compiling until B–D restructure the notes */
function Note({ dy, rot, title, hint, count, mark, frame, frameLabel, children }: {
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
      <div className="note-title">
        {title}
        {hint && <small>{hint}</small>}
        {count && <span className="count">{count}</span>}
      </div>
      {children}
    </article>
  );
}

/* ── section-level error boundary: one bad payload must never blank the page.
   The fallback re-creates the SAME stable shell through Section — original
   id / data-band / sec-h / h2 — around the error row, so a failed section
   keeps its anchor: the catalog, the top bar and #sXX deep links still land
   on it, the nine ids stay unique and the other eight keep rendering. The
   shell itself stays inside each band (moving it past the boundary would
   rewrite nine band roots); this is the §7 A2 equivalent shell for the
   failure branch only, never a second <section> beside a live one. ── */
/* ── E1 延迟订阅 (batch-E/e1-director REPORT §3): the nine section shells
   and their h2 titles stay on the first frame; a below-fold band only
   starts polling once it first comes NEAR the viewport. The latch is
   one-way — scrolling out never unloads or unsubscribes a band (滚出不卸
   载), a deep link or catalog jump activates its target immediately
   (landOnSection → 深链/键盘立即激活), and without IntersectionObserver
   the old always-on behaviour stays. A gated band renders its ordinary
   pre-data state (正在同步…, em dashes — the same UI any cold open shows
   before the first response) until its first real payload lands: nothing
   is blanked and no zero is invented. ── */
const NEAR_BAND_MARGIN = 800; /* px around the viewport that counts as 近屏 */
const nearBands = new Set<string>();
const nearBandWaiters = new Set<(id: string) => void>();
function activateNearBand(id: string): void {
  if (nearBands.has(id)) return;
  nearBands.add(id);
  nearBandWaiters.forEach((fn) => fn(id));
}
function useNearBand(id: string): boolean {
  const [near, setNear] = useState(() => nearBands.has(id));
  useEffect(() => {
    if (near) return; /* latched at first render — nothing to observe */
    if (nearBands.has(id)) {
      /* an earlier mount latched the band (boundary retry) or an earlier
         component of the same section did (s04's second hook): flip through
         a microtask — a synchronous setState inside the effect body is what
         the hooks lint forbids, and one microtask still lands before the
         first paint, so the band enables within this flush */
      queueMicrotask(() => setNear(true));
      return;
    }
    const onActivate = (active: string) => { if (active === id) setNear(true); };
    nearBandWaiters.add(onActivate);
    let io: IntersectionObserver | null = null;
    /* the band may already sit on screen while this child effect runs (a
       deep link lands in the parent's mount effect right after this): one
       synchronous rect check latches within this flush, the observer only
       covers later scrolling — 近屏首次订阅, never an observer-frame late */
    const el = document.getElementById(id);
    const r = el?.getBoundingClientRect();
    const m = NEAR_BAND_MARGIN;
    if (!el || !("IntersectionObserver" in window) || (r && r.top < window.innerHeight + m && r.bottom > -m)) {
      activateNearBand(id);
    } else {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((en) => en.isIntersecting)) {
            io?.disconnect();
            activateNearBand(id);
          }
        },
        { rootMargin: `${m}px 0px ${m}px 0px` },
      );
      io.observe(el);
    }
    return () => {
      nearBandWaiters.delete(onActivate);
      io?.disconnect();
    };
  }, [id, near]);
  return near;
}

/* ── arrival at a section. Only the nine section hashes (#s01…#s09) are
   handled; the native hrefs, history, #main and #top stay as they are —
   the browser scrolls, this only makes sure the section's top sits at the
   viewport top and its h2 (tabIndex -1) receives a scroll-free focus. ── */
function sectionIdFor(hash: string): string | null {
  const id = hash.replace(/^#/, "");
  return SECTIONS.some((s) => s.id === id) ? id : null;
}
function focusSectionTitle(id: string): void {
  document.getElementById(id)?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
}
function landOnSection(hash: string): boolean {
  const id = sectionIdFor(hash);
  const sec = id ? document.getElementById(id) : null;
  if (!id || !sec) return false;
  activateNearBand(id); /* E1: a jump lands on real content, never a pending shell */
  window.scrollTo(0, Math.round(sec.getBoundingClientRect().top + window.scrollY));
  focusSectionTitle(id);
  return true;
}

/* Focus bookkeeping across the swap: the element that held focus when the
   throw happened is captured while the old DOM is still in place. When the
   swap drops that focus (its node is gone), the fallback gives it back to
   the same section's title — or to the new retry button when the retry
   itself failed again. A user whose focus sits elsewhere is never pulled
   in, and a keyboard retry that renders cleanly lands on this section's
   title. ── */
let focusAtThrow: Element | null = null;
type BoundaryProps = { no: string; label: string; children: ReactNode };
type BoundaryState = { failed: boolean };

class BandErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state = { failed: false };
  // the retry was pressed while its button held focus: the outcome owes
  // focus back to this section — the title on success, the button on a
  // second failure
  private retryFocus = false;

  static getDerivedStateFromError(): BoundaryState {
    focusAtThrow = document.activeElement;
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[steam-sketch] ${this.props.label} 区块渲染失败`, error, info);
  }

  componentDidUpdate(_prev: Readonly<BoundaryProps>, prev: BoundaryState) {
    // the retry rendered the band without throwing: land on its title
    if (prev.failed && !this.state.failed && this.retryFocus) {
      this.retryFocus = false;
      focusAtThrow = null;
      focusSectionTitle(`s${this.props.no}`);
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { no, label } = this.props;
    return (
      <Section no={no} title={label}>
        <div
          className="wire-row"
          role="alert"
          ref={(el) => {
            if (!el) return;
            const wantButton = this.retryFocus;
            const hadIt = focusAtThrow instanceof HTMLElement && focusAtThrow.closest("section")?.id === `s${no}`;
            this.retryFocus = false;
            focusAtThrow = null;
            if (!wantButton && !hadIt) return;
            const target = wantButton
              ? el.querySelector<HTMLButtonElement>("button")
              : el.closest("section")?.querySelector<HTMLElement>("h2") ?? null;
            target?.focus({ preventScroll: true });
          }}
        >
          <span className="gm">{label}暂时无法显示 · 数据格式异常</span>
          <button
            type="button"
            className="idle-toggle"
            onClick={(e) => {
              // only a press on the focused button moves focus afterwards
              this.retryFocus = document.activeElement === e.currentTarget;
              this.setState({ failed: false });
            }}
          >
            重试本节
          </button>
        </div>
      </Section>
    );
  }
}

/* ── shared request-state presentation (A3) ──
   One decision order for MeNote (#s01) and LadderBand (#s03):
   response shape → usable snapshot → failure / format anomaly → freshness →
   real emptiness. PollState keeps the last good payload when a refresh fails
   (updatedAt is the local success time, never proof the collector is
   online); a missing or malformed payload is never guessed as 0 or 离线. ── */
const CN_TZ = "Asia/Shanghai";
const SNAPSHOT_TTL_MIN = 24 * 60;

type AgeTick = { stamp: string; mins: number | null; cls: string };
type Shape<T> = { value: T | null; problem: string | null };
type StateTone = "ok" | "warn" | "bad" | "";

interface Freshness {
  known: boolean;
  mins: number | null;
  clock: string;
  dateTime: string;
  short: string;
  sameDay: boolean;
  cls: string;
  current: boolean;
  expired: boolean;
}

/* useAge ticks every 30 s and gives the coarse bucket (<2 / 2–<15 / >=15
   min); this adds the explicit UTC+8 calendar date, the >=24 h expiry and
   the same-day check so old snapshots are never labelled current. */
function readFreshness(updatedAt: number, age: AgeTick, failed: boolean): Freshness {
  const empty: Freshness = { known: false, mins: null, clock: "", dateTime: "", short: "", sameDay: false, cls: "", current: false, expired: false };
  if (!updatedAt || !Number.isFinite(updatedAt) || age.mins == null) return empty;
  const d = new Date(updatedAt);
  if (Number.isNaN(d.getTime())) return empty;
  const day = d.toLocaleDateString("en-CA", { timeZone: CN_TZ });
  const clock = d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: CN_TZ });
  const parts = day.split("-");
  const short = `${Number(parts[1])} 月 ${Number(parts[2])} 日 ${clock}`;
  const sameDay = day === new Date().toLocaleDateString("en-CA", { timeZone: CN_TZ });
  const expired = age.mins >= SNAPSHOT_TTL_MIN;
  return {
    known: true,
    mins: age.mins,
    clock,
    dateTime: `${day} ${clock} UTC+8`,
    short,
    sameDay,
    cls: age.cls,
    current: !failed && !expired && sameDay && age.mins < 2,
    expired,
  };
}

/* Freshness sentence for a usable snapshot. Current data says 同步于 HH:mm;
   an old snapshot is downgraded (minutes / hours / 非今日); >=24 h prints
   the full date + UTC+8 + 已过期; a missing timestamp says 时间未知; a
   failed refresh keeps the old values and says 更新失败 with the last local
   sync time instead of pretending to be live. */
function freshnessNote(f: Freshness, failed: boolean): { text: string; tone: StateTone } {
  if (failed) {
    if (!f.known) return { text: "更新失败 · 时间未知", tone: "bad" };
    if (f.expired) return { text: `更新失败 · 上次同步 ${f.dateTime} · 已过期`, tone: "bad" };
    return { text: `更新失败 · 上次同步 ${f.short}`, tone: "bad" };
  }
  if (!f.known) return { text: "时间未知 · 上次记录", tone: "warn" };
  if (f.current) return { text: `同步于 ${f.clock}`, tone: "ok" };
  if (f.expired) return { text: `上次同步 ${f.dateTime} · 已过期`, tone: "bad" };
  if (!f.sameDay) return { text: `上次同步 ${f.short} · 非今日记录`, tone: "bad" };
  const ago = f.mins != null && f.mins >= 60 ? `${Math.floor(f.mins / 60)} 小时前` : `${f.mins ?? 0} 分钟前`;
  return { text: `上次同步 ${f.clock} · ${ago}`, tone: f.cls === "fresh-warm" ? "warn" : "bad" };
}

interface PollStatus {
  waiting: boolean;
  usable: boolean;
  formatProblem: string | null;
  failedEmpty: boolean;
  refreshFailed: boolean;
  current: boolean;
  fresh: Freshness;
}

/* Shape comes before failure: a present payload that yields no usable
   snapshot (including a successful JSON null, which still stamps updatedAt)
   is a format problem — never a known empty collection or a fabricated zero.
   Without any payload, updatedAt === 0 means queued/loading while an error
   means a no-cache failure. */
function pollStatus(
  poll: { data: unknown; error: string | null; updatedAt: number },
  shape: Shape<unknown>,
  age: AgeTick,
): PollStatus {
  const hasPayload = poll.data !== null && poll.data !== undefined;
  const usable = hasPayload && shape.value !== null;
  const failed = poll.error != null;
  const formatProblem = !usable && (hasPayload || poll.updatedAt > 0) ? shape.problem ?? "响应为空" : null;
  const waiting = !usable && formatProblem === null && !failed;
  const failedEmpty = !usable && formatProblem === null && failed;
  const fresh = readFreshness(usable ? poll.updatedAt : 0, age, failed);
  return {
    waiting,
    usable,
    formatProblem,
    failedEmpty,
    refreshFailed: usable && failed,
    current: usable && fresh.current,
    fresh,
  };
}

/* Visible state/freshness line shared by both notes. Not a live region:
   the sync time changes on quiet polls, and announcements stay reserved for
   user actions and real failures. */
function StateLine({ tone, children }: { tone: StateTone; children: ReactNode }) {
  const cls = tone === "ok" ? "fresh-ok" : tone === "warn" ? "fresh-warm" : tone === "bad" ? "fresh-stale" : "";
  return (
    <p
      data-state-line=""
      className={cls}
      style={{ margin: "8px 0 0", fontSize: 12.5, lineHeight: 1.5, color: tone ? undefined : "var(--ink-3)", overflowWrap: "anywhere" }}
    >
      {children}
    </p>
  );
}

/* ── /api/bans runtime shape validation: {} or missing fields is an error,
   never a clean-bill claim and never an uncaught render exception ── */
type BansView = {
  checked: number;
  flagged: number;
  flaggedFriends: { steamid: string; name: string; daysSinceLastBan: number | null; kind: string }[];
};

function normalizeBans(raw: unknown): { data: BansView | null; problem: string | null } {
  if (raw == null) return { data: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { data: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  const checked = r.checked;
  if (typeof checked !== "number" || !Number.isInteger(checked) || checked < 0) {
    return { data: null, problem: "缺少 checked 计数" };
  }
  const flagged = r.flagged;
  if (typeof flagged !== "number" || !Number.isInteger(flagged) || flagged < 0) {
    return { data: null, problem: "缺少 flagged 计数" };
  }
  if (flagged > checked) {
    return { data: null, problem: "flagged 计数大于 checked" };
  }
  if (!Array.isArray(r.flagged_friends)) return { data: null, problem: "缺少 flagged_friends 列表" };
  if (r.flagged_friends.length !== flagged) {
    return { data: null, problem: "flagged_friends 名单与 flagged 计数不符" };
  }
  const flaggedFriends: BansView["flaggedFriends"] = [];
  for (const item of r.flagged_friends) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { data: null, problem: "flagged_friends 条目格式异常" };
    }
    const b = item as Record<string, unknown>;
    if (typeof b.steamid !== "string" || !b.steamid) {
      return { data: null, problem: "flagged_friends 缺少 steamid" };
    }
    const rawDays = b.days_since_last_ban;
    let days: number | null = null;
    if (typeof rawDays === "number") {
      if (!Number.isFinite(rawDays) || rawDays < 0) return { data: null, problem: "flagged_friends 封禁天数异常" };
      days = rawDays;
    } else if (rawDays != null) {
      return { data: null, problem: "flagged_friends 封禁天数异常" };
    }
    /* record type is display-only (community/VAC/game/economy flags from
       the same row): unexpected shapes here are ignored, never a payload
       rejection — the strict null/contradiction gates above stay untouched */
    const kinds: string[] = [];
    if (b.community_banned === 1 || b.community_banned === true) kinds.push("社区封禁");
    if (b.vac_banned === 1 || b.vac_banned === true) {
      kinds.push(`VAC${typeof b.num_vac_bans === "number" && b.num_vac_bans > 1 ? ` ×${b.num_vac_bans}` : ""}`);
    }
    if (typeof b.num_game_bans === "number" && Number.isFinite(b.num_game_bans) && b.num_game_bans > 0) {
      kinds.push(`游戏封禁 ×${b.num_game_bans}`);
    }
    if (typeof b.economy_ban === "string" && b.economy_ban && b.economy_ban.toLowerCase() !== "none") {
      kinds.push("经济封禁");
    }
    flaggedFriends.push({
      steamid: b.steamid,
      name: typeof b.name === "string" && b.name ? b.name : b.steamid,
      daysSinceLastBan: days,
      kind: kinds.length ? kinds.join(" · ") : "记录在案",
    });
  }
  return { data: { checked, flagged, flaggedFriends }, problem: null };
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
  if (!Array.isArray(f.gsets)) return [];
  for (const set of f.gsets) {
    if (!Array.isArray(set)) continue;
    for (const g of set) {
      if (!g || typeof g !== "object") continue;
      if (typeof g.game !== "string" || !g.game) continue;
      if (typeof g.minutes !== "number" || !Number.isFinite(g.minutes) || g.minutes <= 0) continue;
      acc.set(g.game, (acc.get(g.game) ?? 0) + g.minutes);
    }
  }
  return [...acc.entries()]
    .map(([game, minutes]) => ({ game, minutes }))
    .sort((a, b) => b.minutes - a.minutes || a.game.localeCompare(b.game));
}

/* ── 01A · s01-private display math (PLAN §3): exact minutes in full words,
   the nice upper bound for the hourly total chart, and UTC+8 date labels.
   Scoped helpers on purpose — the page's other sections keep their own
   formats (the global hoursFmt stays untouched). ── */
/* exact minutes for the 01 ledger: 431 → 7 小时 11 分 · 60 → 1 小时 ·
   2 → 2 分 · tiny positives → 不足 1 分 · unusable → — */
function slotMins(v: number): string {
  if (!Number.isFinite(v) || v < 0) return "—";
  if (v > 0 && v < 1) return "不足 1 分";
  const mm = Math.round(v);
  if (mm < 60) return `${mm} 分`;
  const h = Math.floor(mm / 60);
  const m = mm % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}
const hh2 = (h: number) => String(h).padStart(2, "0");
/* 23 时的右边界显示 24:00（PLAN §3），其余整点右移 1 */
const endClock = (h: number) => (h === 23 ? "24" : hh2(h + 1));

/* 01C · per-person game ledger as an expandable plain-text list: full names
   and exact minutes are visible without hover; the first four rows also
   carry the pointer/tap tip, 「另 N 款」 really expands the rest. */
function GameList({ games, dayText, withWho }: { games: { game: string; minutes: number; who?: number }[]; dayText: string; withWho?: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? games : games.slice(0, 4);
  return (
    <ul className="s01-glist">
      {shown.map((g) => {
        const lines = [g.game, `${slotMins(g.minutes)} ${dayText}${withWho && g.who ? ` · ${g.who} 人玩过` : ""}`];
        return (
          <li key={g.game}>
            <button
              type="button" className="s01-gitem"
              onPointerEnter={(e) => { if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines); }}
              onPointerMove={(e) => { if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY); }}
              onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
              onClick={(e) => {
                const pt = e.nativeEvent as PointerEvent;
                if (pt.pointerType === "mouse") { hideTip(); return; }
                (e.currentTarget as HTMLElement).focus({ preventScroll: true });
                flashTip(e.clientX, e.clientY, lines);
              }}
            >
              {g.game}
              <b>{slotMins(g.minutes)}</b>
              {withWho && g.who ? <span className="s01-gwho">{g.who} 人玩过</span> : null}
            </button>
          </li>
        );
      })}
      {games.length > 4 && !all && (
        <li>
          <button type="button" className="s01-gmore" onClick={() => setAll(true)}>
            另 {games.length - 4} 款
          </button>
        </li>
      )}
    </ul>
  );
}

/* 01C · the range's main game for one person: hour mode reads the hour's
   gset aggregate (falls back to the cell's game name), all-day mode reads
   the day ledger's best — never refabricated from unknown detail. */
function personRangeGame(f: FriendHourlyRow, selHour: number | null): string | null {
  if (selHour != null) {
    const set = f.gsets?.[selHour];
    if (Array.isArray(set) && set.length) {
      const acc = new Map<string, number>();
      for (const g of set) {
        if (!g || typeof g !== "object") continue;
        if (typeof g.game !== "string" || !g.game) continue;
        if (typeof g.minutes !== "number" || !Number.isFinite(g.minutes) || g.minutes <= 0) continue;
        acc.set(g.game, (acc.get(g.game) ?? 0) + g.minutes);
      }
      let best: string | null = null;
      let bestMin = 0;
      for (const [g, m] of acc) if (m > bestMin) { best = g; bestMin = m; }
      if (best) return best;
    }
    return f.games[selHour] ?? null;
  }
  const t = dayGameTotals(f);
  if (t.length) return t[0].game;
  return f.games.find((g) => g) ?? null;
}
/* smallest 1/2/5 × 10^k not below v (chart upper bound U); 0 marks an
   unusable input so callers can fall back instead of drawing NaN */
function niceCeil(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 0;
  const exp = Math.floor(Math.log10(v));
  const base = Math.pow(10, exp);
  const m = v / base;
  const step = m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10;
  const out = step * base;
  return Number.isFinite(out) && out > 0 ? out : 0;
}
/* 12月29日 周二 — year prefix only after crossing a year boundary */
function cnDate(iso: string): string {
  const wd = WD_LABELS[new Date(`${iso}T12:00:00+08:00`).getUTCDay()];
  const yr = iso.slice(0, 4) === todayIso().slice(0, 4) ? "" : `${iso.slice(0, 4)}年`;
  return `${yr}${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日 周${wd}`;
}

/* ── 01 好友时段 — front page: self note + presence heat matrix ── */
type MePresence = {
  /** valid Steam personastate enum 0..6; null = missing/invalid code */
  state: number | null;
  stateProblem: "missing" | "invalid" | null;
  game: string;
  gameProblem: boolean;
  /** parsed latest_presence.timestamp (epoch ms, explicit offset required) */
  sampleAt: number | null;
  timeProblem: "missing" | "invalid" | null;
};

type MeView = {
  totalHours: number | null;
  twoWeekHours: number | null;
  libraryGames: number | null;
  presence: MePresence | null;
};

/* Small clock skew is tolerated when comparing a timestamp with "now"; a
   clearly future sample (or future local sync) is an anomaly, not 0 minutes
   old. useAge clamps negative ages to 0, so the future guard must run first. */
const ME_FUTURE_SKEW_MS = 2 * 60 * 1000;
const ME_PRESENCE_MIN = 0;
const ME_PRESENCE_MAX = 6;
/* Reading the wall clock in render is equivalent to todayIso() in TodayBand:
   both useAge hooks re-render this card every 30 s, so the derived bucket
   updates on the same tick. Kept in a helper for the hooks purity lint. */
function meNowMs(): number {
  return Date.now();
}

/* Server sample timestamps are ISO-8601 with an explicit timezone offset
   (the collector writes six fractional digits + +00:00 / +08:00; fixtures
   may use Z). Parse with our own range/calendar check so invalid dates never
   roll over; a missing offset is unknown, not browser-local time. */
function parseMeSampleTime(raw: unknown): { at: number | null; problem: "missing" | "invalid" | null } {
  if (typeof raw !== "string" || raw.trim() === "") return { at: null, problem: "missing" };
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(raw.trim());
  if (!m) return { at: null, problem: "invalid" };
  const Y = Number(m[1]), M = Number(m[2]), D = Number(m[3]);
  const H = Number(m[4]), Mi = Number(m[5]), S = Number(m[6]);
  if (M < 1 || M > 12 || D < 1 || D > 31 || H > 23 || Mi > 59 || S > 59) return { at: null, problem: "invalid" };
  const base = Date.UTC(Y, M - 1, D, H, Mi, S, 0);
  const check = new Date(base);
  if (check.getUTCFullYear() !== Y || check.getUTCMonth() !== M - 1 || check.getUTCDate() !== D) return { at: null, problem: "invalid" };
  let offsetMin = 0;
  if (m[8] !== "Z") {
    const oh = Number(m[8].slice(1, 3)), om = Number(m[8].slice(4, 6));
    if (oh > 23 || om > 59) return { at: null, problem: "invalid" };
    offsetMin = (m[8][0] === "-" ? -1 : 1) * (oh * 60 + om);
  }
  const fracMs = m[7] ? Number((m[7] + "000").slice(0, 3)) : 0;
  return { at: base + fracMs - offsetMin * 60000, problem: null };
}

/* Per-field validation: missing/invalid durations or inventory each stay
   "—" without discarding the other readings. Presence keeps both clocks:
   the sample timestamp is parsed with its timezone; personastate must be a
   known enum 0..6 (99/missing is unknown, never 在线/离线). */
function parseMe(raw: unknown): Shape<MeView> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const totalHours = num(r.total_hours);
  const twoWeekHours = num(r.two_week_hours);
  const libraryGames = num(r.library_games);
  let presence: MePresence | null = null;
  if (r.latest_presence && typeof r.latest_presence === "object" && !Array.isArray(r.latest_presence)) {
    const p = r.latest_presence as Record<string, unknown>;
    const rawState = p.personastate;
    const stateOk = typeof rawState === "number" && Number.isInteger(rawState) && rawState >= ME_PRESENCE_MIN && rawState <= ME_PRESENCE_MAX;
    const state = stateOk ? rawState : null;
    const stateProblem: MePresence["stateProblem"] = stateOk ? null : rawState == null ? "missing" : "invalid";
    const rawGame = p.gameextrainfo;
    const gameOk = rawGame == null || typeof rawGame === "string";
    const game = typeof rawGame === "string" ? rawGame.trim() : "";
    const parsedTime = parseMeSampleTime(p.timestamp);
    presence = { state, stateProblem, game, gameProblem: !gameOk, sampleAt: parsedTime.at, timeProblem: parsedTime.problem };
  }
  if (totalHours === null && twoWeekHours === null && libraryGames === null && presence === null) {
    return { value: null, problem: "缺少有效字段" };
  }
  return { value: { totalHours, twoWeekHours, libraryGames, presence }, problem: null };
}

type MeSample =
  | { kind: "missing" }
  | { kind: "future"; dateTime: string }
  | { kind: "ok"; at: number; mins: number; expired: boolean; sameDay: boolean; fresh: boolean; clock: string; dateTime: string; short: string };

function readMeSample(at: number | null, now: number, clockFallback: string): MeSample {
  if (!at || !Number.isFinite(at)) return { kind: "missing" };
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return { kind: "missing" };
  const day = d.toLocaleDateString("en-CA", { timeZone: CN_TZ });
  const clock = clockFallback || d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: CN_TZ });
  const parts = day.split("-");
  const short = `${Number(parts[1])} 月 ${Number(parts[2])} 日 ${clock}`;
  const dateTime = `${day} ${clock} UTC+8`;
  if (at - now > ME_FUTURE_SKEW_MS) return { kind: "future", dateTime };
  const mins = Math.max(0, Math.floor((now - at) / 60000));
  const sameDay = day === new Date(now).toLocaleDateString("en-CA", { timeZone: CN_TZ });
  const expired = mins >= SNAPSHOT_TTL_MIN;
  return { kind: "ok", at, mins, expired, sameDay, fresh: mins < 2, clock, dateTime, short };
}

function meSampleText(s: Extract<MeSample, { kind: "ok" }>): string {
  if (s.expired) return `采样 ${s.dateTime} · 已过期`;
  if (!s.sameDay) return `采样 ${s.short} UTC+8 · 非今日记录`;
  if (s.fresh) return `采样 ${s.clock}`;
  const ago = s.mins >= 60 ? `${Math.floor(s.mins / 60)} 小时前` : `${s.mins} 分钟前`;
  return `采样 ${s.clock} · ${ago}`;
}

/* Local sync wording mirrors the shared §5 buckets (<2 / 2–<15 / >=15 min /
   >=24 h) but adds a local future guard and UTC+8 on cross-day. */
function meLocalNote(f: Freshness, failed: boolean, anomaly: boolean): { text: string; tone: StateTone; current: boolean } {
  if (anomaly) return { text: "本地同步时间异常", tone: "bad", current: false };
  if (failed) {
    if (!f.known) return { text: "更新失败 · 时间未知", tone: "bad", current: false };
    if (f.expired) return { text: `更新失败 · 上次同步 ${f.dateTime} · 已过期`, tone: "bad", current: false };
    return { text: `更新失败 · 上次同步 ${f.short}`, tone: "bad", current: false };
  }
  if (!f.known) return { text: "时间未知 · 上次记录", tone: "warn", current: false };
  if (f.current) return { text: `同步于 ${f.clock}`, tone: "ok", current: true };
  if (f.expired) return { text: `上次同步 ${f.dateTime} · 已过期`, tone: "bad", current: false };
  if (!f.sameDay) return { text: `上次同步 ${f.short} UTC+8 · 非今日记录`, tone: "bad", current: false };
  const ago = f.mins != null && f.mins >= 60 ? `${Math.floor(f.mins / 60)} 小时前` : `${f.mins ?? 0} 分钟前`;
  return { text: `上次同步 ${f.clock} · ${ago}`, tone: f.cls === "fresh-warm" ? "warn" : "bad", current: false };
}

function MeNote({ dash }: { dash: DashboardData | null }) {
  const me = usePoll<MeResp>("/api/me", 30000, 8);
  const parsed = parseMe(me.data);
  const view = parsed.value;
  const p = view?.presence ?? null;
  const sampleAt = p?.sampleAt ?? 0;
  const age = useAge(me.updatedAt);
  const sampleTick = useAge(sampleAt); // unconditional: 30 s tick + sample clock
  const status = pollStatus(me, parsed, age);
  const avatar = dash?.player?.avatarfull;
  const now = meNowMs();
  const local = meLocalNote(status.fresh, status.refreshFailed, me.updatedAt > 0 && me.updatedAt > now + ME_FUTURE_SKEW_MS);
  const localCurrent = status.usable && local.current;
  const sample = readMeSample(p?.sampleAt ?? null, now, sampleTick.stamp);
  const stateCode = p && p.state !== null && p.stateProblem === null && !p.gameProblem ? p.state : null;

  let st = "状态未知";
  let lineText = "";
  let lineTone: StateTone = "";
  let healthy = false;

  if (status.waiting) {
    st = "正在同步…";
    lineText = "正在同步个人状态…";
  } else if (status.formatProblem !== null) {
    lineText = "个人状态数据格式异常 · 将自动重试";
    lineTone = "bad";
  } else if (status.failedEmpty) {
    lineText = "个人状态未能载入 · 将自动重试";
    lineTone = "bad";
  } else if (view) {
    if (p && stateCode !== null && sample.kind === "ok") {
      const game = p.game;
      const localPart = localCurrent ? "" : local.text;
      if (localCurrent && sample.fresh && sample.sameDay && !sample.expired && !status.refreshFailed) {
        healthy = true;
        st = game ? `▸ ${game}` : stateCode > 0 ? "在线" : "离线";
      } else {
        st = game ? "上次在玩" : stateCode > 0 ? "上次在线" : "上次离线";
        const parts: string[] = [];
        if (game) parts.push(`▸ ${game}`);
        parts.push(meSampleText(sample));
        if (localPart) parts.push(localPart);
        lineText = parts.join(" · ");
        const severe = status.refreshFailed || local.tone === "bad" || sample.expired || !sample.sameDay || sample.mins >= 15;
        lineTone = severe ? "bad" : "warn";
      }
    } else {
      const parts: string[] = ["状态未知"];
      if (!p) {
        parts.push("采样时间未知");
      } else {
        if (p.gameProblem) parts.push("采样字段格式异常");
        if (p.stateProblem === "missing") parts.push("采样状态码缺失");
        else if (p.stateProblem === "invalid") parts.push("采样状态码无效");
        if (sample.kind === "missing") parts.push("采样时间未知");
        else if (sample.kind === "future") parts.push(`采样时间异常（${sample.dateTime}）`);
        else parts.push(meSampleText(sample));
      }
      if (!localCurrent) parts.push(local.text);
      lineText = parts.join(" · ");
      const severe = status.refreshFailed || local.tone === "bad" || sample.kind === "future";
      lineTone = severe ? "bad" : "warn";
    }
  } else {
    lineText = "个人状态未能载入 · 将自动重试";
    lineTone = "bad";
  }
  return (
    /* 01B · 个人概览压成一行（窄屏可两行）：头像占位、本人状态、累计、
       双周、库存和原本的异常说明都在；上游判断与文案一字未动。 */
    <div className="s01-me" aria-busy={status.waiting || undefined}>
      {avatar
        ? <img className="s01-me-ava" src={avatar} alt="" referrerPolicy="no-referrer" width={184} height={184} loading="lazy" />
        : <span className="s01-me-ava s01-me-ph" aria-hidden="true" />}
      <span className="s01-me-main">
        <b className="s01-me-name">我</b>
        <span className="s01-me-st">{st}</span>
        <span className="s01-me-nums">
          <span>累计 {view && view.totalHours !== null ? hoursFmt(view.totalHours * 60) : "—"}</span>
          <span>双周 {view && view.twoWeekHours !== null ? hoursFmt(view.twoWeekHours * 60) : "—"}</span>
          <span>库存 {view && view.libraryGames !== null ? view.libraryGames : "—"}</span>
        </span>
      </span>
      {!healthy && <StateLine tone={lineTone}>{lineText}</StateLine>}
    </div>
  );
}

/* ── B2 matrix gate: validate the hourly matrix BEFORE any aggregation,
   sorting or row access. Today and every historical date pass the same
   gate against their own requested date/mode; a malformed payload
   becomes a visible unavailable state with retry, never a thrown
   boundary, never a 0 standing in for missing data. The live poll
   subscriptions stay mounted, so the next good payload restores the
   band and clears the state by itself. ── */
type MatrixPayload = {
  friends: FriendHourlyRow[];
  days: string[];
  from: string | null;
  to: string | null;
  now: Record<string, { game: string; ts: string }> | null;
};
type MatrixGate =
  | { ok: true; data: MatrixPayload }
  | { ok: false; reason: string };
function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function parseMatrix(raw: unknown, want: { mode: "day"; date: string } | { mode: "all" }): MatrixGate {
  if (!isPlainRecord(raw)) return { ok: false, reason: "响应不是对象" };
  if (raw.mode !== want.mode) return { ok: false, reason: want.mode === "day" ? "响应模式不是单日" : "响应模式不是全窗口" };
  if (want.mode === "day") {
    if (typeof raw.date !== "string" || !raw.date) return { ok: false, reason: "响应缺少日期" };
    if (raw.date !== want.date) return { ok: false, reason: "响应日期与所选日期不符" };
  } else if (raw.date != null) {
    return { ok: false, reason: "全窗口响应不应带日期" };
  }
  if (!Array.isArray(raw.friends)) return { ok: false, reason: "缺少 friends 列表" };
  if (!Array.isArray(raw.days)) return { ok: false, reason: "缺少 days 列表" };
  const days: string[] = [];
  for (const d of raw.days as unknown[]) {
    if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, reason: "days 列表格式异常" };
    const parsed = new Date(`${d}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== d) return { ok: false, reason: "days 列表格式异常" };
    days.push(d);
  }
  let from: string | null = null;
  let to: string | null = null;
  if (raw.from != null || raw.to != null) {
    if (typeof raw.from !== "string" || typeof raw.to !== "string") return { ok: false, reason: "时间范围格式异常" };
    const start = Date.parse(raw.from);
    const end = Date.parse(raw.to);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return { ok: false, reason: "时间范围无效" };
    from = raw.from;
    to = raw.to;
  }
  const friends: FriendHourlyRow[] = [];
  const seenIds = new Set<string>();
  for (const item of raw.friends as unknown[]) {
    if (!isPlainRecord(item)) return { ok: false, reason: "好友行不是对象" };
    if (typeof item.steamid !== "string" || !item.steamid) return { ok: false, reason: "好友行缺少 steamid" };
    if (seenIds.has(item.steamid)) return { ok: false, reason: "好友行 steamid 重复" };
    if (typeof item.name !== "string") return { ok: false, reason: "好友行缺少 name" };
    if (!Array.isArray(item.hours) || item.hours.length !== 24) return { ok: false, reason: "小时列表必须为 24 项" };
    const hours: number[] = [];
    let rowSum = 0;
    for (const v of item.hours as unknown[]) {
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return { ok: false, reason: "小时值必须为有限非负数" };
      hours.push(v);
      rowSum += v;
    }
    const total = item.total;
    if (typeof total !== "number" || !Number.isFinite(total) || total < 0) return { ok: false, reason: "总时长必须为有限非负数" };
    if (Math.abs(total - rowSum) > 1e-6) return { ok: false, reason: "总时长与逐小时求和不一致" };
    const rawGames = item.games;
    const games: (string | null)[] = Array.isArray(rawGames) && rawGames.length === 24
      ? rawGames.map((g: unknown) => (typeof g === "string" && g ? g : null))
      : Array.from({ length: 24 }, () => null);
    let gsets: FriendHourlyRow["gsets"];
    if (item.gsets !== undefined) {
      if (!Array.isArray(item.gsets) || item.gsets.length !== 24) return { ok: false, reason: "gsets 必须为 24 项" };
      const sets: { game: string; minutes: number }[][] = [];
      for (const cell of item.gsets as unknown[]) {
        if (!Array.isArray(cell)) return { ok: false, reason: "gsets 条目格式异常" };
        const list: { game: string; minutes: number }[] = [];
        for (const g of cell as unknown[]) {
          if (!isPlainRecord(g)) return { ok: false, reason: "gsets 条目格式异常" };
          if (typeof g.game !== "string" || !g.game || typeof g.minutes !== "number" || !Number.isFinite(g.minutes) || g.minutes < 0) {
            return { ok: false, reason: "gsets 条目格式异常" };
          }
          list.push({ game: g.game, minutes: g.minutes });
        }
        sets.push(list);
      }
      gsets = sets;
    }
    friends.push({
      steamid: item.steamid,
      name: item.name,
      avatar: typeof item.avatar === "string" ? item.avatar : "",
      hours,
      games,
      gsets,
      total,
    });
    seenIds.add(item.steamid);
  }
  let now: Record<string, { game: string; ts: string }> | null = null;
  if (raw.now != null) {
    if (!isPlainRecord(raw.now)) return { ok: false, reason: "now 字段格式异常" };
    now = {};
    for (const [k, v] of Object.entries(raw.now)) {
      if (isPlainRecord(v) && typeof v.game === "string" && typeof v.ts === "string") now[k] = { game: v.game, ts: v.ts };
    }
  }
  return { ok: true, data: { friends, days, from, to, now } };
}

function TodayBand({ dash, onPick, selHour, onHour }: {
  dash: DashboardData | null;
  onPick: (f: PickedFriend) => void;
  /** selected hour 0..23 — ONE state shared with the hero dial (B2) */
  selHour: number | null;
  onHour: (h: number | null) => void;
}) {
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
  // B2: validate first — the selected day and the window each pass their
  // own gate before any tally, sort or render; bad payload never reaches
  // the render tree (no boundary fallback, no 0 placeholder)
  const mGate = useMemo(() => parseMatrix(m.data, { mode: "day", date: sel }), [m.data, sel]);
  const allGate = useMemo(() => parseMatrix(all.data, { mode: "all" }), [all.data]);
  const mData = m.data != null && mGate.ok ? mGate.data : null;
  const mProblem = m.data != null ? (mGate.ok ? null : mGate.reason) : m.updatedAt > 0 && !m.error ? "响应为空" : null;
  const allData = all.data != null && allGate.ok ? allGate.data : null;
  const mPending = m.data == null && m.error == null && m.updatedAt === 0;
  /* 01A · 刷新失败但仍有校验通过的旧数据：旧图照画，读数区注明上次记录，
     实时标记随错误一起隐藏（实时性由 isToday && !m.error 双重把关）。 */
  const mStale = m.error != null && mData != null;
  /* 01A · 全期对照独立状态机（PLAN §4）：有效才画对照；等待/断源/格式坏
     各有文字；刷新失败保留旧对照并明确标「上次记录」——绝不拿初始化的
     24 个 0 假装对照行。 */
  const allStale = all.error != null && allData != null;
  const allState: "ok" | "waiting" | "failed" | "bad" =
    allData != null ? "ok"
    : all.data == null && !all.error && (all.updatedAt === 0 || all.fetching) ? "waiting"
    : all.data == null && all.error != null ? "failed"
    : "bad";
  const allReason = all.data != null
    ? (allGate.ok ? "" : allGate.reason)
    : (all.updatedAt > 0 && !all.error ? "响应为空" : all.error ?? "请求失败");
  // retained window: every distinct poll date the server knows (window
  // fetch first — it's cached/snapshotted and answers even while the
  // freshly-picked day is still in flight), plus today so the ledger is
  // navigable even before the day's first poll lands
  const navDays = useMemo(() => {
    const s = new Set<string>(allData?.days ?? []);
    for (const d of mData?.days ?? []) s.add(d);
    s.add(today);
    return [...s].sort();
  }, [allData, mData, today]);
  const friends = useMemo(
    () => [...(mData?.friends ?? [])].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    [mData],
  );
  // day tally: what EVERYONE played that day, minutes-weighted
  const tally = useMemo(() => {
    const acc = new Map<string, { game: string; minutes: number; who: Set<string> }>();
    for (const f of friends) {
      for (const g of dayGameTotals(f)) {
        const a = acc.get(g.game) ?? { game: g.game, minutes: 0, who: new Set<string>() };
        a.minutes += g.minutes;
        /* 01A：参与者按 steamid 去重计数——同名好友是两个人 */
        a.who.add(f.steamid);
        acc.set(g.game, a);
      }
    }
    return [...acc.values()].sort((a, b) => b.minutes - a.minutes || a.game.localeCompare(b.game));
  }, [friends]);
  const sum = useMemo(() => friends.reduce((a, f) => a + f.total, 0), [friends]);
  const dOk = Number.isFinite(sum);
  /* 01A · 全天汇总三口径（PLAN §3）：D = Σ f.total（含本人）、
     P = count(f.total > 0)（含本人）、H[h] = Σ f.hours[h]。加总后再验
     有限性：聚合溢出时相关读数写「—」，不用编造数字顶位。 */
  const players = friends.filter((f) => f.total > 0).length;
  const toClock = mData?.to ? fmtClock(mData.to) : "—";
  const fromClock = mData?.from ? fmtClock(mData.from) : "—";
  /* 01C · 全期对照序列：同一小时求累计、共用该序列自己的零轴与上限，
     独立于当日总图；只在今天提供。 */
  const W = useMemo(() => {
    const totals = Array.from({ length: 24 }, () => 0);
    for (const f of allData?.friends ?? []) f.hours.forEach((v, h) => { totals[h] += v; });
    return totals;
  }, [allData]);
  const H = useMemo(() => {
    const out = Array.from({ length: 24 }, () => 0);
    for (const f of friends) f.hours.forEach((v, h) => { out[h] += v; });
    return out;
  }, [friends]);
  const hOk = H.every((v) => Number.isFinite(v));
  const wOk = W.every((v) => Number.isFinite(v));
  const WU = wOk ? Math.max(1, niceCeil(Math.max(...W))) : 0;
  /* B2 选时: the picked hour is one state for the hero dial, this slider,
     the matrix guide line and the readouts — Σ across everyone for that
     hour (incl. me) plus the hour's dominant game. Historical days keep
     the same hour; the hero itself always shows today. */
  /* 01A：小时总量一律经 H 读取（与总图同源），不再各处独立求和 */
  const hourSum = useMemo(() => (selHour == null ? 0 : H[selHour]), [H, selHour]);
  const hourTop = useMemo(() => {
    if (selHour == null) return null;
    /* B2 合修（REVIEW #2）：主要游戏按 gsets[h] 逐游戏累加已知分钟，不再把
       整小时记给单人第一款（同一小时我 Alpha 31 + Beta 29、好友 Beta 45 →
       Beta 74 应为首）。小时总 Σ 仍取 hours[h]；缺明细的行不补算缺口。 */
    const acc = new Map<string, number>();
    for (const f of friends) {
      const set = f.gsets?.[selHour];
      if (!Array.isArray(set)) continue;
      for (const g of set) {
        if (!g || typeof g !== "object") continue;
        if (typeof g.game !== "string" || !g.game) continue;
        if (typeof g.minutes !== "number" || !Number.isFinite(g.minutes) || g.minutes <= 0) continue;
        acc.set(g.game, (acc.get(g.game) ?? 0) + g.minutes);
      }
    }
    let best: string | null = null;
    let bestMin = 0;
    for (const [g, m] of acc) if (m > bestMin) { best = g; bestMin = m; }
    return best;
  }, [friends, selHour]);
  const pickedDay = dayLabel(sel);
  // honesty gate: only validated rows for THIS requested date/mode render;
  // a malformed/mismatched payload stays unavailable until a good poll lands
  const statsOn = mData !== null;

  /* ── 01C · 名单只跟当前时间范围走（PLAN §3）：v = 全天 total 或所选小时
     hours[h]；主名单只放 v>0，按 v 降序、姓名升序、steamid 升序；分组和
     排序作用于副本。本人只认 steamid==="me"。 ── */
  const [view, setView] = useState<"slots" | "cmp">("slots");
  const slotsRef = useRef<HTMLButtonElement>(null);
  const cmpRef = useRef<HTMLButtonElement>(null);
  /* self row identification: ONLY the collector's own steamid "me" —
     a friend literally named "ME" must never be mistaken for self */
  const isMeRow = (f: FriendHourlyRow) => f.steamid === "me";
  const slotValue = (f: FriendHourlyRow) => (selHour == null ? f.total : f.hours[selHour]);
  const mainRows = useMemo(
    () => {
      const get = (f: FriendHourlyRow) => (selHour == null ? f.total : f.hours[selHour]);
      return friends
        .filter((f) => get(f) > 0)
        .sort((a, b) => get(b) - get(a) || a.name.localeCompare(b.name) || a.steamid.localeCompare(b.steamid));
    },
    [friends, selHour],
  );
  const otherHourRows = useMemo(
    () => {
      const get = (f: FriendHourlyRow) => (selHour == null ? f.total : f.hours[selHour]);
      return friends
        .filter((f) => f.total > 0 && get(f) === 0)
        .sort((a, b) => get(b) - get(a) || a.name.localeCompare(b.name) || a.steamid.localeCompare(b.steamid));
    },
    [friends, selHour],
  );
  const idleRows = useMemo(
    () => friends.filter((f) => f.total === 0 && f.steamid !== "me")
      .sort((a, b) => a.name.localeCompare(b.name) || a.steamid.localeCompare(b.steamid)),
    [friends],
  );
  /* 看时段满格：B = max(60, 全日所有个人小时值)；比时长分母：全天取全体
     有效行最大 total，选时取 B。聚合溢出时省比例条，精确数字照给。 */
  const B = Math.max(60, ...friends.flatMap((f) => f.hours), 0);
  const bOk = Number.isFinite(B) && B > 0;
  const denom = view === "cmp"
    ? (selHour == null
        ? (dOk ? Math.max(...friends.map((f) => f.total), 0) : 0)
        : B)
    : 0;
  const denomOk = Number.isFinite(denom) && denom > 0;
  /* 名称有歧义时以安全的身份后缀区分（同名不同账号） */
  const dupNames = useMemo(() => {
    const c = new Map<string, number>();
    for (const f of friends) {
      const n = dispName(f.name);
      c.set(n, (c.get(n) ?? 0) + 1);
    }
    return new Set([...c.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  }, [friends]);
  const dayText = isToday ? "今天" : pickedDay;
  const rangeText = selHour == null ? dayText : `${hh2(selHour)}:00–${endClock(selHour)}:00`;
  const [resetSeq, setResetSeq] = useState(0);
  const doReset = () => {
    if (day !== "today") { setDay("today"); setDayTry(0); }
    onHour(null);
    setView("slots");
    setDateOpen(false);
    setHourOpen(false);
    setResetSeq((n) => n + 1);
    dateMidRef.current?.focus({ preventScroll: true });
  };
  const onViewKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = e.key === "ArrowLeft" ? "slots" : "cmp";
    setView(next);
    (next === "slots" ? slotsRef : cmpRef).current?.focus({ preventScroll: true });
  };

  /* ── 01B 控制行与面板：日期 / 小时各一条固定控制行，中键展开单选面板，
     两面板互斥；方向键移动候选、Home/End 跳两端、Enter/Space 确认并收起、
     Esc 取消回触发器、点外或 Tab 离开自然收起。面板只滚自己，绝不动首页。 ── */
  const [dateOpen, setDateOpen] = useState(false);
  const [hourOpen, setHourOpen] = useState(false);
  const [dateCursor, setDateCursor] = useState<string>(sel);
  const [hourCursor, setHourCursor] = useState<number>(selHour ?? 0);
  const dateMidRef = useRef<HTMLButtonElement>(null);
  const hourMidRef = useRef<HTMLButtonElement>(null);
  const datePanelRef = useRef<HTMLDivElement>(null);
  const hourPanelRef = useRef<HTMLDivElement>(null);
  const dateOptRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const hourOptRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  /* first tap / Home on the still-zero native input fires no change event:
     commit 00 explicitly on pointer-up inside the first cell, and on Home */
  const rangeChanged = useRef(false);
  const canReset = day !== "today" || selHour != null || view !== "slots" || dateOpen || hourOpen;
  /* keep the cursor item inside its own panel (scrollTop math on the panel
     only — never scrollIntoView, never the page) */
  const seatList = (panel: HTMLElement | null, item: HTMLElement | null) => {
    if (!panel || !item) return;
    requestAnimationFrame(() => {
      const pb = panel.getBoundingClientRect();
      const ib = item.getBoundingClientRect();
      if (ib.top < pb.top + 4) panel.scrollTop += ib.top - pb.top - 4;
      else if (ib.bottom > pb.bottom - 4) panel.scrollTop += ib.bottom - pb.bottom + 4;
    });
  };

  /* ── 01B · 总图（PLAN §3 每小时总图）：H 的上限 U 取不小于 max(H) 的最小
     1/2/5×10^k；峰值常显（平峰列最早一项）；空态/错误无图时同一个滑杆
     落回常规可见轨道。 ── */
  const plotOk = statsOn && hOk;
  const U = plotOk ? Math.max(1, niceCeil(Math.max(...H))) : 0;
  const peak = useMemo(() => {
    if (!plotOk) return null;
    let bh = -1;
    let bv = 0;
    let tie = 1;
    for (let h = 0; h < 24; h++) {
      if (H[h] > bv) { bv = H[h]; bh = h; tie = 1; }
      else if (H[h] === bv && bv > 0) tie += 1;
    }
    return bh >= 0 && bv > 0 ? { h: bh, v: bv, tie } : null;
  }, [H, plotOk]);
  const hourPlayers = selHour == null ? 0 : friends.filter((f) => f.hours[selHour] > 0).length;
  const rangeValuetext = selHour == null
    ? `全天 · ${pickedDay}`
    : `${hh2(selHour)}:00 · ${pickedDay} · ${statsOn
        ? (hOk
            ? `${hourPlayers} 人 · ${hourPlayers > 0 ? slotMins(hourSum) : "没有游玩记录"}${hourTop ? ` · 主要 ${hourTop}` : ""}`
            : "数据合计溢出")
        : "数据待同步"}`;
  /* 常驻读数（role=status）：默认口径 / 选中反馈 / 三类空态 / 不可用，
     播报按提交结果 180ms 合并——滑动中视觉跟随，轮询没变化不重复播。 */
  const statusBusy = mPending || (m.data == null && m.fetching);
  const statusText = !statsOn
    ? (statusBusy
        ? `正在读取 ${pickedDay} 的记录…`
        : `这天的记录暂时不可用 · ${m.error ?? mProblem ?? "数据格式异常"}`)
    : friends.length === 0
      ? "当天没有采样记录"
      : !hOk || !dOk
        ? "数据合计溢出 · 部分读数不可用"
        : selHour == null
          ? (dOk && sum > 0 ? "全天 · 含本人 · 时长按采样估算" : "当天没有游玩记录")
          : (hOk && hourSum > 0
              ? `${hh2(selHour)}:00–${endClock(selHour)}:00 · ${hourPlayers} 人 · 合计 ${slotMins(hourSum)}${hourTop ? ` · 主要 ${hourTop}` : ""}`
              : "这个小时没有游玩记录");
  const [announce, setAnnounce] = useState("全天 · 含本人 · 时长按采样估算");
  useEffect(() => {
    const t = window.setTimeout(() => setAnnounce((prev) => (prev === statusText ? prev : statusText)), 180);
    return () => window.clearTimeout(t);
  }, [statusText]);

  /* 面板开合与键盘：光标先行、焦点随光标，Esc 回触发器，点外自然收起 */
  const openDatePanel = () => {
    if (dateOpen) { setDateOpen(false); return; }
    setHourOpen(false);
    setDateCursor(sel);
    setDateOpen(true);
  };
  const openHourPanel = () => {
    if (hourOpen) { setHourOpen(false); return; }
    setDateOpen(false);
    setHourCursor(selHour ?? 0);
    setHourOpen(true);
  };
  useEffect(() => {
    if (!dateOpen) return;
    const raf = requestAnimationFrame(() => {
      const el = dateOptRefs.current.get(dateCursor);
      el?.focus({ preventScroll: true });
      seatList(datePanelRef.current, el ?? null);
    });
    return () => cancelAnimationFrame(raf);
  }, [dateOpen, dateCursor]);
  useEffect(() => {
    if (!hourOpen) return;
    const raf = requestAnimationFrame(() => {
      const el = hourOptRefs.current.get(hourCursor);
      el?.focus({ preventScroll: true });
      seatList(hourPanelRef.current, el ?? null);
    });
    return () => cancelAnimationFrame(raf);
  }, [hourOpen, hourCursor]);
  useEffect(() => {
    if (!dateOpen && !hourOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.("#s01-date-list, #s01-date-btn, #s01-hour-grid, #s01-hour-btn")) return;
      setDateOpen(false);
      setHourOpen(false);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [dateOpen, hourOpen]);
  const onDateListKey = (e: React.KeyboardEvent) => {
    const idx = navDays.indexOf(dateCursor);
    if (e.key === "Escape") { e.preventDefault(); setDateOpen(false); dateMidRef.current?.focus({ preventScroll: true }); return; }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); setDateCursor(navDays[Math.max(0, idx - 1)]); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); setDateCursor(navDays[Math.min(navDays.length - 1, idx + 1)]); return; }
    if (e.key === "Home") { e.preventDefault(); setDateCursor(navDays[0]); return; }
    if (e.key === "End") { e.preventDefault(); setDateCursor(navDays[navDays.length - 1]); return; }
  };
  const onHourListKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); setHourOpen(false); hourMidRef.current?.focus({ preventScroll: true }); return; }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); setHourCursor(Math.max(0, hourCursor - 1)); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); setHourCursor(Math.min(23, hourCursor + 1)); return; }
    if (e.key === "Home") { e.preventDefault(); setHourCursor(0); return; }
    if (e.key === "End") { e.preventDefault(); setHourCursor(23); return; }
  };
  const pickDayFromPanel = (d: string) => {
    pickDay(d);
    setDateOpen(false);
    dateMidRef.current?.focus({ preventScroll: true });
  };
  const pickHourFromPanel = (h: number) => {
    onHour(h);
    setHourOpen(false);
    hourMidRef.current?.focus({ preventScroll: true });
  };
  /* 前后键到边界禁用时，焦点移到同组中键（PLAN §4 操作表） */
  const stepDay = (dir: -1 | 1) => {
    const idx = navDays.indexOf(sel);
    const next = navDays[idx + dir];
    if (!next) return;
    pickDay(next);
    if (navDays.indexOf(next) === (dir === -1 ? 0 : navDays.length - 1)) {
      dateMidRef.current?.focus({ preventScroll: true });
    }
  };
  const stepHour = (dir: -1 | 1) => {
    const target = selHour == null ? (dir === -1 ? 23 : 0) : selHour + dir;
    if (target < 0 || target > 23) return;
    onHour(target);
    if (target === (dir === -1 ? 0 : 23)) {
      hourMidRef.current?.focus({ preventScroll: true });
    }
  };
  const clearHour = () => {
    onHour(null);
    hourMidRef.current?.focus({ preventScroll: true });
  };
  /* R1 · 触摸手势意图隔离（REVIEW R1 + 复验 review-03 返修单）：原生滑杆刚
     触碰就发 input 并写共享小时，浏览器接管滚页后还可能迟到 change——竖滑
     因此改选小时并清空名单。触摸开始只记录指针、起点与原值（含全天 null）；
     意图未明或判定为竖滑时吞掉原生写入；轻点松手按落点提交，明确横拖按
     24 等列即时提交；竖滑还原原值，横拖取消时把共享选时一并还原（含全天
     null）。迟到保护只吞本次取消手势的事件：任何新指针按下、任何键盘选时
     都先解除，不再拦截后续独立的鼠标/键盘输入。鼠标、键盘、读屏与空态滑杆
     行为不变；全部逻辑挂在既有 input 上，不新增 Tab 停靠，不拦截整页滚动。 */
  const touchGesture = useRef<{
    pointerId: number;
    x: number;
    y: number;
    originHour: number | null;
    intent: "unset" | "horizontal" | "vertical";
    /** 原生输入最近试图写入的落点值——受控恢复会在吞掉 input 后把 DOM 值
        拉回 React 值，松手提交必须用它，不能读 DOM */
    nativeValue: number;
  } | null>(null);
  const lateChangeLatch = useRef(false);
  const onRangePointerDown = (e: React.PointerEvent<HTMLInputElement>) => {
    rangeChanged.current = false;
    // review-03 返修1：任何新指针按下（含鼠标）先解除旧取消手势的迟到保护
    lateChangeLatch.current = false;
    if (e.pointerType !== "touch") {
      touchGesture.current = null;
      return;
    }
    touchGesture.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, originHour: selHour, intent: "unset", nativeValue: Number(e.currentTarget.value) };
  };
  const onRangePointerMove = (e: React.PointerEvent<HTMLInputElement>) => {
    const g = touchGesture.current;
    if (!g || e.pointerType !== "touch" || e.pointerId !== g.pointerId || g.intent !== "unset") return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    if (Math.abs(dx) > Math.abs(dy) + 2) {
      g.intent = "horizontal";
      // 横拖确认：先提交此刻落点，补上意图未明期间吞掉的写入，此后逐列即时提交
      g.nativeValue = Number(e.currentTarget.value);
      rangeChanged.current = true;
      onHour(g.nativeValue);
    } else if (Math.abs(dy) > Math.abs(dx) + 2) {
      g.intent = "vertical";
    }
  };
  const settleTouchGesture = (input: HTMLInputElement, g: NonNullable<typeof touchGesture.current>) => {
    if (g.intent === "vertical") {
      // 竖滑/取消：还原原值（null → 0 即全天），并忽略该手势迟到的 change
      input.value = String(g.originHour ?? 0);
      lateChangeLatch.current = true;
      return;
    }
    // 轻点（含极小位移）：按落点提交一次——用吞掉时记下的原生落点值，
    // 不能读 DOM（受控恢复已把它拉回旧值）
    lateChangeLatch.current = false;
    rangeChanged.current = true;
    onHour(g.nativeValue);
  };
  const onRangePointerUp = (e: React.PointerEvent<HTMLInputElement>) => {
    const g = touchGesture.current;
    if (e.pointerType === "touch") {
      if (!g || e.pointerId !== g.pointerId) return;
      touchGesture.current = null;
      if (g.intent === "horizontal") return; // 拖选已即时提交
      settleTouchGesture(e.currentTarget, g);
      return;
    }
    // 鼠标：首次点按 00 / 松手命中首格仍无 change 时，明确提交一次（原行为）
    if (rangeChanged.current) return;
    if (selHour == null && Number(e.currentTarget.value) === 0) onHour(0);
  };
  const onRangePointerCancel = (e: React.PointerEvent<HTMLInputElement>) => {
    const g = touchGesture.current;
    if (!g || e.pointerType !== "touch" || e.pointerId !== g.pointerId) return;
    touchGesture.current = null;
    if (g.intent === "horizontal") {
      // review-03 返修2：横拖已通过 onHour 改过共享选时——取消必须同步还原
      // 共享状态（null 保留全天含义），只写 DOM 会立刻被受控值拉回拖后值
      e.currentTarget.value = String(g.originHour ?? 0);
      lateChangeLatch.current = true;
      onHour(g.originHour);
      return;
    }
    g.intent = "vertical";
    settleTouchGesture(e.currentTarget, g);
  };
  const onRangeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const g = touchGesture.current;
    if (lateChangeLatch.current) return; // 取消手势的迟到 change：忽略
    if (g && (g.intent === "unset" || g.intent === "vertical")) {
      // 意图未明/竖滑：隔离原生写入，但记下原生落点，供松手按落点提交
      g.nativeValue = Number(e.target.value);
      return;
    }
    rangeChanged.current = true;
    onHour(Number(e.target.value));
  };
  const onRangeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // review-03 返修1：键盘选时前解除取消手势的迟到保护，不再拦截后续键盘
    lateChangeLatch.current = false;
    if (selHour == null && e.key === "Home") {
      e.preventDefault();
      onHour(0);
    }
  };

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
  // return focus to the resident date key (PLAN §4 状态与文案)
  const retryDay = () => {
    if (m.fetching) return;
    setDayTry((n) => n + 1);
    dateMidRef.current?.focus({ preventScroll: true });
  };
  const openDossier = (f: FriendHourlyRow) => {
    const wrow = allData?.friends.find((x) => x.steamid === f.steamid);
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
  /* 01C · 名单行：好友主行是真实的整行 button（可访问名含人名、范围、
     时长、主要游戏与「打开档案」），本人同构静态行；游戏展开键放在同级，
     绝不按钮套按钮；打开档案前先让按钮获得焦点并关闭提示。 */
  const renderPerson = (f: FriendHourlyRow, zeroNote: boolean) => {
    const isMe = isMeRow(f);
    const v = slotValue(f);
    const games = dayGameTotals(f);
    const status = isToday && !m.error ? mData?.now?.[f.steamid] : undefined;
    const live = status && currentFriendSample(parseMeSampleTime(status.ts).at, meNowMs()) ? status.game : undefined;
    const rangeGame = personRangeGame(f, selHour);
    const ambiguous = !isMe && dupNames.has(dispName(f.name));
    const nameTag = `${dispName(f.name)}${ambiguous ? ` · 账号 ${f.steamid.slice(-4)}` : ""}`;
    const label = isMe
      ? `${nameTag} · 我 · ${rangeText} · ${slotMins(v)}${rangeGame ? ` · 主要 ${rangeGame}` : ""}`
      : `${nameTag} · ${rangeText} · ${slotMins(v)}${rangeGame ? ` · 主要 ${rangeGame}` : ""} · 打开档案`;
    const bars = view === "slots" ? (
      <span className="s01-pbars" aria-hidden="true">
        {f.hours.map((bv, h) => (
          <span key={h} className={`s01-pc${selHour === h ? " sel" : ""}`}>
            {bv > 0 && bOk && <i style={{ height: `${(bv / B) * 100}%` }} />}
          </span>
        ))}
      </span>
    ) : (
      <span className="s01-cbar" aria-hidden="true">
        {v > 0 && denomOk && <i style={{ width: `${(v / denom) * 100}%` }} />}
      </span>
    );
    return (
      <div key={f.steamid} className={`s01-person${isMe ? " is-me" : ""}`}>
        {isMe ? (
          <div className="s01-prow" aria-label={label}>
            <span className="s01-pid">
              {f.avatar ? <img className="s01-pava" src={f.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
              <b className="s01-pnm">{nameTag}<span className="s01-who"> · 我</span></b>
              {live && <span className="s01-live">正在玩 · {live}</span>}
              {rangeGame && <span className="s01-pg">{rangeGame}</span>}
              {zeroNote && <span className="s01-pg s01-pzero">本小时 0 分 · 全天 {slotMins(f.total)}</span>}
            </span>
            {bars}
            <span className="s01-pval">{slotMins(v)}</span>
          </div>
        ) : (
          <button
            type="button" className="s01-prow" aria-label={label}
            onClick={(e) => {
              (e.currentTarget as HTMLElement).focus({ preventScroll: true });
              hideTip();
              openDossier(f);
            }}
          >
            <span className="s01-pid">
              {f.avatar ? <img className="s01-pava" src={f.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
              <b className="s01-pnm">{nameTag}</b>
              {live && <span className="s01-live">正在玩 · {live}</span>}
              {rangeGame && <span className="s01-pg">{rangeGame}</span>}
              {zeroNote && <span className="s01-pg s01-pzero">本小时 0 分 · 全天 {slotMins(f.total)}</span>}
            </span>
            {bars}
            <span className="s01-pval">{slotMins(v)}</span>
            <svg className="s01-chev" viewBox="0 0 8 12" aria-hidden="true"><path d="M1.5 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        )}
        {games.length > 0 && (
          <details className="s01-fold s01-pgwrap" key={`pg-${f.steamid}-${resetSeq}`}>
            <summary>游戏 {games.length} 款</summary>
            <GameList games={games} dayText={dayText} />
          </details>
        )}
      </div>
    );
  };

  return (
    <Section no="01" title="好友时段" tall>
      {/* 01C：去掉 01 内部左右双卡与重复标题 —— 一块平面，MeNote 一行 + 操作区 */}
      <MeNote dash={dash} />
      <div className="s01-ops" role="group" aria-label="好友时段：选日期、看每小时累计、选小时、切换名单视图、打开好友档案">
          {/* ── 01B 日期行：前后键 + 中键面板 + 今天 + 采样时间（UTC+8） ── */}
          <div className="s01-ctl" data-kind="date" role="group" aria-label="选择日期">
            <button
              type="button" className="s01-edge"
              disabled={navDays.indexOf(sel) <= 0}
              aria-label={`上一天 ${cnDate(navDays[Math.max(0, navDays.indexOf(sel) - 1)] ?? sel)}（${navDays[Math.max(0, navDays.indexOf(sel) - 1)] ?? sel}）`}
              onClick={() => stepDay(-1)}
            >‹</button>
            <button
              type="button" ref={dateMidRef} id="s01-date-btn" className="s01-mid"
              aria-expanded={dateOpen} aria-controls="s01-date-list"
              onClick={openDatePanel}
              onKeyDown={(e) => {
                // 关闭态中键：←/→、Home/End 沿用直接换日，焦点留中键（§4）
                if (dateOpen) return;
                if (e.key === "ArrowLeft") { e.preventDefault(); stepDay(-1); }
                else if (e.key === "ArrowRight") { e.preventDefault(); stepDay(1); }
                else if (e.key === "Home") { e.preventDefault(); pickDay(navDays[0]); }
                else if (e.key === "End") { e.preventDefault(); pickDay(navDays[navDays.length - 1]); }
              }}
            >
              <span className="s01-mid-t">{cnDate(sel)}</span>
              <svg className="s01-caret" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            </button>
            <button
              type="button" className="s01-edge"
              disabled={navDays.indexOf(sel) >= navDays.length - 1}
              aria-label={`下一天 ${cnDate(navDays[Math.min(navDays.length - 1, navDays.indexOf(sel) + 1)] ?? sel)}（${navDays[Math.min(navDays.length - 1, navDays.indexOf(sel) + 1)] ?? sel}）`}
              onClick={() => stepDay(1)}
            >›</button>
            <button type="button" className="s01-now" onClick={() => pickDay(today)}>今天</button>
            <span className="s01-sampled">
              {!statsOn || !mData?.to
                ? "采样时间未知"
                : isToday
                  ? `采样至 ${toClock} · UTC+8`
                  : (fromClock !== "—" ? `${fromClock}–${toClock}` : `采样至 ${toClock}`) + " · UTC+8"}
            </span>
          </div>
          {dateOpen && (
            <div
              className="s01-panel" id="s01-date-list" role="listbox" aria-label="选择日期"
              ref={datePanelRef} tabIndex={-1}
              onKeyDown={onDateListKey}
              onBlur={(e) => {
                const n = e.relatedTarget as Element | null;
                if (n && (e.currentTarget.contains(n) || dateMidRef.current?.contains(n))) return;
                setDateOpen(false);
              }}
            >
              {navDays.map((d) => (
                <button
                  key={d} type="button" role="option"
                  ref={(el) => { if (el) dateOptRefs.current.set(d, el); else dateOptRefs.current.delete(d); }}
                  aria-selected={d === sel}
                  tabIndex={d === dateCursor ? 0 : -1}
                  onClick={() => pickDayFromPanel(d)}
                  aria-label={`${dayLabel(d)}（${d}）`}
                >
                  {dayLabel(d)}
                </button>
              ))}
            </div>
          )}
          {/* ── 01B 总图：24 根共零基线，纵轴 0/U÷2/U，峰值常显；图面是一个
              原生滑杆（首尾中心对准第 0/23 根），空态/错误落回可见轨道 ── */}
          <div className="s01-chart" role="img" aria-label="所选日期每小时累计游玩分钟，含本人">
            <div className="s01-sum">
              <div className="s01-sum-n">{statsOn && dOk ? `全天 ${slotMins(sum)}` : "全天 —"}</div>
              <div className="s01-sum-p">{statsOn && dOk ? `${players} 人玩过` : "— 人玩过"}</div>
            </div>
            <div className="s01-plotwrap">
              <div className="s01-yaxis" aria-hidden="true">
                <span>{plotOk ? `${U} 分` : ""}</span>
                <span>{plotOk && U !== 1 ? U / 2 : ""}</span>
                <span>0</span>
              </div>
              <div className="s01-plot" data-fb={!plotOk || undefined}>
                {plotOk && (
                  <>
                    <i className="s01-gridline" style={{ top: "0%" }} aria-hidden="true" />
                    {U !== 1 && <i className="s01-gridline" style={{ top: "50%" }} aria-hidden="true" />}
                    {H.map((v, h) => (
                      <span key={h} className={`s01-cell${selHour === h ? " sel" : ""}`}>
                        {v > 0 && <i className="s01-bar" style={{ height: `${(v / U) * 100}%` }} />}
                      </span>
                    ))}
                    {selHour != null && (
                      <i className="s01-mark" style={{ left: `calc((${selHour} + 0.5) / 24 * 100%)` }} aria-hidden="true" />
                    )}
                    {selHour != null && (
                      <i className="s01-markfoot" style={{ left: `calc((${selHour} + 0.5) / 24 * 100%)` }} aria-hidden="true" />
                    )}
                  </>
                )}
                <input
                  id="s01-hour-range"
                  className="s01-range"
                  type="range"
                  min={0}
                  max={23}
                  step={1}
                  value={selHour ?? 0}
                  onChange={onRangeChange}
                  onPointerDown={onRangePointerDown}
                  onPointerMove={onRangePointerMove}
                  onPointerUp={onRangePointerUp}
                  onPointerCancel={onRangePointerCancel}
                  onKeyDown={onRangeKeyDown}
                  aria-label="选择小时"
                  aria-valuetext={rangeValuetext}
                />
              </div>
              <div className="s01-xaxis" aria-hidden="true">
                {[0, 6, 12, 18, 23].map((h) => (
                  <span
                    key={h}
                    className={`${h === 0 ? "is-first" : ""}${h === 23 ? " is-last" : ""}${selHour === h ? " sel" : ""}`}
                    style={{ left: `calc((${h} + 0.5) / 24 * 100%)` }}
                  >{hh2(h)}</span>
                ))}
              </div>
            </div>
            <div className="s01-peak">
              {plotOk && peak ? (
                <>
                  <span className="s01-peak-h">峰值 {hh2(peak.h)}:00</span>
                  <span className="s01-peak-v">{slotMins(peak.v)}{peak.tie > 1 ? ` · 并列 ${peak.tie} 个时段` : ""}</span>
                </>
              ) : (
                <span className="s01-peak-v">—</span>
              )}
            </div>
          </div>
          {/* 24 项小时与分钟的可读折叠数据表（不制造 24 个 Tab 停靠） */}
          {plotOk && (
            <details className="s01-fold s01-hhdata">
              <summary>每小时分钟数据</summary>
              <ul className="s01-hhlist">
                {H.map((v, h) => (
                  <li key={h}><span>{hh2(h)}:00–{endClock(h)}:00</span><span>{slotMins(v)}</span></li>
                ))}
              </ul>
            </details>
          )}
          {/* 01B：同日刷新失败但旧数据有效 —— 旧图照画，注明上次记录与采样时间 */}
          {mStale && (
            <p className="s01-note">更新失败，显示上次记录{statsOn && mData?.to ? ` · 采样至 ${toClock}` : " · 采样时间未知"}</p>
          )}
          {/* ── 01B 小时行：前后键 + 中键面板 + 全天；右侧常驻读数 ── */}
          <div className="s01-ctl" data-kind="hour" role="group" aria-label="选择小时">
            <button
              type="button" className="s01-edge" aria-label="上一小时"
              disabled={selHour === 0}
              onClick={() => stepHour(-1)}
            >‹</button>
            <button
              type="button" ref={hourMidRef} id="s01-hour-btn" className="s01-mid"
              aria-expanded={hourOpen} aria-controls="s01-hour-grid"
              onClick={openHourPanel}
            >
              <span className="s01-mid-t">{selHour == null ? "选小时" : `${hh2(selHour)}:00–${endClock(selHour)}:00`}</span>
              <svg className="s01-caret" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            </button>
            <button
              type="button" className="s01-edge" aria-label="下一小时"
              disabled={selHour === 23}
              onClick={() => stepHour(1)}
            >›</button>
            <button type="button" className="s01-allbtn" onClick={clearHour}>全天</button>
            <p className="s01-status" id="s01-status" role="status" aria-live="polite" aria-busy={statusBusy || undefined}>{announce}</p>
          </div>
          {hourOpen && (
            <div
              className="s01-panel s01-hourgrid" id="s01-hour-grid" role="listbox" aria-label="选择小时"
              ref={hourPanelRef} tabIndex={-1}
              onKeyDown={onHourListKey}
              onBlur={(e) => {
                const n = e.relatedTarget as Element | null;
                if (n && (e.currentTarget.contains(n) || hourMidRef.current?.contains(n))) return;
                setHourOpen(false);
              }}
            >
              {Array.from({ length: 24 }, (_, h) => (
                <button
                  key={h} type="button" role="option"
                  ref={(el) => { if (el) hourOptRefs.current.set(h, el); else hourOptRefs.current.delete(h); }}
                  aria-selected={selHour === h}
                  tabIndex={h === hourCursor ? 0 : -1}
                  onClick={() => pickHourFromPanel(h)}
                >
                  {hh2(h)}:00
                </button>
              ))}
            </div>
          )}
          {/* ── 01C 视图行：看时段 / 比时长 二选一分段 + 固定位置重置 ── */}
          <div className="s01-vrow">
            <div className="s01-view" role="group" aria-label="切换名单视图" onKeyDown={onViewKey}>
              <button ref={slotsRef} id="s01-view-slots" type="button" aria-pressed={view === "slots"} onClick={() => setView("slots")}>看时段</button>
              <button ref={cmpRef} id="s01-view-cmp" type="button" aria-pressed={view === "cmp"} onClick={() => setView("cmp")}>比时长</button>
            </div>
            <button type="button" className="s01-reset" disabled={!canReset} onClick={doReset}>重置</button>
          </div>
          {/* ── 01C 名单：同一批人两种图；游戏/全期对照/无记录好友按需展开 ── */}
          {statsOn ? (
            <div className="s01-roster">
              {view === "slots" ? (
                <div className="s01-rhead" aria-hidden="true">
                  <span className="s01-rh-name">姓名 / 主要游戏</span>
                  <span className="s01-rh-mid">
                    {[0, 6, 12, 18, 23].map((h) => (
                      <span
                        key={h}
                        className={`${h === 0 ? "is-first" : ""}${h === 23 ? " is-last" : ""}${selHour === h ? " sel" : ""}`}
                        style={{ left: `calc((${h} + 0.5) / 24 * 100%)` }}
                      >{hh2(h)}</span>
                    ))}
                  </span>
                  <span className="s01-rh-val">{selHour == null ? "全天时长" : `${hh2(selHour)}:00 时长`}</span>
                </div>
              ) : (
                <div className="s01-rhead" aria-hidden="true">
                  <span className="s01-rh-name">姓名 / 主要游戏</span>
                  <span className="s01-rh-mid s01-rh-axis">
                    <span>0</span>
                    <i aria-hidden="true" />
                    <span>{denomOk ? slotMins(denom) : "—"}</span>
                  </span>
                  <span className="s01-rh-val">{selHour == null ? "全天时长" : `${hh2(selHour)}:00 时长`}</span>
                </div>
              )}
              {mainRows.map((f) => renderPerson(f, false))}
              {mainRows.length === 0 && friends.length > 0 && (
                <p className="s01-note">{selHour != null && hOk ? "这个小时没有游玩记录" : "当天没有游玩记录"}</p>
              )}
              {selHour != null && otherHourRows.length > 0 && (
                <details className="s01-fold s01-group" key={`oh-${resetSeq}`}>
                  <summary>仅其他时段玩过 {otherHourRows.length} 人</summary>
                  {otherHourRows.map((f) => renderPerson(f, true))}
                </details>
              )}
              {idleRows.length > 0 && (
                <details className="s01-fold s01-group" key={`idle-${resetSeq}`}>
                  <summary>全天无游玩记录的 {idleRows.length} 位好友</summary>
                  {idleRows.map((f) => renderPerson(f, false))}
                </details>
              )}
              {tally.length > 0 && (
                <details className="s01-fold s01-group s01-tally" key={`tally-${resetSeq}`}>
                  <summary>按游戏查看</summary>
                  <p className="s01-tally-note">已记录的游戏 · 明细不足时不含未记录时长</p>
                  <GameList games={tally.map((t) => ({ game: t.game, minutes: t.minutes, who: t.who.size }))} dayText={dayText} withWho />
                </details>
              )}
              {isToday && (
                <details className="s01-fold s01-group s01-window" key={`win-${resetSeq}`}>
                  <summary>全期对照</summary>
                  {allState === "ok" && wOk ? (
                    <>
                      <p className="s01-wcap">全部记录累计 · 分 · 独立刻度（上限 {slotMins(WU)}）{allStale ? " · 上次记录" : ""}</p>
                      <div className="s01-wplot" role="img" aria-label="全部保留记录按小时累计游玩分钟，独立刻度">
                        <i className="s01-gridline" style={{ top: "0%" }} aria-hidden="true" />
                        {WU !== 1 && <i className="s01-gridline" style={{ top: "50%" }} aria-hidden="true" />}
                        {W.map((v, h) => (
                          <span key={h} className={`s01-cell${selHour === h ? " sel" : ""}`}>
                            {v > 0 && <i className="s01-wbar" style={{ height: `${(v / WU) * 100}%` }} />}
                          </span>
                        ))}
                        {selHour != null && (
                          <i className="s01-mark" style={{ left: `calc((${selHour} + 0.5) / 24 * 100%)` }} aria-hidden="true" />
                        )}
                      </div>
                      <ul className="s01-hhlist s01-whlist">
                        {W.map((v, h) => (
                          <li key={h}><span>{hh2(h)}:00–{endClock(h)}:00</span><span>{slotMins(v)}</span></li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="s01-note">
                      {allState === "waiting"
                        ? "正在读取全期记录"
                        : allState === "failed"
                          ? "全期对照暂不可用 · 更新失败，将自动重试"
                          : `全期对照暂不可用 · ${allReason || "数据格式异常"}`}
                    </p>
                  )}
                </details>
              )}
            </div>
          ) : (
            <div className="s01-roster">
              <div className="wire-row">
                <span className="gm">
                  {statusBusy
                    ? `正在读取 ${pickedDay} 的记录…`
                    : `这天的记录暂时不可用 · ${m.error ?? mProblem ?? "数据格式异常"}`}
                </span>
                {(m.error || mProblem) && !statusBusy && (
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
            </div>
          )}
        </div>
    </Section>
  );
}

/* ── 02 动态与在线 — the wire (telegraph) + presence ──
   C1（PLAN §4 s02）：同身份+同款才合并（本人哨兵 me / 好友 steamid），
   起止按早至晚正序、跨日补日期、次数写「采样 N 次」不推算连续时长；
   单源断开保留另一个源；默认 6 条、原生 details 展开至 12 条；
   在线分钟直报，全场同值时换成对齐数列，不再用经验阈值与 ≥。 */

/* one wire event: identity is the collector's own sentinel or the friend's
   steamid — display names repeat across accounts, the merge key must not */
type WireEvent = {
  who: string;
  me: boolean;
  id: string;
  game: string;
  gameKey: string;
  start: number;
  end: number;
  count: number;
  isLatest: boolean;
  now: boolean;
};

type WireRow = { ts: number; me: boolean; id: string; name: string; game: string; gameid: string };

/* validate one wire source before any merge. A row with a game is an event;
   a row without one still counts toward that identity's newest sample, so
   someone who already quit is never labelled 正在玩. A broken source stays
   a shape problem — never an empty "nothing happened". */
function parseWireSource(raw: unknown, key: "polls" | "friend_polls"): Shape<WireRow[]> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r[key])) return { value: null, problem: `缺少 ${key} 数组` };
  const rows: WireRow[] = [];
  for (const item of r[key]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "采样行格式异常" };
    const x = item as Record<string, unknown>;
    if (typeof x.timestamp !== "string") return { value: null, problem: "采样缺少时间戳" };
    const ts = new Date(x.timestamp).getTime();
    if (!Number.isFinite(ts)) return { value: null, problem: "采样时间戳无法解析" };
    const game = typeof x.gameextrainfo === "string" ? x.gameextrainfo.trim() : "";
    const gameid = typeof x.gameid === "string" ? x.gameid : "";
    if (key === "polls") {
      rows.push({ ts, me: true, id: "me", name: "我", game, gameid });
    } else {
      const nm = typeof x.personaname === "string" ? x.personaname : "";
      const sid = typeof x.steamid === "string" ? x.steamid : "";
      if (!nm && !sid) return { value: null, problem: "采样缺少身份" };
      rows.push({ ts, me: false, id: sid || nm, name: nm || sid, game, gameid });
    }
  }
  return { value: rows, problem: null };
}

/* merge ADJACENT same-identity same-game samples only (polling repeats one
   session every 30 s — the reader wants events, not heartbeats). Samples
   sort oldest→newest first, so a run keeps start ≤ end in real order.
   `isLatest` marks the run that still is that identity's newest sample —
   whether it may read 正在玩 is decided against the ticking clock, so a
   run whose last sample is hours old can never pose as current. */
function buildWireEvents(a: WireRow[] | null, b: WireRow[] | null): WireEvent[] {
  const rows = [...(a ?? []), ...(b ?? [])].sort((x, y) => x.ts - y.ts);
  const lastSeen = new Map<string, number>();
  for (const e of rows) {
    const prev = lastSeen.get(e.id);
    if (prev === undefined || e.ts > prev) lastSeen.set(e.id, e.ts);
  }
  const runs: WireEvent[] = [];
  for (const e of rows) {
    if (!e.game) continue;
    const gameKey = e.gameid || normGame(e.game);
    const last = runs[runs.length - 1];
    if (last && last.id === e.id && last.gameKey === gameKey) {
      last.end = e.ts;
      last.count += 1;
      continue;
    }
    runs.push({ who: e.name, me: e.me, id: e.id, game: e.game, gameKey, start: e.ts, end: e.ts, count: 1, isLatest: false, now: false });
  }
  for (const ev of runs) ev.isLatest = lastSeen.get(ev.id) === ev.end;
  return runs.sort((x, y) => y.end - x.end || y.start - x.start);
}

/* start–end ascending; the date rides along once the run is not today or
   crosses midnight (跨日补日期) */
function wireSpan(ev: WireEvent): string {
  const dayOf = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: CN_TZ });
  const clock = (t: number) => fmtClock(new Date(t).toISOString());
  const mmdd = (t: number) => {
    const d = dayOf(t);
    return `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
  };
  const today = todayIso();
  const startDay = dayOf(ev.start);
  const endDay = dayOf(ev.end);
  if (ev.count === 1) return startDay === today ? clock(ev.start) : `${mmdd(ev.start)} ${clock(ev.start)}`;
  const span = `${clock(ev.start)}–${clock(ev.end)}`;
  if (startDay === endDay) return startDay === today ? span : `${mmdd(ev.start)} ${span}`;
  return `${mmdd(ev.start)} ${clock(ev.start)}–${mmdd(ev.end)} ${clock(ev.end)}`;
}

type PresenceRow = { name: string; avatar: string; minutes: number; game: string };

/* presence rows validate before ranking: a bad minutes value is a format
   problem, never a 0 placeholder */
function parsePresenceToday(raw: unknown): Shape<PresenceRow[]> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.today)) return { value: null, problem: "缺少 today 数组" };
  const rows: PresenceRow[] = [];
  for (const item of r.today) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "在线行格式异常" };
    const x = item as Record<string, unknown>;
    if (typeof x.name !== "string") return { value: null, problem: "在线行缺少 name" };
    if (typeof x.minutes !== "number" || !Number.isFinite(x.minutes) || x.minutes < 0) return { value: null, problem: "在线分钟无效" };
    rows.push({
      name: x.name,
      avatar: typeof x.avatar === "string" ? x.avatar : "",
      minutes: x.minutes,
      game: typeof x.game === "string" ? x.game : "",
    });
  }
  return { value: rows, problem: null };
}

/* 实报分钟：不足一小时写「42 分」，跨小时写「1 h 22 分」，不四舍五入 */
function presenceMin(minutes: number): string {
  const m = Math.round(minutes);
  if (m >= 60) return `${Math.floor(m / 60)} h ${m % 60} 分`;
  return `${m} 分`;
}

/* one wire row on the rail: the newest run carries the large type and the
   vermilion dot; an ongoing run reads 正在玩, history reads 玩过. Game
   names stay in body ink (§2: 活动流任何游戏名统一正文墨色). */
function wireRowNode(e: WireEvent, key: string, opts: { lead: boolean }): ReactNode {
  const verb = e.now ? "正在玩" : "玩过";
  const n = e.count > 1 ? `采样 ${e.count} 次` : "";
  const tip = [`${e.who} ${verb} ${e.game}`, wireSpan(e), n || "单次采样"];
  return (
    <li
      key={key}
      className={`wire-row${opts.lead ? " lead" : ""}`}
      onPointerEnter={(ev) => {
        if (ev.pointerType === "mouse") showTip(ev.clientX, ev.clientY, tip);
      }}
      onPointerMove={(ev) => {
        if (ev.pointerType === "mouse") moveTip(ev.clientX, ev.clientY);
      }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
    >
      <span className="tm">{wireSpan(e)}</span>
      <span className={`who${e.me ? " me" : ""}`}>{e.who}</span>
      <span className={`wd-verb${e.now ? " now" : ""}`}>{verb}</span>
      <span className="gm">{e.game}</span>
      {n && <span className="wd-n">{n}</span>}
    </li>
  );
}

function WireBand() {
  const near = useNearBand("s02");
  const self = usePoll<PollsResp>("/api/polls?limit=24", 30000, 6, near);
  const fr = usePoll<FriendPollsResp>("/api/friend-polls?limit=36", 30000, 6, near);
  const pres = usePoll<PresenceTodayResp>("/api/presence-today", 120000, 5, near);
  const selfShape = useMemo(() => parseWireSource(self.data, "polls"), [self.data]);
  const frShape = useMemo(() => parseWireSource(fr.data, "friend_polls"), [fr.data]);
  const selfOk = self.data != null && selfShape.value !== null;
  const frOk = fr.data != null && frShape.value !== null;
  /* a 30 s tick keeps the 正在玩 gate honest without calling the clock
     during render (the same pattern useAge uses for its own tick) */
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const events = useMemo(
    () =>
      buildWireEvents(selfShape.value, frShape.value).map((e) => ({
        ...e,
        now: e.isLatest && nowMs - e.end <= 15 * 60000,
      })),
    [selfShape, frShape, nowMs],
  );
  const wireEvents = events.slice(0, 12);
  const wireWaiting = !selfOk && !frOk && self.error == null && fr.error == null;
  const wireAllFailed = !selfOk && !frOk && (self.error != null || fr.error != null);
  const [moreOpen, setMoreOpen] = useState(false);
  /* new event → the timeline ink dot fades in once (180 ms), driven as a
     plain DOM class (imperative one-shot visual, no re-render — the same
     pattern the old telegraph frame used). Quiet polls replay nothing;
     reduced motion never adds the class at all. */
  const lastEventKey = useRef<string | null>(null);
  const pulseTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
    },
    [],
  );
  useEffect(() => {
    const first = events[0];
    if (!first) return;
    const key = `${first.id}|${first.start}`;
    if (lastEventKey.current === null) {
      lastEventKey.current = key; // first observation is history, not news
      return;
    }
    if (key !== lastEventKey.current) {
      lastEventKey.current = key;
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const lead = document.querySelector<HTMLElement>("#s02 .wire-rail .wire-row.lead");
        if (lead) {
          if (pulseTimer.current !== null) window.clearTimeout(pulseTimer.current);
          lead.classList.remove("pulse");
          void lead.offsetWidth; // restart the one-shot animation if it is mid-run
          lead.classList.add("pulse");
          pulseTimer.current = window.setTimeout(() => {
            lead.classList.remove("pulse");
            pulseTimer.current = null;
          }, 400);
        }
      }
    }
  }, [events]);

  const presAge = useAge(pres.updatedAt);
  const presShape = useMemo(() => parsePresenceToday(pres.data), [pres.data]);
  const presStatus = pollStatus(pres, presShape, presAge);
  const presFresh = freshnessNote(presStatus.fresh, presStatus.refreshFailed);
  const presTop = presStatus.usable ? (presShape.value ?? []).slice(0, 6) : [];
  /* when every row reports the same minute the bars carry zero information
     — fall back to an aligned number column instead of full-width bars */
  const presEqual = presTop.length > 0 && presTop.every((r) => r.minutes === presTop[0].minutes);
  const presMax = presTop.length ? Math.max(...presTop.map((r) => r.minutes)) : 0;
  const presHealthy = presStatus.current && presStatus.usable;

  return (
    <Section no="02" title="动态与在线" hint="最近的游玩事件 · 今日在线分钟">
      <div className="band-row" data-cols="b">
        <Note seed={2} title="实时动态" mark="telegraph">
          {wireEvents.length > 0 && (
            <ol className="wire-rail">
              {wireEvents.slice(0, 6).map((e) => wireRowNode(e, `${e.id}-${e.start}-${e.gameKey}`, { lead: e === wireEvents[0] }))}
            </ol>
          )}
          {wireEvents.length > 6 && (
            <details className="sec-details" onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}>
              <summary>{moreOpen ? "收起其余事件" : `展开其余 ${wireEvents.length - 6} 条`}</summary>
              <ol className="wire-rail">
                {wireEvents.slice(6).map((e) => wireRowNode(e, `${e.id}-${e.start}-${e.gameKey}`, { lead: false }))}
              </ol>
            </details>
          )}
          {wireEvents.length === 0 && (
            <div className="wire-row">
              <span className="gm">
                {wireWaiting ? "正在载入动态…" : wireAllFailed ? "动态未能载入 · 将自动重试" : "最近没有游玩记录"}
              </span>
            </div>
          )}
          {self.error != null && !selfOk && <StateLine tone="bad">我的动态未能同步 · 将自动重试</StateLine>}
          {fr.error != null && !frOk && <StateLine tone="bad">好友动态未能同步 · 将自动重试</StateLine>}
          {self.data != null && selfShape.value === null && <StateLine tone="bad">我的动态格式异常 · 将自动重试</StateLine>}
          {fr.data != null && frShape.value === null && <StateLine tone="bad">好友动态格式异常 · 将自动重试</StateLine>}
        </Note>
        <Note seed={3} title="今日在线" hint={presHealthy ? `实报分钟 · ${presFresh.text}` : "实报分钟"}>
          <div aria-busy={presStatus.waiting || undefined}>
            {presStatus.waiting && <StateLine tone="">正在同步在线时长…</StateLine>}
            {presStatus.formatProblem !== null && <StateLine tone="bad">在线时长暂不可用 · 数据格式异常，将自动重试</StateLine>}
            {presStatus.failedEmpty && <StateLine tone="bad">在线时长未能载入 · 将自动重试</StateLine>}
            {presStatus.usable && !presStatus.current && presTop.length > 0 && (
              <StateLine tone={presFresh.tone}>{presFresh.text}</StateLine>
            )}
            {presTop.map((r, i) => {
              const nm = dispName(r.name);
              const tip = [nm, `今日在线 ${presenceMin(r.minutes)} · 第 ${i + 1} 名`, r.game ? `在玩 ${r.game}` : ""].filter(Boolean);
              return (
                <div
                  key={`${r.name}-${i}`}
                  className="ladder-row"
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, tip);
                    else flashTip(e.clientX, e.clientY, tip);
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                  }}
                  onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
                >
                  <span className="rk">{i + 1}</span>
                  <span className={`nm${r.avatar ? " has-ava" : ""}`}>
                    {r.avatar ? <img className="hava" src={r.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
                    <span className="nm-t">{nm}</span>
                  </span>
                  {!presEqual && <span className="cbar"><i style={{ width: `${presMax > 0 ? Math.round((r.minutes / presMax) * 100) : 0}%` }} /></span>}
                  <span className="hrs">{presenceMin(r.minutes)}</span>
                </div>
              );
            })}
            {presStatus.usable && presTop.length === 0 && <div className="wire-row"><span className="gm">今日还没有在线记录</span></div>}
          </div>
        </Note>
      </div>
    </Section>
  );
}

/* ── 03 双周排行 — the ladder ──
   C2（PLAN §4 s03）：近 14 天与累计各自成榜、互不回退混算；成功空数组
   写明并保留切换；整榜同域一条轴，展开保留全部名次；当前榜有 is_self
   才有「定位到我」；直接用返回的 rank；接口无 steamid，不开档案。 */

type LadderRow = { name: string; avatar: string; hours: number; isSelf: boolean; rank: number };
type LadderMode = "2w" | "total";

const LADDER_BOARDS = {
  "2w": { key: "leaderboard_2weeks", field: "two_week_hours", label: "近 14 天" },
  total: { key: "leaderboard_total", field: "hours", label: "累计" },
} as const;

/* only the chosen board's own array and hour field are read — the other
   board is never a fallback, so the two scopes can never mix. A valid
   empty array is a real empty state; a bad row is a format problem. */
function parseLadderBoard(raw: unknown, mode: LadderMode): Shape<LadderRow[]> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const board = LADDER_BOARDS[mode];
  const r = raw as Record<string, unknown>;
  const list = r[board.key];
  if (!Array.isArray(list)) return { value: null, problem: `缺少 ${board.key} 数组` };
  const rows: LadderRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "榜单行格式异常" };
    const x = item as Record<string, unknown>;
    if (typeof x.name !== "string") return { value: null, problem: "榜单行缺少 name" };
    const hrs = x[board.field];
    if (typeof hrs !== "number" || !Number.isFinite(hrs) || hrs < 0) return { value: null, problem: `${board.field} 无效` };
    rows.push({
      name: x.name,
      avatar: typeof x.avatar === "string" ? x.avatar : "",
      hours: hrs,
      isSelf: x.is_self === true,
      rank: typeof x.rank === "number" && Number.isFinite(x.rank) && x.rank >= 1 ? x.rank : rows.length + 1,
    });
  }
  rows.sort((a, b) => a.rank - b.rank);
  return { value: rows, problem: null };
}

/* segmented native radios: arrow keys switch, every label is a ≥44px
   target, the focus ring rides the text — no custom widget behaviour */
function SegToggle<T extends string>({ legend, value, options, onChange }: {
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="seg">
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className={value === o.value ? "on" : ""}>
          <input
            type="radio"
            name={`seg-${legend}`}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/* viewport bucket for the first slice: 10 desktop / 6 phone / 5 at 320 —
   the whole board still sets the axis; expansion keeps every rank */
function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = (e: MediaQueryListEvent) => setOn(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, [query]);
  return on;
}

function ladderRowNode(r: LadderRow, max: number): ReactNode {
  const nm = dispName(r.name);
  const lines = [nm, `第 ${r.rank} 名 · ${hoursFmt(r.hours * 60)}`];
  return (
    <div
      key={`rk-${r.rank}-${r.name}`}
      tabIndex={r.isSelf ? -1 : undefined}
      className={`ladder-row${r.isSelf ? " me" : ""}${r.rank === 1 ? " first" : ""}`}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
        else flashTip(e.clientX, e.clientY, lines);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
      }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
    >
      <span className="rk">{String(r.rank).padStart(2, "0")}</span>
      <span className={`nm${r.avatar ? " has-ava" : ""}`}>
        {r.avatar ? <img className="hava" src={r.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" width={184} height={184} /> : null}
        <span className="nm-t">{nm}</span>
      </span>
      <span className="cbar"><i style={{ width: `${max > 0 ? Math.round((r.hours / max) * 100) : 0}%` }} /></span>
      <span className="hrs">{hoursFmt(r.hours * 60)}</span>
    </div>
  );
}

function LadderBand() {
  const near = useNearBand("s03");
  const l = usePoll<LeaderboardsResp>("/api/leaderboards", 120000, 5, near);
  const age = useAge(l.updatedAt);
  const [mode, setMode] = useState<LadderMode>("2w");
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDetailsElement | null>(null);
  const board2w = useMemo(() => parseLadderBoard(l.data, "2w"), [l.data]);
  const boardTotal = useMemo(() => parseLadderBoard(l.data, "total"), [l.data]);
  const board = mode === "2w" ? board2w : boardTotal;
  const label = LADDER_BOARDS[mode].label;
  const status = pollStatus(l, board, age);
  const rows = status.usable ? board.value : null;
  const fresh = freshnessNote(status.fresh, status.refreshFailed);
  const healthy = status.current && rows !== null && rows.length > 0;
  /* one axis for the WHOLE board — slicing or expansion never re-scales it */
  const max = rows && rows.length > 0 ? Math.max(...rows.map((r) => r.hours)) : 0;
  const sumH = rows ? rows.reduce((a, r) => a + r.hours, 0) : null;
  const selfRow = rows?.find((r) => r.isSelf) ?? null;
  const w1024 = useMedia("(min-width: 1024px)");
  const w480 = useMedia("(min-width: 480px)");
  const firstCount = w1024 ? 10 : w480 ? 6 : 5;
  const visible = rows ? (moreOpen ? rows : rows.slice(0, firstCount)) : [];
  const rest = rows && rows.length > firstCount ? rows.slice(firstCount) : [];
  /* 定位到我: expand the board, then bring the is_self row into the middle
     of the viewport and focus it (the row is tabIndex -1) */
  const locateMe = useCallback(() => {
    const det = moreRef.current;
    if (det && !det.open) det.open = true;
    setMoreOpen(true);
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>("#s03 .ladder-row.me");
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el.focus({ preventScroll: true });
    });
  }, []);
  let lineText: string;
  let lineTone: StateTone;
  if (status.waiting) {
    lineText = `正在同步${label}排行…`;
    lineTone = "";
  } else if (status.formatProblem !== null) {
    lineText = `${label}排行暂不可用 · 数据格式异常，将自动重试`;
    lineTone = "bad";
  } else if (status.failedEmpty) {
    lineText = `${label}排行未能载入 · 将自动重试`;
    lineTone = "bad";
  } else if (rows && rows.length === 0) {
    const suffix = fresh.tone === "ok" ? "" : ` · ${fresh.text}`;
    lineText = mode === "2w" ? `近 14 天还没有人上榜，可切换累计查看${suffix}` : `累计还没有上榜记录${suffix}`;
    lineTone = fresh.tone === "ok" ? "" : fresh.tone;
  } else {
    lineText = fresh.text;
    lineTone = fresh.tone;
  }
  return (
    <Section no="03" title="双周排行" hint="近 14 天 / 累计 · 全员">
      <div className="band-row" data-cols="f">
        <Note seed={4} title="时长排行" hint={healthy ? `${label} · ${fresh.text}` : label} count={rows ? `${rows.length} 名上榜` : undefined}>
          <div aria-busy={status.waiting || undefined}>
            <SegToggle<LadderMode>
              legend="排行口径"
              value={mode}
              options={[
                { value: "2w", label: "近 14 天" },
                { value: "total", label: "累计" },
              ]}
              onChange={setMode}
            />
            <div className="stat-row">
              <div className="stat"><div className="n">{sumH !== null ? hoursFmt(sumH * 60) : "—"}</div><div className="l">{label}总时长</div></div>
              <div className="stat"><div className="n">{rows ? rows.length : "—"}</div><div className="l">上榜人数</div></div>
              {selfRow && <button type="button" className="loc-btn" onClick={locateMe}>定位到我</button>}
            </div>
            {!healthy && <StateLine tone={lineTone}>{lineText}</StateLine>}
            {rows !== null && rows.length > 0 && (
              <>
                <div className="ladder-list">{visible.map((r) => ladderRowNode(r, max))}</div>
                {rest.length > 0 && (
                  <details ref={moreRef} className="sec-details" onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}>
                    <summary>{moreOpen ? "收起名次" : `展开其余 ${rest.length} 名`}</summary>
                    <div className="ladder-list">{rest.map((r) => ladderRowNode(r, max))}</div>
                  </details>
                )}
              </>
            )}
          </div>
        </Note>
      </div>
    </Section>
  );
}

/* ── 04 我的时间 — 60-day curve on real dates + weekly rhythm ──
   C3（PLAN §4 s04）：轴按返回的 end 与 daily[].d 真实日期展开，不默认
   截到今天；峰值只标一个点，超过 24 小时就地说明并给精确值；汇总只留
   合计与连续天数，summary 为空对象时绝不 toFixed(undefined)；有效的 0
   保留，缺测断线；选日一行可读、range 前后各一个 ≥44px 步进键。 */

type DailyPoint = { d: string; hours: number; games: number; topGame: string | null };

/* validate before charting: each row needs a real calendar date and a
   finite hour value; a missing/broken payload is a format problem — never
   a flat zero line */
function parseDaily(raw: unknown): Shape<{ end: string; days: DailyPoint[] }> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.daily)) return { value: null, problem: "缺少 daily 数组" };
  const days: DailyPoint[] = [];
  for (const item of r.daily) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "逐日行格式异常" };
    const x = item as Record<string, unknown>;
    if (typeof x.d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x.d)) return { value: null, problem: "逐日行缺少日期" };
    if (typeof x.hours !== "number" || !Number.isFinite(x.hours) || x.hours < 0) return { value: null, problem: "hours 无效" };
    days.push({
      d: x.d,
      hours: x.hours,
      games: typeof x.games === "number" && Number.isFinite(x.games) ? x.games : 0,
      topGame: typeof x.top_game === "string" ? x.top_game : null,
    });
  }
  const end = typeof r.end === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.end) ? r.end : days.length ? days[days.length - 1].d : "";
  return { value: { end, days }, problem: null };
}

type RhythmDay = { wd: number; days: number; playedDays: number; avgH: number; maxH: number };
type RhythmData = { weekday: RhythmDay[]; meHourly: { h: number; v: number }[] };

function parseRhythm(raw: unknown): Shape<RhythmData> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.weekday)) return { value: null, problem: "缺少 weekday 数组" };
  const weekday: RhythmDay[] = [];
  for (const item of r.weekday) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "星期行格式异常" };
    const x = item as Record<string, unknown>;
    if (typeof x.wd !== "number" || !Number.isInteger(x.wd) || x.wd < 0 || x.wd > 6) return { value: null, problem: "星期编号无效" };
    if (typeof x.avg_h !== "number" || !Number.isFinite(x.avg_h) || x.avg_h < 0) return { value: null, problem: "avg_h 无效" };
    if (typeof x.max_h !== "number" || !Number.isFinite(x.max_h) || x.max_h < 0) return { value: null, problem: "max_h 无效" };
    weekday.push({
      wd: x.wd,
      days: typeof x.days === "number" && Number.isFinite(x.days) ? x.days : 0,
      playedDays: typeof x.played_days === "number" && Number.isFinite(x.played_days) ? x.played_days : 0,
      avgH: x.avg_h,
      maxH: x.max_h,
    });
  }
  const meHourly: { h: number; v: number }[] = [];
  if (r.me_hourly != null) {
    if (typeof r.me_hourly !== "object" || Array.isArray(r.me_hourly)) return { value: null, problem: "me_hourly 格式异常" };
    for (const [k, v] of Object.entries(r.me_hourly as Record<string, unknown>)) {
      const h = Number(k);
      const val = typeof v === "number" ? v : Number.NaN;
      if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isFinite(val) || val < 0) return { value: null, problem: "me_hourly 采样无效" };
      meHourly.push({ h, v: val });
    }
    meHourly.sort((a, b) => a.h - b.h);
  }
  return { value: { weekday, meHourly }, problem: null };
}

/* exact hour readout: the source value itself (≤2 decimals), never
   truncated to 24, never normalised into a different number */
const fmtHoursExact = (h: number): string => `${Math.round(h * 100) / 100}`;

/* the collector's wd=0 is Sunday; the desk reads Monday→Sunday */
const RHYTHM_ORDER = [1, 2, 3, 4, 5, 6, 0];

function RhythmNote() {
  const near = useNearBand("s04");
  const r = usePoll<PlayRhythmResp>("/api/play-rhythm", 600000, 3, near);
  const age = useAge(r.updatedAt);
  const shape = useMemo(() => parseRhythm(r.data), [r.data]);
  const status = pollStatus(r, shape, age);
  const data = status.usable ? shape.value : null;
  const fresh = freshnessNote(status.fresh, status.refreshFailed);
  const rows = useMemo(
    () => (data ? RHYTHM_ORDER.map((w) => data.weekday.find((x) => x.wd === w)).filter((x): x is RhythmDay => x != null) : []),
    [data],
  );
  const maxA = rows.length ? Math.max(...rows.map((x) => x.avgH)) : 0;
  const allEqual = rows.length > 1 && rows.every((x) => x.avgH === rows[0].avgH);
  const hourly = useMemo(() => data?.meHourly ?? [], [data]);
  const T = useMemo(() => quartiles(hourly.map((x) => x.v).filter((v) => v > 0)), [hourly]);
  const healthy = status.current && data !== null;
  return (
    <Note seed={17} title="每周节奏" hint={healthy ? `历史周均 · ${fresh.text}` : "历史周均 · 按星期"}>
      {status.waiting && <StateLine tone="">正在同步每周节奏…</StateLine>}
      {status.formatProblem !== null && <StateLine tone="bad">每周节奏暂不可用 · 数据格式异常，将自动重试</StateLine>}
      {status.failedEmpty && <StateLine tone="bad">每周节奏未能载入 · 将自动重试</StateLine>}
      {rows.length > 0 && (
        <div className="ladder-list">
          {rows.map((x) => {
            const tip = [`周${WD_LABELS[x.wd]} · 平均 ${fmtHoursExact(x.avgH)} 小时`, `峰值 ${fmtHoursExact(x.maxH)} 小时 · ${x.playedDays}/${x.days} 天有游玩`];
            return (
              <div
                key={x.wd}
                className="ladder-row rhythm-row"
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, tip);
                  else flashTip(e.clientX, e.clientY, tip);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
              >
                <span className="rk">{`周${WD_LABELS[x.wd]}`}</span>
                {!allEqual && <span className="cbar"><i style={{ width: `${maxA > 0 ? Math.round((x.avgH / maxA) * 100) : 0}%` }} /></span>}
                <span className="hrs">{fmtHoursExact(x.avgH)} h</span>
              </div>
            );
          })}
        </div>
      )}
      {hourly.length > 0 && (
        <>
          <div className="dossier-sec" style={{ marginTop: 8 }}>按小时统计的在线采样</div>
          <div className="heat-cells mini" role="img" aria-label="0 至 23 时的在线采样密度，颜色深浅为自身四分位" title="在线采样密度 · 自身四分位">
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
  const near = useNearBand("s04");
  const d = usePoll<PlayDailyResp>("/api/play-daily?days=60", 300000, 5, near);
  const age = useAge(d.updatedAt);
  const shape = useMemo(() => parseDaily(d.data), [d.data]);
  const status = pollStatus(d, shape, age);
  const data = status.usable ? shape.value : null;
  const daily = useMemo(() => data?.days ?? [], [data]);
  const fresh = freshnessNote(status.fresh, status.refreshFailed);
  const healthy = status.current && data !== null && daily.length > 0;
  /* real-date axis: the span runs first→end exactly as the collector
     recorded it; a day the collector missed stays a gap — the axis never
     pretends the window ends "today" */
  const geo = useMemo(() => {
    if (!data || daily.length === 0) return null;
    const dayNum = (iso: string) => Math.round(new Date(`${iso}T12:00:00+08:00`).getTime() / 86400000);
    const first = daily[0].d;
    const last = data.end && data.end >= daily[daily.length - 1].d ? data.end : daily[daily.length - 1].d;
    const span = Math.max(dayNum(last) - dayNum(first) + 1, 1);
    const STEP = 8;
    const W = Math.max(span, daily.length) * STEP;
    return {
      first,
      last,
      W,
      xOf: (iso: string) => Math.min(Math.max(dayNum(iso) - dayNum(first), 0) * STEP + 4, W - 4),
    };
  }, [data, daily]);
  const maxH = daily.length ? Math.max(...daily.map((x) => x.hours)) : 0;
  const over24 = daily.some((x) => x.hours > 24);
  const best = daily.length ? daily.reduce<DailyPoint>((b, x) => (x.hours > b.hours ? x : b), daily[0]) : null;
  const total60 = daily.reduce((a, x) => a + x.hours, 0);
  const streak = (() => {
    let s = 0;
    for (let i = daily.length - 1; i >= 0 && daily[i].hours > 0; i--) s++;
    return s;
  })();
  /* 汇总只保留合计与连续天数；七日均值仅在 summary.avg_7d 有效时写出 —
     a bare summary:{} must never reach toFixed(undefined) */
  const sum = d.data?.summary;
  const avg7 = sum && typeof sum.avg_7d === "number" && Number.isFinite(sum.avg_7d) ? sum.avg_7d : null;
  /* 选中日期：默认最近有效日；range 左右键、Home/End 原生可用 */
  const [sel, setSel] = useState<number | null>(null);
  const selIdx = Math.min(Math.max(sel ?? daily.length - 1, 0), Math.max(daily.length - 1, 0));
  const selDay = daily.length ? daily[selIdx] : null;
  const [sumRef, sumOn] = useReveal<HTMLParagraphElement>();
  let lineText: string;
  let lineTone: StateTone;
  if (status.waiting) {
    lineText = "正在同步逐日记录…";
    lineTone = "";
  } else if (status.formatProblem !== null) {
    lineText = "逐日记录暂不可用 · 数据格式异常，将自动重试";
    lineTone = "bad";
  } else if (status.failedEmpty) {
    lineText = "游玩记录未能载入 · 将自动重试";
    lineTone = "bad";
  } else if (daily.length === 0) {
    lineText = fresh.tone === "ok" ? "这 60 天还没有逐日记录" : `这 60 天还没有逐日记录 · ${fresh.text}`;
    lineTone = fresh.tone === "ok" ? "" : fresh.tone;
  } else {
    lineText = fresh.text;
    lineTone = fresh.tone;
  }
  return (
    <Section no="04" title="我的时间" hint="近 60 天逐日曲线 · 每周节奏" tone="surface" lcc tall>
      <div className="band-row" data-cols="g">
        <Note seed={5} title="六十天曲线" hint={healthy ? "真实日期定轴 · 一天一点" : "真实日期定轴"}>
          {daily.length > 0 && selDay && geo && (
            <>
              {/* 选中日期 · 时长 · 主要游戏：图上方一行，键盘换日即读 */}
              <div className="day-read">
                <span className="day-read-d">{dayLabel(selDay.d)}</span>
                <span className="day-read-h">{fmtHoursExact(selDay.hours)} 小时</span>
                <span className="day-read-g">{selDay.topGame ?? "没有游戏记录"}</span>
              </div>
              <div className="curve-box">
                <svg
                  className="spark curve"
                  viewBox={`0 0 ${geo.W} 100`}
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`近 60 天每日游玩时长曲线，${geo.first} 至 ${geo.last}，峰值 ${fmtHoursExact(best?.hours ?? 0)} 小时`}
                >
                  <line x1="0" y1="94" x2={geo.W} y2="94" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <polyline
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    points={daily.map((x) => `${geo.xOf(x.d)},${94 - (maxH > 0 ? (x.hours / maxH) * 88 : 0)}`).join(" ")}
                  />
                </svg>
                {best && (
                  <span
                    className="peak-dot"
                    aria-hidden="true"
                    style={{ left: `${(geo.xOf(best.d) / geo.W) * 100}%`, top: `${94 - (maxH > 0 ? (best.hours / maxH) * 88 : 0)}%` }}
                  />
                )}
              </div>
              <div className="curve-axis" aria-hidden="true">
                <span>{geo.first.slice(5).replace("-", "/")}</span>
                <span>{geo.last.slice(5).replace("-", "/")}</span>
              </div>
              {over24 && <p className="over24">单日记录超过 24 小时，按源数据展示</p>}
              <div className="day-pick">
                <label className="day-pick-cap" htmlFor="s04-day-range">选日</label>
                <button type="button" className="step" onClick={() => setSel(Math.max(selIdx - 1, 0))} disabled={selIdx <= 0} aria-label="前一日">−</button>
                <input
                  id="s04-day-range"
                  className="day-range"
                  type="range"
                  min={0}
                  max={Math.max(daily.length - 1, 0)}
                  step={1}
                  value={selIdx}
                  onChange={(e) => setSel(Number(e.target.value))}
                  aria-label="选择日期"
                  aria-valuetext={selDay ? `${dayLabel(selDay.d)}，${fmtHoursExact(selDay.hours)} 小时${selDay.topGame ? `，${selDay.topGame}` : ""}` : undefined}
                />
                <button type="button" className="step" onClick={() => setSel(Math.min(selIdx + 1, daily.length - 1))} disabled={selIdx >= daily.length - 1} aria-label="后一日">＋</button>
              </div>
              <p className={`sum-line${sumOn ? " on" : ""}`} ref={sumRef}>
                近 60 天共 <em className="wh">{hoursFmt(total60 * 60)}</em>，连续游玩{" "}
                <em className="wh">{streak}</em> 天
                {avg7 !== null && (
                  <>；近 7 天平均 <em className="wh">{avg7.toFixed(1)}</em> 小时</>
                )}
                。
              </p>
              <details className="sec-details">
                <summary>查看逐日数据</summary>
                <div className="day-table-wrap" tabIndex={0} aria-label="逐日游玩数据表，可用方向键滚动">
                  <table className="day-table">
                    <thead>
                      <tr><th scope="col">日期</th><th scope="col">时长</th><th scope="col">游戏</th></tr>
                    </thead>
                    <tbody>
                      {daily.map((x) => (
                        <tr key={x.d}><th scope="row">{x.d}</th><td>{fmtHoursExact(x.hours)} 小时</td><td>{x.topGame ?? "—"}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          )}
          {!healthy && <StateLine tone={lineTone}>{lineText}</StateLine>}
        </Note>
        <RhythmNote />
      </div>
    </Section>
  );
}

/* ── 05 游戏库 — the vault: priced value + ranked evidence ──
   C4（PLAN §4 s05）：估值只讲已定价范围，币种写明 USD；覆盖尺只在
   owned>0 且 0≤priced≤owned 时画，冲突并列原数注明范围待核；没有定价
   明示「没有可用价格」，不把未定价推断成免费；右列按价格 / 按类型切换
   同一位置的排名；hours_pct 是时长映射，不作款数覆盖。 */

type ValueRow = { name: string | null; fmt: string; usd: number; hours: number };
type ValueSummary = {
  owned: number;
  priced: number;
  valueUsd: number;
  dormantN: number;
  usdPerHour: number | null;
  top: ValueRow[];
  topPresent: boolean;
};

function parseLibraryValue(raw: unknown): Shape<ValueSummary> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  const sum = r.summary;
  if (!sum || typeof sum !== "object" || Array.isArray(sum)) return { value: null, problem: "缺少 summary" };
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const s = sum as Record<string, unknown>;
  const owned = num(s.owned);
  const priced = num(s.priced);
  const valueUsd = num(s.value_usd);
  if (owned === null || priced === null || valueUsd === null) return { value: null, problem: "估值字段无效" };
  const top: ValueRow[] = [];
  if (Array.isArray(r.top_value)) {
    for (const item of r.top_value) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "价格行格式异常" };
      const x = item as Record<string, unknown>;
      const usd = num(x.usd);
      if (usd === null) return { value: null, problem: "价格行 usd 无效" };
      top.push({
        name: typeof x.name === "string" ? x.name : null,
        fmt: typeof x.fmt === "string" ? x.fmt : "",
        usd,
        hours: num(x.hours) ?? 0,
      });
    }
  }
  return {
    value: {
      owned,
      priced,
      valueUsd,
      dormantN: num(s.dormant_n) ?? 0,
      usdPerHour: num(s.usd_per_hour),
      top,
      topPresent: Array.isArray(r.top_value),
    },
    problem: null,
  };
}

function parseGenres(raw: unknown): Shape<{ mix: GenreRow[] }> {
  if (raw == null) return { value: null, problem: null };
  if (typeof raw !== "object" || Array.isArray(raw)) return { value: null, problem: "响应不是对象" };
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.mix)) return { value: null, problem: "缺少 mix 数组" };
  const mix: GenreRow[] = [];
  for (const item of r.mix) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { value: null, problem: "类型行格式异常" };
    const x = item as Record<string, unknown>;
    if (typeof x.genre !== "string") return { value: null, problem: "类型行缺少 genre" };
    if (typeof x.hours !== "number" || !Number.isFinite(x.hours) || x.hours < 0) return { value: null, problem: "类型 hours 无效" };
    mix.push({
      genre: x.genre,
      games: typeof x.games === "number" && Number.isInteger(x.games) && x.games >= 0 ? x.games : 0,
      hours: x.hours,
    });
  }
  return { value: { mix }, problem: null };
}

type VaultTab = "price" | "genre";

function VaultBand() {
  const near = useNearBand("s05");
  const v = usePoll<LibraryValueResp>("/api/library-value", 300000, 4, near);
  const g = usePoll<GenresResp>("/api/genres", 600000, 3, near);
  const vAge = useAge(v.updatedAt);
  const gAge = useAge(g.updatedAt);
  const vShape = useMemo(() => parseLibraryValue(v.data), [v.data]);
  const gShape = useMemo(() => parseGenres(g.data), [g.data]);
  const vStatus = pollStatus(v, vShape, vAge);
  const gStatus = pollStatus(g, gShape, gAge);
  const val = vStatus.usable ? vShape.value : null;
  const genres = useMemo(
    () => (gStatus.usable ? [...(gShape.value?.mix ?? [])].sort((a, b) => b.hours - a.hours).slice(0, 7) : []),
    [gStatus.usable, gShape],
  );
  const [tab, setTab] = useState<VaultTab>("price");
  const fresh = freshnessNote(vStatus.fresh, vStatus.refreshFailed);
  const gFresh = freshnessNote(gStatus.fresh, gStatus.refreshFailed);
  const healthyV = vStatus.current && val !== null;
  /* the coverage ruler only draws on a sane range: owned>0 and 0≤priced≤owned.
     A conflicted range keeps both raw numbers with a 范围待核 note instead. */
  const covOk = val != null && val.owned > 0 && val.priced >= 0 && val.priced <= val.owned;
  const covConflict = val != null && val.priced > val.owned;
  const topPrice = useMemo(() => (val ? [...val.top].sort((a, b) => b.usd - a.usd).slice(0, 6) : []), [val]);
  const maxP = topPrice.length ? Math.max(...topPrice.map((t) => t.usd)) : 0;
  const maxG = genres.length ? Math.max(...genres.map((x) => x.hours)) : 0;
  const [sumRef, sumOn] = useReveal<HTMLParagraphElement>();
  return (
    <Section no="05" title="游戏库" hint="定价覆盖 · 类型与最贵" tone="surface-end" tall>
      <div className="band-row" data-cols="h">
        <Note seed={6} title="估值" hint={healthyV ? `已定价游戏 · ${fresh.text}` : "已定价游戏"}>
          {vStatus.waiting && <StateLine tone="">正在同步库存估值…</StateLine>}
          {vStatus.formatProblem !== null && <StateLine tone="bad">库存估值暂不可用 · 数据格式异常，将自动重试</StateLine>}
          {vStatus.failedEmpty && <StateLine tone="bad">库存估值未能载入 · 将自动重试</StateLine>}
          {val && (
            <>
              <div className="val-hero">
                <div className="val-cap">已定价游戏估值</div>
                {/* priced 0 is "no usable price" — never read as everything free */}
                {val.priced === 0 ? (
                  <div className="val-none">没有可用价格</div>
                ) : (
                  <div className="val-num">${Math.round(val.valueUsd).toLocaleString("en-US")}<span className="cur">USD</span></div>
                )}
                <p className={`sum-line${sumOn ? " on" : ""}`} ref={sumRef}>
                  库中 <em className="wh">{val.owned}</em> 款，<em className="wh">{val.priced}</em> 款有价格记录{covConflict ? " · 范围待核" : ""}。
                </p>
                {covOk && (
                  <>
                    <div className="cov" role="img" aria-label={`定价覆盖 ${val.priced} / ${val.owned} 款`}>
                      <i style={{ width: `${Math.round((val.priced / val.owned) * 100)}%` }} />
                    </div>
                    <div className="cov-scale" aria-hidden="true"><span>0</span><span>{val.owned} 款</span></div>
                  </>
                )}
              </div>
              <div className="ladder-list">
                <div className="ladder-row"><span className="nm">超过一年未玩</span><span className="hrs">{val.dormantN} 款</span></div>
                <div className="ladder-row"><span className="nm">每小时估值</span><span className="hrs">{val.usdPerHour !== null && val.priced > 0 ? `$${val.usdPerHour.toFixed(2)}` : "—"}</span></div>
              </div>
            </>
          )}
        </Note>
        <Note
          seed={18}
          title="排行"
          hint={tab === "price" ? (vStatus.usable ? "按 usd 统一比较 · 原币作详情" : "需要库存估值") : "按游玩小时 · 一款可属多类"}
        >
          <SegToggle<VaultTab>
            legend="排行口径"
            value={tab}
            options={[
              { value: "price", label: "按价格" },
              { value: "genre", label: "按类型" },
            ]}
            onChange={setTab}
          />
          {tab === "price" ? (
            <>
              {vStatus.waiting && <StateLine tone="">正在同步价格排行…</StateLine>}
              {vStatus.formatProblem !== null && <StateLine tone="bad">价格排行暂不可用 · 数据格式异常，将自动重试</StateLine>}
              {vStatus.failedEmpty && <StateLine tone="bad">价格排行未能载入 · 将自动重试</StateLine>}
              {val && topPrice.length === 0 && (
                <div className="wire-row"><span className="gm">{val.topPresent ? "还没有价格记录" : "价格明细未返回"}</span></div>
              )}
              {vStatus.usable && !vStatus.current && topPrice.length > 0 && <StateLine tone={fresh.tone}>{fresh.text}</StateLine>}
              {topPrice.length > 0 && (
                <div className="ladder-list">
                  {topPrice.map((t, i) => {
                    const nm = t.name ?? t.fmt;
                    const tip = [nm, `原价 ${t.fmt}`, `约 $${Math.round(t.usd)} USD`];
                    return (
                      /* 长名可折行，价格保持右缘，条形图独占一行不与文字重叠 */
                      <div
                        key={`${t.fmt}-${i}`}
                        className="ladder-row wrap-row"
                        onPointerEnter={(e) => {
                          if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, tip);
                          else flashTip(e.clientX, e.clientY, tip);
                        }}
                        onPointerMove={(e) => {
                          if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                        }}
                        onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
                      >
                        <span className="rk">{String(i + 1).padStart(2, "0")}</span>
                        <span className="nm">{nm}</span>
                        <span className="cbar"><i style={{ width: `${maxP > 0 ? Math.round((t.usd / maxP) * 100) : 0}%` }} /></span>
                        <span className="hrs">{t.fmt || `$${Math.round(t.usd)}`}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {gStatus.waiting && <StateLine tone="">正在同步类型分布…</StateLine>}
              {gStatus.formatProblem !== null && <StateLine tone="bad">类型分布暂不可用 · 数据格式异常，将自动重试</StateLine>}
              {gStatus.failedEmpty && <StateLine tone="bad">类型分布未能载入 · 将自动重试</StateLine>}
              {gStatus.usable && genres.length === 0 && <div className="wire-row"><span className="gm">暂无类型数据</span></div>}
              {gStatus.usable && !gStatus.current && genres.length > 0 && <StateLine tone={gFresh.tone}>{gFresh.text}</StateLine>}
              {genres.length > 0 && (
                <div className="ladder-list">
                  {genres.map((x, i) => {
                    const tip = [x.genre, `${x.games} 款游戏 · 终身 ${hoursFmt(x.hours * 60)}`];
                    return (
                      <div
                        key={`${x.genre}-${i}`}
                        className="ladder-row"
                        onPointerEnter={(e) => {
                          if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, tip);
                          else flashTip(e.clientX, e.clientY, tip);
                        }}
                        onPointerMove={(e) => {
                          if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                        }}
                        onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
                      >
                        <span className="rk">{String(i + 1).padStart(2, "0")}</span>
                        <span className="nm">{x.genre}</span>
                        <span className="cbar"><i style={{ width: `${maxG > 0 ? Math.round((x.hours / maxG) * 100) : 0}%` }} /></span>
                        <span className="hrs">{hoursFmt(x.hours * 60)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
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
      /* §5: close hands focus back to the row that opened the sheet; if a
         live poll removed that row meanwhile, land on the section title
         instead of dropping focus to <body> */
      const back = restoreRef.current;
      if (back && back.isConnected) back.focus({ preventScroll: true });
      else focusSectionTitle("s01");
    };
  }, [onClose]);
  /* B3: lock background scroll while the sheet is open — the mask stops
     wheel/touch from scrolling the nine bands underneath. The scrollbar
     width is compensated so the layout does not shift when the lock lands. */
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const gap = Math.max(0, window.innerWidth - html.clientWidth);
    const prevOverflow = html.style.overflow;
    const prevPad = body.style.paddingRight;
    html.style.overflow = "hidden";
    if (gap > 0) body.style.paddingRight = `${gap}px`;
    return () => {
      html.style.overflow = prevOverflow;
      body.style.paddingRight = prevPad;
    };
  }, []);
  const live = d.data?.live;
  const liveAt = live && typeof live === "object" && "updated_at" in live ? parseMeSampleTime(live.updated_at).at : null;
  const liveCurrent = !d.error && currentFriendSample(liveAt, meNowMs());
  const games = (d.data?.games ?? []).slice(0, 8);
  const maxH = Math.max(...games.map((g) => g.hours), 1);
  // picked day vs the FULL recorded window (date=all — the collector's
  // whole retention period, not a 7-day week), each self-quartiled
  const T = useMemo(() => quartiles(pick.hours.filter((v) => v > 0)), [pick.hours]);
  const T7 = useMemo(() => quartiles((pick.allHours ?? []).filter((v) => v > 0)), [pick.allHours]);
  return (
    <div className="mask" onClick={onClose} role="presentation">
      <div className="dossier" ref={boxRef} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="dossier-nm">
        <div className="dossier-head">
          {live?.avatarfull && (
            <img src={live.avatarfull} alt="" referrerPolicy="no-referrer" className="dossier-ava" />
          )}
          <div>
            {live?.profileurl ? (
              <a id="dossier-nm" className="nm" href={live.profileurl} target="_blank" rel="noreferrer" title="打开 Steam 个人主页" style={{ color: "inherit", textDecoration: "none" }}>
                {live.personaname ?? pick.name}
              </a>
            ) : (
              <div id="dossier-nm" className="nm">{live?.personaname ?? pick.name}</div>
            )}
            <div className="st">
              {!live || !liveCurrent ? <span>{live?.gameextrainfo ? '上次在玩 · ' + live.gameextrainfo : '状态未知'}</span>
                : live.gameextrainfo ? <span className="on">{live.gameextrainfo}</span>
                  : <span>{live.personastate === 0 ? "离线" : Number.isInteger(live.personastate) && live.personastate > 0 && live.personastate <= 6 ? "在线" : "状态未知"}</span>}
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
                onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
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
                    onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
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

/* ── 06 更新与成就 — the world: news, rare, risk ──
   D1（PLAN §4 s06）：新闻按有效日期取最新一条作 24px 主标题，其余五条带
   时间与游戏名、原生 details 展开已返回的其余项；有效原链接保留（坏链
   退为可读文本，新窗口有可访问提示）；稀有成就按真实 pct 点图（0–100
   印刻度，越靠左越稀有，超范围值不给错误位置）；封禁收成底部单行
   disclosure（已检查 N 人，M 人有记录），展开才见人员、记录类型与有效
   天数，缺日期写「时间未知」，无排名无评语；normalizeBans 的
   null/矛盾计数/名单不符保护原样保留，失败与格式异常各有独立重试。 */
function WorldBand() {
  const near = useNearBand("s06");
  const news = usePoll<NewsResp>("/api/news?limit=8", 300000, 3, near);
  const rare = usePoll<RareAchievementsResp>("/api/rare-achievements", 600000, 3, near);
  // local retry nonce: /api/bans ignores unknown query params; a new path
  // key makes usePoll start a fresh fetch while keeping this block isolated
  const [bansTry, setBansTry] = useState(0);
  const bans = usePoll<BansResp>(bansTry ? `/api/bans?retry=${bansTry}` : "/api/bans", 600000, 3, near);
  const bansView = useMemo(() => normalizeBans(bans.data as unknown), [bans.data]);
  const bd = bansView.data;
  const [moreNews, setMoreNews] = useState(false);
  const retryBans = () => {
    if (bans.fetching) return;
    setBansTry((n) => n + 1);
  };
  /* only rows with a valid date compete for the hero slot; the rest keep
     the returned order; a non-http url renders as readable text */
  const items = news.data?.news ?? [];
  const validDate = (d: unknown): number => (typeof d === "number" && Number.isFinite(d) && d > 0 ? d : 0);
  const dateStr = (d: number) => new Date(d * 1000).toLocaleDateString("zh-CN", { timeZone: "Asia/Singapore" });
  const linkOf = (u: string): string | null => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);
  const hero = items.reduce<{ i: number; date: number } | null>((b, x, i) => {
    const d = validDate(x.date);
    return d > 0 && (!b || d > b.date) ? { i, date: d } : b;
  }, null);
  const heroItem = hero ? items[hero.i] : null;
  const rest = items.filter((_, i) => i !== hero?.i);
  const restShown = rest.slice(0, 5);
  const restMore = rest.slice(5);
  const heroLink = heroItem ? linkOf(heroItem.url) : null;
  const newsRow = (n: NewsResp["news"][number], key: string): ReactNode => {
    const href = linkOf(n.url);
    const d = validDate(n.date);
    const inner = (
      <>
        <span className="tm">{d > 0 ? dateStr(d) : "时间未知"}</span>
        <span className="nb">
          <span className="who">{n.game_name}</span>
          <span className="gm">{n.title}</span>
        </span>
      </>
    );
    return href ? (
      <a key={key} className="wire-row news-row" href={href} target="_blank" rel="noreferrer" title={`${n.game_name} 公告 · 新窗口打开${d > 0 ? ` · ${dateStr(d)}` : ""}`}>
        {inner}
      </a>
    ) : (
      <div key={key} className="wire-row news-row" title="原链接无效 · 仅显示文本">{inner}</div>
    );
  };
  return (
    <Section no="06" title="更新与成就" hint="最新公告 · 稀有成就 · 封禁档案" tall>
      <div className="band-row" data-cols="i">
        <Note seed={8} title="更新公告" hint={heroItem ? "最新一条 · 点击打开" : "最新补丁"}>
          {heroItem && (
            heroLink ? (
              <a className="news-hero" href={heroLink} target="_blank" rel="noreferrer" title={`${heroItem.game_name} 公告 · 新窗口打开`}>
                <span className="nh-game">{heroItem.game_name}</span>
                <span className="nh-title">{heroItem.title}</span>
                <span className="nh-date">{heroItem.update_type} · {dateStr(validDate(heroItem.date) || 0)}</span>
              </a>
            ) : (
              <div className="news-hero plain">
                <span className="nh-game">{heroItem.game_name}</span>
                <span className="nh-title">{heroItem.title}</span>
                <span className="nh-date">原链接无效 · {heroItem.update_type}</span>
              </div>
            )
          )}
          {restShown.map((n) => newsRow(n, `${n.appid}-${n.title}-r${rest.indexOf(n)}`))}
          {restMore.length > 0 && (
            <details className="sec-details" onToggle={(e) => setMoreNews((e.target as HTMLDetailsElement).open)}>
              <summary>{moreNews ? "收起其余公告" : `展开其余 ${restMore.length} 条`}</summary>
              {restMore.map((n) => newsRow(n, `${n.appid}-${n.title}-m${restMore.indexOf(n)}`))}
            </details>
          )}
          {items.length === 0 && (
            <div className="wire-row"><span className="gm">
              {news.error && !news.data ? "公告未能载入 · 将自动重试" : news.data ? "暂无更新公告" : "正在同步更新公告…"}
            </span></div>
          )}
          {news.data && items.length > 0 && hero === null && (
            <div className="wire-row"><span className="gm">返回的公告均无有效日期 · 按原顺序显示</span></div>
          )}
        </Note>
        <Note seed={9} title="稀有成就" hint="全球解锁率 · 点越靠左越稀有">
          <div className="rare-plot" role="img" aria-label="稀有成就全球解锁率点图，0 至 100 刻度，点越靠左越稀有">
            <div className="rare-axis" aria-hidden="true"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
            {(rare.data?.rare ?? []).slice(0, 5).map((r) => {
              const lines = [r.label ?? r.apiname, `${r.game} · 全服 ${r.pct}% 解锁`, typeof r.days_ago === "number" ? `解锁于 ${r.days_ago} 天前${r.unlocked_on ? `（${r.unlocked_on}）` : ""}` : r.unlocked_on ? `解锁于 ${r.unlocked_on}` : ""].filter(Boolean);
              const pos = r.pct >= 0 && r.pct <= 100 ? r.pct : null; // 超范围值不给错误位置
              return (
                <div
                  key={r.apiname}
                  className="rare-row"
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                    else flashTip(e.clientX, e.clientY, lines);
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                  }}
                  onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
                >
                  <span className="nm">{r.label ?? r.apiname}</span>
                  <span className="rare-track">{pos !== null && <i className="rare-dot" style={{ left: `${pos}%` }} />}</span>
                  <span className="hrs">{r.pct.toFixed(1)}%</span>
                </div>
              );
            })}
          </div>
          {(rare.data?.rare ?? []).length === 0 && <div className="wire-row"><span className="gm">
            {rare.error && !rare.data ? "稀有成就未能载入 · 将自动重试" : rare.data ? "暂无稀有成就" : "正在同步稀有成就…"}
          </span></div>}
        </Note>
        <Note seed={10} title="封禁记录" hint="只陈述检查结果 · 不排名">
          {bd && (
            <details className="sec-details bans-disclosure">
              <summary>已检查 {bd.checked} 人，{bd.flagged} 人有记录</summary>
              <div className="bans-list">
                {bd.flaggedFriends.length === 0 && (
                  <div className="wire-row"><span className="gm">
                    {bd.checked > 0 ? `${bd.checked} 位好友 · 记录清白` : "已检查 0 位好友 · 暂无封禁记录"}
                  </span></div>
                )}
                {bd.flaggedFriends.map((b) => (
                  <div key={b.steamid} className="bans-row">
                    <span className="nm">{safeName(b.name)}</span>
                    <span className="kind">{b.kind}</span>
                    <span className="hrs">{b.daysSinceLastBan == null ? "时间未知" : `${b.daysSinceLastBan} 天前`}</span>
                  </div>
                ))}
              </div>
            </details>
          )}
          {!bd && !bans.data && (
            <div className="wire-row">
              <span className="gm">
                {bans.error
                  ? "封禁数据请求失败 · 将自动重试"
                  : bans.updatedAt > 0
                    ? "封禁数据格式异常（响应为空或非对象）· 未显示记录"
                    : "加载中…"}
              </span>
              {(bans.error || bans.updatedAt > 0) && (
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
          {bd && bans.error && (
            <StateLine tone="bad">刷新失败 · 显示上次结果</StateLine>
          )}
        </Note>
      </div>
    </Section>
  );
}

/* ── 07 共玩趋势 — ebb & flow: coplay + movers + hot week ──
   D2（PLAN §4 s07）：共玩只到同一小时（my_polls 写「我的采样 N 次」，
   names 是聚合文本只展示不拆身份）；统计范围用 total_30d；双周增减以
   prev → as_of 标日期，d_total 本就是累计分钟差（不再多乘 60），两份
   快照齐且有变化才画以 0 为中线的正负条，缺日期写「还需要第二份快照」，
   日期齐且两组均空恰好一行「两次记录间没有变化」；近两周热门按
   playtime_2weeks 口径命名并旁列人数，保留 App 570 等未知名称。 */
function RhythmBand() {
  const near = useNearBand("s07");
  const cop = usePoll<CoplayResp>("/api/coplay", 300000, 3, near);
  const mov = usePoll<MoversResp>("/api/movers", 300000, 3, near);
  const hot = usePoll<HotWeekResp>("/api/hot-week?limit=6", 300000, 3, near);
  const [copOpen, setCopOpen] = useState(false);
  const w700 = useMedia("(min-width: 701px)");
  const copFirst = w700 ? 6 : 3;
  const moments = cop.data?.moments ?? [];
  /* 常显区固定首段：只渲染前 copFirst 条，其余仅由 details 渲染一次；
     open 只控制摘要文案，绝不把首段扩成全量（否则 5 变 7 且重复） */
  const copVisible = moments.slice(0, copFirst);
  const copRest = moments.slice(copFirst);
  /* 两份快照齐（prev 与 as_of 都有日期）才比较；d_total 已是分钟差 */
  const movData = mov.data;
  const moversReady = movData != null && movData.prev != null && movData.as_of != null;
  const gainers = moversReady ? [...movData.gainers].sort((a, b) => b.d_total - a.d_total).slice(0, 4) : [];
  const losers = moversReady ? [...movData.losers].sort((a, b) => a.d_total - b.d_total).slice(0, 3) : [];
  const maxMove = Math.max(...[...gainers, ...losers].map((g) => Math.abs(g.d_total)), 1);
  const hotList = [...(hot.data?.hot_games ?? [])].sort((a, b) => b.week_hours - a.week_hours).slice(0, 6);
  const maxHot = hotList.length ? Math.max(...hotList.map((h) => h.week_hours)) : 0;
  return (
    <Section no="07" title="共玩趋势" hint="同一个小时 · 两次快照 · 近两周热门" tall>
      <div className="band-row" data-cols="g">
        <Note seed={12} title="共玩时刻" hint={cop.data ? "近 30 天 · 同一个小时" : "同一游戏 · 同一个小时"}>
          {copVisible.map((m) => {
            const who = m.names || "好友们";
            const samples = m.my_polls || 0;
            const hh = String(m.h).padStart(2, "0");
            const lines = [`${m.d.slice(5)} ${hh}:00 · 同一个小时`, `${m.name} · 和 ${who}`, samples > 0 ? `我的采样 ${samples} 次` : ""].filter(Boolean);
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
                onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
              >
                {/* 日期+小时在第一行、采样次数在右；对象与游戏第二行 —— names 是聚合文本，只展示不拆 */}
                <span className="cr-when">{m.d.slice(5)} {hh}:00</span>
                <span className="cr-hrs">{samples > 0 ? `采样 ${samples} 次` : ""}</span>
                <span className="cr-line">
                  和 <span className="cr-who">{who}</span>
                  {" · "}
                  <span className="cr-game" style={{ "--gc": crayon(m.name).solid } as CSSProperties}>{m.name}</span>
                </span>
              </div>
            );
          })}
          {copRest.length > 0 && (
            <details className="sec-details" onToggle={(e) => setCopOpen((e.target as HTMLDetailsElement).open)}>
              <summary>{copOpen ? "收起共玩时刻" : `展开其余 ${copRest.length} 条`}</summary>
              {copRest.map((m) => {
                const who = m.names || "好友们";
                const samples = m.my_polls || 0;
                const hh = String(m.h).padStart(2, "0");
                return (
                  <div key={`${m.d}-${m.h}-${m.name}`} className="coplay-row">
                    <span className="cr-when">{m.d.slice(5)} {hh}:00</span>
                    <span className="cr-hrs">{samples > 0 ? `采样 ${samples} 次` : ""}</span>
                    <span className="cr-line">
                      和 <span className="cr-who">{who}</span>
                      {" · "}
                      <span className="cr-game" style={{ "--gc": crayon(m.name).solid } as CSSProperties}>{m.name}</span>
                    </span>
                  </div>
                );
              })}
            </details>
          )}
          {moments.length === 0 && (
            <div className="wire-row"><span className="gm">
              {cop.error && !cop.data ? "共玩时刻未能载入 · 将自动重试" : cop.data ? "近 30 天没有共玩记录" : "正在同步共玩时刻…"}
            </span></div>
          )}
        </Note>
        <div className="col-stack">
          <Note seed={14} title="近两周热门" hint="好友双周时长 · 旁列人数">
            {hotList.map((h) => (
              <div
                key={h.appid}
                className="ladder-row"
                onPointerEnter={(e) => {
                  const lines = [h.name, `近两周 ${hoursFmt(h.week_hours * 60)} · ${h.players} 位好友在玩`, h.my_hours > 0 ? `我 ${hoursFmt(h.my_hours * 60)}` : ""].filter(Boolean);
                  if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                  else flashTip(e.clientX, e.clientY, lines);
                }}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                }}
                onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
              >
                <span className={`nm${/^App \d+$/.test(h.name ?? "") ? " dim" : ""}`}>{h.name}</span>
                <span className="cbar"><i style={{ width: `${maxHot > 0 ? Math.round((h.week_hours / maxHot) * 100) : 0}%` }} /></span>
                <span className="hrs">{hoursFmt(h.week_hours * 60)} · {h.players} 人</span>
              </div>
            ))}
            {hotList.length === 0 && (
              <div className="wire-row"><span className="gm">
                {hot.error && !hot.data ? "近两周热门未能载入 · 将自动重试" : hot.data ? "近两周没有热门游戏" : "正在同步近两周热门…"}
              </span></div>
            )}
          </Note>
          <Note seed={13} title="两次快照变化" hint={moversReady ? `${movData.prev} → ${movData.as_of}` : "两次采集对比"}>
            {!movData && <StateLine tone="">正在同步两次快照…</StateLine>}
            {movData && moversReady && gainers.length + losers.length === 0 && (
              <div className="wire-row"><span className="gm">两次记录间没有变化</span></div>
            )}
            {movData && !moversReady && (
              <div className="wire-row"><span className="gm">还需要第二份快照 · 有了两次采集才能比较增减</span></div>
            )}
            {mov.error && !movData && <StateLine tone="bad">两次快照未能载入 · 将自动重试</StateLine>}
            {moversReady && gainers.length + losers.length > 0 && (
              <div className="move-list">
                {[...gainers, ...losers].map((g) => {
                  const up = g.d_total > 0;
                  const w = (Math.abs(g.d_total) / maxMove) * 50;
                  const lines = [g.name, `${up ? "+" : "−"}${hoursFmt(Math.abs(g.d_total))} · 两次快照之间`, `prev ${movData.prev} → as_of ${movData.as_of}`];
                  return (
                    <div
                      key={g.appid}
                      className="move-row"
                      onPointerEnter={(e) => {
                        if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                        else flashTip(e.clientX, e.clientY, lines);
                      }}
                      onPointerMove={(e) => {
                        if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                      }}
                      onPointerLeave={(e) => { if (e.pointerType === "mouse") hideTip(); }}
                    >
                      <span className="nm">{g.name}</span>
                      <span className="move-track"><i className={up ? "up" : "down"} style={{ width: `${Math.round(w)}%` }} /></span>
                      <span className={`hrs${up ? " up" : " down"}`}>{up ? "+" : "−"}{hoursFmt(Math.abs(g.d_total))}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Note>
        </div>
      </div>
    </Section>
  );
}

/* ── 08 游戏架 — covers paged 8 / 6 / 4 / 3, every page reachable ──
   D3（PLAN §4 s08）：保留先筛 header_image、取前 24、按 hours 降序的选集；
   桌面每页 8（上排 3 等分 + 下排 5 列）、平板 6（两排三列）、390 每页 4
   （一大 + 三行左图右文）、320 每页 3（一大两小）；末页不足从左对齐；
   换宽度按第一条可见 appid 重算页码；控件「上一页 1 / N 下一页」与
   「全部 / 好友在玩」；整项可点，460:215 显式尺寸 + 惰性 + no-referrer，
   封面缺失保持占位并写「封面暂缺」，有效商店链接不变；LIVE 盖章仍只在
   0→正数时重播（Map 签名对比），翻页/筛选/图片完成不重播；好友源失效
   撤 LIVE 标签与读屏计数（无 steamid 数据源不变）。 */
type GameRow = { appid: number; name: string; header_image: string | null; hours: number };

function ShelfBand({ live }: { live: Map<string, number> }) {
  const near = useNearBand("s08");
  const g = usePoll<{ games: GameRow[] }>("/api/games?limit=48", 600000, 3, near);
  const [mode, setMode] = useState<"all" | "live">("all");
  const [page, setPage] = useState(0);
  const w1024 = useMedia("(min-width: 1024px)");
  const w640 = useMedia("(min-width: 640px)");
  const w361 = useMedia("(min-width: 361px)");
  const perPage = w1024 ? 8 : w640 ? 6 : w361 ? 4 : 3;
  const games = g.data?.games ?? [];
  const illustrated = games.filter((x) => x.header_image);
  // A valid collection with no artwork still has names, hours and store links.
  const covers = useMemo(
    () => (illustrated.length ? illustrated : games).slice(0, 24).sort((a, b) => b.hours - a.hours),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stable per poll payload
    [g.data],
  );
  const list = useMemo(
    () => (mode === "live" ? covers.filter((x) => (live.get(normGame(x.name)) ?? 0) > 0) : covers),
    [covers, mode, live],
  );
  const pages = Math.max(Math.ceil(list.length / perPage), 1);
  const pageClamped = Math.min(page, pages - 1);
  const visible = list.slice(pageClamped * perPage, pageClamped * perPage + perPage);
  /* PLAN §4 s08：桌面 8 = 上排 3 张等分 + 下排 5 列；平板 6 = 两排三列；
     390 一大加三行、320 一大两小 —— hero 行数随档位，末页从左自然收拢 */
  const heroes = perPage === 8 ? visible.slice(0, 3) : perPage === 6 ? [] : visible.slice(0, 1);
  const smalls = perPage === 8 ? visible.slice(3) : perPage === 6 ? visible : visible.slice(1);
  /* 换宽度按第一条可见 appid 重算页码：记住当前页首的 appid，分页大小
     变化时把页码重定位到它现在所在页；筛选/数据变化则钳回最后一页 */
  const firstIdRef = useRef<number | null>(null);
  const prevPerPage = useRef<number>(perPage);
  useEffect(() => {
    if (prevPerPage.current !== perPage) {
      const id = firstIdRef.current;
      const idx = id != null ? list.findIndex((x) => x.appid === id) : -1;
      setPage(idx >= 0 ? Math.floor(idx / perPage) : Math.min(page, pages - 1));
      prevPerPage.current = perPage;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-locate only when the grid re-pages
  }, [perPage]);
  const pageSig = `${mode}|${page}|${perPage}|${list.length}`;
  useEffect(() => {
    firstIdRef.current = visible[0]?.appid ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- record only the visible first item
  }, [pageSig]);
  // the LIVE stamp-in replays only when the playing MAP actually changes —
  // the signature carries title+count, so a 1→3 count change updates the
  // number WITHOUT replaying the stamp (already-live covers are skipped by
  // the prev-set diff); only newly lit covers (0 → positive) get the 0.5s
  // ink reveal, and a drop to 0 just removes the tag. Identical polls
  // (same titles AND counts) never touch the animation. Page flips and
  // filter switches leave the signature untouched, so they never replay.
  // Reduced motion: static tag, no stamp class at all.
  const sig = useMemo(() => [...live.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${k}:${n}`).join("|"), [live]);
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
  const coverCard = (game: GameRow): ReactNode => {
    const liveCount = live.get(normGame(game.name)) ?? 0;
    return (
      <a
        key={game.appid}
        className={`cover-note${game.header_image ? "" : " no-img"}${liveCount > 0 ? " live-cover" : ""}`}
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
        {liveCount > 0 && (
          <span className="cover-live" aria-hidden="true"><i />在玩{liveCount > 1 ? ` · ${liveCount}` : ""}</span>
        )}
        {game.header_image ? (
          <img
            src={game.header_image}
            alt=""
            width={460}
            height={215}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="cover-img"
            onError={(e) => {
              // weak-network fallback: the stylesheet's 封面暂缺 frame, never a broken icon
              const el = e.currentTarget;
              el.style.display = "none";
              el.closest(".cover-note")?.classList.add("no-img");
            }}
          />
        ) : null}
        <div className="cover-meta">
          <span className="nm">{game.name}</span>
          <span className="hrs">{hoursFmt(game.hours * 60)}</span>
        </div>
      </a>
    );
  };
  return (
    <Section no="08" title="游戏架" hint="按时长排布 · 每页逐款可达" tall>
      <div className="shelf-pager">
        <SegToggle legend="游戏架筛选" value={mode} options={[{ value: "all", label: "全部" }, { value: "live", label: "好友在玩" }]} onChange={(v) => { setMode(v); setPage(0); }} />
        <div className="pager-ctl">
          <button type="button" className="pager-step" onClick={() => setPage(Math.max(pageClamped - 1, 0))} disabled={pageClamped <= 0} aria-label="上一页">‹</button>
          <span className="pager-pos">{list.length > 0 ? `${pageClamped + 1} / ${pages}` : "—"}</span>
          <button type="button" className="pager-step" onClick={() => setPage(Math.min(pageClamped + 1, pages - 1))} disabled={pageClamped >= pages - 1} aria-label="下一页">›</button>
        </div>
      </div>
      <div className="shelf-row" data-per={perPage} aria-busy={g.data == null && g.error == null || undefined}>
        {visible.length > 0 && (
          <>
            <div className="shelf-hero">{heroes.map((x) => coverCard(x))}</div>
            <div className="shelf-smalls">{smalls.map((x) => coverCard(x))}</div>
          </>
        )}
      </div>
      {g.data != null && mode === "live" && list.length === 0 && (
        <div className="wire-row"><span className="gm">暂无可确认的在玩记录，可切回全部</span></div>
      )}
      {covers.length === 0 && <div className="wire-row"><span className="gm">
        {g.error && !g.data ? "游戏架未能载入 · 将自动重试" : g.data ? "暂无游戏架数据" : "正在同步游戏架…"}
      </span></div>}
    </Section>
  );
}

/* ── 09 共同游戏 — common ground: shared games + night owls ──
   D4（PLAN §4 s09）：按好友人数优先、好友分钟次序排列；每行先读
   「游戏名 N 位好友拥有」，下面是共用零点与统一上界的「我」「好友合计」
   两条横线，独立数值可读并保留 0 h；初始八款手机四款，展开至全部已返回
   条目；每款可展开名单和个人时长，friends 最多列八人并写「列出 X / N 人」
   （不能当完整名单）；无 steamid 不跳档案。夜猫子改为「深夜采样 · 00–06」
   次要数据，注明「每 60 次状态采样折算 1 小时，含离线」，相同值合并为
   「N 人同为 X h」与可展开姓名，不做终身/冠军/上限宣传。 */
function CommonBand() {
  const near = useNearBand("s09");
  const sh = usePoll<SharedResp>("/api/shared", 600000, 3, near);
  const nowl = usePoll<NightOwlsResp>("/api/night-owls", 600000, 3, near);
  const [open, setOpen] = useState(false);
  const w700 = useMedia("(min-width: 701px)");
  const first = w700 ? 8 : 4;
  /* 好友人数优先、好友分钟次序 —— 独立于返回顺序，便于对照阅读 */
  const shared = useMemo(
    () => [...(sh.data?.shared_games ?? [])].sort((a, b) => b.friend_count - a.friend_count || b.friend_hours_total - a.friend_hours_total),
    [sh.data],
  );
  /* 共用零点、统一上界：两条横线都以「两者的最大值」为准 */
  const maxTrack = Math.max(...shared.map((s) => Math.max(s.my_hours, s.friend_hours_total)), 1);
  /* 常显区固定首段：只渲染前 first 款，其余仅由 details 渲染一次；
     open 只控制摘要文案（否则 12 变 20 且重复） */
  const visible = shared.slice(0, first);
  const rest = shared.length > first ? shared.slice(first) : [];
  const duoRow = (s: SharedResp["shared_games"][number], key: string): ReactNode => {
    const names = [...s.friends].sort((a, b) => b.hours - a.hours);
    const shown = names.slice(0, 8);
    return (
      <div key={key} className="duo-row">
        <div className="duo-head">
          <span className="nm">{s.name}</span>
          <span className="duo-own">{s.friend_count} 位好友拥有</span>
        </div>
        <div className="duo-tracks">
          <div className="duo-track">
            <span className="duo-cap">我</span>
            <span className="duo-bar"><i style={{ width: `${Math.round((s.my_hours / maxTrack) * 100)}%` }} /></span>
            <span className="duo-val">{hoursFmt(s.my_hours * 60)}</span>
          </div>
          <div className="duo-track">
            <span className="duo-cap">好友合计</span>
            <span className="duo-bar"><i style={{ width: `${Math.round((s.friend_hours_total / maxTrack) * 100)}%` }} /></span>
            <span className="duo-val">{hoursFmt(s.friend_hours_total * 60)}</span>
          </div>
          {names.length > 0 && (
            <details className="duo-names">
              <summary>名单 · 列出 {shown.length} / {s.friend_count} 人</summary>
              {shown.map((f) => (
                <div key={f.name} className="duo-friend">
                  <span className="nm">{safeName(f.name)}</span>
                  <span className="hrs">{hoursFmt(f.hours * 60)}</span>
                </div>
              ))}
              {s.friend_count > shown.length && (
                <div className="wire-row"><span className="gm">其余 {s.friend_count - shown.length} 人未列出 · 名单以采集到的 {shown.length} 人为限</span></div>
              )}
            </details>
          )}
        </div>
      </div>
    );
  };
  /* 相同 night_hours 合并为一组「N 人同为 X h」，展开才见姓名 */
  const owlGroups = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const o of nowl.data?.night_owls ?? []) {
      m.set(o.night_hours, [...(m.get(o.night_hours) ?? []), o.name]);
    }
    return [...m.entries()].sort((a, b) => b[0] - a[0]);
  }, [nowl.data]);
  return (
    <Section no="09" title="共同游戏" hint="共同拥有 · 我与好友两轨">
      <div className="band-row" data-cols="g">
        <Note seed={15} title="共同拥有" hint="我 · 好友合计 · 同一上界" count={sh.data ? `${sh.data.count} 款` : undefined}>
          <div aria-busy={sh.data == null && sh.error == null || undefined}>
            {visible.map((s, i) => duoRow(s, `${s.appid}-${i}`))}
            {rest.length > 0 && (
              <details className="sec-details" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
                <summary>{open ? "收起其余游戏" : `展开其余 ${rest.length} 款`}</summary>
                {rest.map((s, i) => duoRow(s, `${s.appid}-m${i}`))}
              </details>
            )}
            {shared.length === 0 && (
              <div className="wire-row"><span className="gm">
                {sh.error && !sh.data ? "共同拥有未能载入 · 将自动重试" : sh.data ? "暂无共同拥有的游戏" : "正在同步共同拥有…"}
              </span></div>
            )}
          </div>
        </Note>
        <Note seed={16} title="深夜采样 · 00–06" hint="次要数据 · 只陈述采样事实">
          {owlGroups.map(([h, names]) => (
            <div key={h} className="owl-row">
              {names.length === 1 ? (
                <span className="owl-single">
                  <span className="nm">{safeName(names[0])}</span>
                  <span className="hrs">{hoursFmt(h * 60)}</span>
                </span>
              ) : (
                <details className="owl-group">
                  <summary>{names.length} 人同为 {hoursFmt(h * 60)}</summary>
                  <div className="owl-names">
                    {names.map((n) => <span key={n} className="owl-name">{safeName(n)}</span>)}
                  </div>
                </details>
              )}
            </div>
          ))}
          {owlGroups.length === 0 && <div className="wire-row"><span className="gm">
            {nowl.error && !nowl.data ? "深夜采样未能载入 · 将自动重试" : nowl.data ? "暂无深夜采样记录" : "正在同步深夜采样…"}
          </span></div>}
          {nowl.data && owlGroups.length > 0 && (
            <div className="owl-cap">每 60 次状态采样折算 1 小时 · 含离线</div>
          )}
        </Note>
      </div>
    </Section>
  );
}

/* ── /api/friends shape gate ──
   One read-only validation feeds both Hero and the shelf's LIVE map, so a
   malformed payload (non-array, null/bad row, non-integer state outside
   0..6, non-string/non-null game) can neither blank the page nor be
   silently filtered into a fake low/zero/idle reading. The raw poll state
   (45 s timer, priority 8, cache, retry) stays untouched; a bad list is
   rejected as a whole and shown as unavailable ("—" counts). */
type FriendsPayload = { friends: FriendRow[] };
function isFriendRow(row: unknown): row is FriendRow {
  if (typeof row !== "object" || row === null || Array.isArray(row)) return false;
  const r = row as Record<string, unknown>;
  const state = r.personastate;
  if (typeof state !== "number" || !Number.isInteger(state) || state < 0 || state > 6) return false;
  // no game may be "" or null; any other non-string is malformed
  return r.gameextrainfo === null || typeof r.gameextrainfo === "string";
}
function gateFriends(poll: PollState<FriendsPayload>): { view: PollState<FriendsPayload>; rows: FriendRow[] | null } {
  const raw: unknown = poll.data;
  if (raw === null || raw === undefined) {
    // HTTP 200 with a null body is a malformed payload, not "still waiting"
    if (!poll.error && poll.updatedAt > 0) {
      return { view: { ...poll, data: null, error: "好友列表格式异常" }, rows: null };
    }
    return { view: poll, rows: null };
  }
  const rows = typeof raw === "object" && !Array.isArray(raw) ? (raw as { friends?: unknown }).friends : undefined;
  if (Array.isArray(rows) && rows.every(isFriendRow)) {
    return { view: poll, rows: rows as FriendRow[] };
  }
  return { view: { ...poll, data: null, error: poll.error ?? "好友列表格式异常" }, rows: null };
}

// UTC+8 day boundary. A request timestamp alone never proves a collected presence.
function currentFriendSample(at: number | null, now: number): boolean {
  return at !== null && at > 0 && at - now <= ME_FUTURE_SKEW_MS && now - at < 120000
    && Math.floor((at + 28800000) / 86400000) === Math.floor((now + 28800000) / 86400000);
}

export function SketchApp() {
  const [pick, setPick] = useState<PickedFriend | null>(null);
  // stable close identity: the dossier's focus-trap effect must not
  // re-run (and re-grab focus) on every parent re-render
  const closeDossier = useCallback(() => setPick(null), []);
  /* B2 选时: one hour for the hero dial AND the s01 matrix — the hero CTA
     keeps its plain #s01 anchor behaviour, the carried selection is already
     shared, and a historical day never leaks back into the hero. */
  const [selHour, setSelHour] = useState<number | null>(null);
  const [liveSec, setLiveSec] = useState<string | null>(null);
  // Deep links into the nine sections. On a cold open the browser's own
  // fragment scroll runs against an empty #root, so read the hash once the
  // bands are mounted and land: the section's top at the viewport top, its
  // h2 focused without scrolling (tabIndex -1 — a destination, never a Tab
  // stop). hashchange (native back / forward, a typed hash, any in-page
  // link) lands the same way; a click on a section link whose hash is
  // already current fires no hashchange, so that reselect is landed here.
  // First load only: earlier sections, webfonts and the
  // first poll results push the target down, so a short follow-up re-aligns
  // on layout size changes only — never on a timer, never touching focus —
  // and ends at the first user scroll / key / pointer, at a hash change or
  // after four seconds.
  useEffect(() => {
    const onHash = () => { landOnSection(window.location.hash); };
    window.addEventListener("hashchange", onHash);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (sectionIdFor(href) && href === window.location.hash) requestAnimationFrame(() => landOnSection(href));
    };
    window.addEventListener("click", onClick);
    const id = sectionIdFor(window.location.hash);
    let finish: (() => void) | null = null;
    if (id) {
      landOnSection(`#${id}`);
      let done = false;
      let cap = 0;
      const align = () => {
        const sec = document.getElementById(id);
        const top = sec ? sec.getBoundingClientRect().top + window.scrollY : window.scrollY;
        if (Math.abs(window.scrollY - top) >= 1) window.scrollTo(0, Math.round(top));
      };
      const ro = new ResizeObserver(() => { if (!done) align(); });
      ro.observe(document.getElementById("main") ?? document.body);
      /* 冷启焦点补稳 (review-1824 §3): the title is focused in this same
         effect, but on a fast first paint the focus can drop to BODY again
         before DOMContentLoaded — measured on the live site as focusin
         sec-h-08 → focusout with the node still connected, relatedTarget
         null and no other element holding focus. While this landing window
         is open, give the focus back to the section title — only when focus
         actually dropped to BODY: every user input (wheel / touch / pointer
         / key) ends this window first, so a focus the user moved themselves
         is never taken back, and a focusout with a relatedTarget is a
         hand-off we stay out of. */
      const refocus = () => {
        if (done) return;
        if (sectionIdFor(window.location.hash) !== id) return;
        const a = document.activeElement;
        if (a && a !== document.body) return;
        focusSectionTitle(id);
      };
      const onOut = (evt: Event) => {
        if (done) return;
        const e = evt as FocusEvent;
        const t = e.target as Element | null;
        if (!t || t.id !== `sec-h-${id.slice(1)}`) return;
        if (e.relatedTarget) return;
        /* two frames: a transient hidden/relayout ancestor must be gone
           before focus() can stick again */
        requestAnimationFrame(() => { refocus(); requestAnimationFrame(refocus); });
      };
      const end = () => {
        if (done) return;
        done = true;
        ro.disconnect();
        window.clearTimeout(cap);
        for (const [type, fn, opts] of offs) window.removeEventListener(type, fn, opts);
      };
      const offs: [string, (e: Event) => void, AddEventListenerOptions | undefined][] = [
        ["wheel", end, { passive: true }],
        ["touchstart", end, { passive: true }],
        ["pointerdown", end, { passive: true }],
        ["keydown", end, undefined],
        ["hashchange", end, undefined],
        ["focusout", onOut, { capture: true }],
      ];
      for (const [type, fn, opts] of offs) window.addEventListener(type, fn, opts);
      cap = window.setTimeout(end, 4000);
      if ("fonts" in document) void document.fonts.ready.then(() => { if (!done) { align(); refocus(); } }).catch(() => {});
      finish = end;
    }
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("click", onClick);
      finish?.();
    };
  }, []);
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
  const friendsRaw = usePoll<FriendsPayload>("/api/friends", 45000, 8);
  // single validation pass: Hero and the shelf LIVE map consume the SAME
  // valid list; a bad payload yields no rows (no LIVE marks) and an error
  // view (unavailable + "—"), never a partial/filtered count
  const { view: friends, rows: friendRows } = useMemo(() => gateFriends(friendsRaw), [friendsRaw]);
  // Reuse Hero's 30 s tick for the shelf. The API envelope is generated on
  // demand, while each friends_current row has its own collection timestamp.
  const age = useAge(friends.updatedAt);
  const nowMs = meNowMs();
  const { playingCounts, sampleAt } = useMemo(() => {
    const counts = new Map<string, number>();
    let oldest = Infinity;
    const synced = !friends.error && currentFriendSample(friends.updatedAt, nowMs);
    for (const f of friendRows ?? []) {
      const at = parseMeSampleTime(f.updated_at).at;
      // A mixed list must never be newer than its oldest constituent.
      oldest = Math.min(oldest, at !== null && at - nowMs <= ME_FUTURE_SKEW_MS ? at : 0);
      const g = f.gameextrainfo?.trim();
      if (!synced || !g || !currentFriendSample(at, nowMs)) continue;
      const k = normGame(g);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return { playingCounts: counts, sampleAt: Number.isFinite(oldest) && oldest > 0 ? oldest : null };
  }, [friendRows, friends.updatedAt, friends.error, nowMs]);
  return (
    <>
      <a className="skip-link" href="#main">跳至正文</a>
      <TopBar live={liveSec} />
      <main id="main">
        <Hero friends={friends} sampleAt={sampleAt} localMins={age.mins} pickedHour={selHour} onPickHour={setSelHour} />
        {/* one boundary per band; a failed band falls back to the same
            Section shell (id / data-band / h2), so the nine anchors exist
            exactly once before AND after a retry, and deep links land */}
        <BandErrorBoundary no="01" label="好友时段"><TodayBand dash={dash} onPick={setPick} selHour={selHour} onHour={setSelHour} /></BandErrorBoundary>
        <BandErrorBoundary no="02" label="动态与在线"><WireBand /></BandErrorBoundary>
        <BandErrorBoundary no="03" label="双周排行"><LadderBand /></BandErrorBoundary>
        <BandErrorBoundary no="04" label="我的时间"><MyTimeBand /></BandErrorBoundary>
        <BandErrorBoundary no="05" label="游戏库"><VaultBand /></BandErrorBoundary>
        <BandErrorBoundary no="06" label="更新与成就"><WorldBand /></BandErrorBoundary>
        <BandErrorBoundary no="07" label="共玩趋势"><RhythmBand /></BandErrorBoundary>
        <BandErrorBoundary no="08" label="游戏架"><ShelfBand live={playingCounts} /></BandErrorBoundary>
        <BandErrorBoundary no="09" label="共同游戏"><CommonBand /></BandErrorBoundary>
      </main>
      <SiteFooter />
      <TipLayer />
      {pick && <FriendDossier pick={pick} onClose={closeDossier} />}
    </>
  );
}
