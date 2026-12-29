import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import type { FriendHourlyMatrixResp, FriendRow, PollState } from "./api";
import { usePoll } from "./api";
import { hoursFmt } from "./sketchy";
import { COMMON, SECTIONS, summarizePlaying, type SectionDef } from "./sections";
import { THEMES, THEME_LABEL, cycleTheme, getTheme, subscribeTheme, type ThemeName } from "./theme";
import henryArt from "./chars/henry.jpg";

/* ── T shortcut preference — the catalog's 「T 键切换主题」 switch. "0" turns the
   key off; the chip keeps cycling either way. Own storage key, so the theme
   keys and their contract stay untouched. ── */
const HOTKEY_KEY = "sketch.hotkey";
function readHotkey(): boolean {
  try {
    return localStorage.getItem(HOTKEY_KEY) !== "0";
  } catch {
    return true;
  }
}
let hotkeyOn = readHotkey();
const hotkeySubs = new Set<() => void>();
function getHotkey(): boolean {
  return hotkeyOn;
}
function subscribeHotkey(cb: () => void): () => void {
  hotkeySubs.add(cb);
  return () => {
    hotkeySubs.delete(cb);
  };
}
function setHotkey(on: boolean): void {
  hotkeyOn = on;
  try {
    localStorage.setItem(HOTKEY_KEY, on ? "1" : "0");
  } catch {
    // no storage: the choice lasts this session
  }
  hotkeySubs.forEach((cb) => cb());
}

/* ── theme toggle chip (the T key cycles too while the switch is on; the
   name states the current and the next theme) ── */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "paper" as ThemeName);
  const hotkey = useSyncExternalStore(subscribeHotkey, getHotkey, () => true);
  const next = THEME_LABEL[THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length] ?? "paper"];
  return (
    <button
      type="button"
      className="theme-chip"
      onClick={cycleTheme}
      title={hotkey ? "主题（T）" : "主题（T 键已在目录中关闭）"}
      aria-label={`主题：${THEME_LABEL[theme]}，下一主题 ${next}。点击切换${hotkey ? "，或按 T 键" : "（T 键已关闭）"}`}
    >
      {THEME_LABEL[theme]}
    </button>
  );
}

/* ── the catalog's own switch for the T shortcut: the nine links stay a nav,
   this sits after them as a plain switch (role + aria-checked). The chip
   keeps cycling while it is off. ── */
function HotkeySwitch() {
  const on = useSyncExternalStore(subscribeHotkey, getHotkey, () => true);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="theme-chip"
      onClick={() => setHotkey(!on)}
    >
      T 键切换主题<span aria-hidden="true"> · {on ? "开" : "关"}</span>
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
  // T cycles the theme — only as a plain press: no modifier, no auto-repeat,
  // not inside an IME composition, not after an upstream handler took the
  // key, never inside a field or an editable region, and only while the
  // catalog's switch is on (the chip cycles regardless). theme.ts owns the
  // <html data-theme> mirror and the sketch-theme broadcast; this owns the
  // key and registers it once.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.isComposing) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (e.key !== "t" && e.key !== "T") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (!getHotkey()) return;
      cycleTheme();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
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
        {/* the T shortcut's switch: after the nine links, outside the nav */}
        <div style={{ marginTop: 8 }}>
          <HotkeySwitch />
        </div>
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
          {/* tabIndex -1: a destination for deep links and in-page arrival
              (scroll-free focus), never a sequential Tab stop */}
          <h2 className="sec-title" id={`sec-h-${no}`} tabIndex={-1}>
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
/* today-matrix contract: only a same-day (UTC+8) single-day response with a
   complete friends array, 24 finite non-negative minutes per row and a
   matching row total is usable. Anything else stays "待同步": never a fake
   zero, never a filtered/padded/truncated row or another day's data. */
type TodayMatrix =
  | { ok: true; hours: number[]; total: number }
  | { ok: false; reason: string };

function validateTodayMatrix(raw: unknown, today: string): TodayMatrix {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "无效响应" };
  const r = raw as Record<string, unknown>;
  if (r.mode !== "day") return { ok: false, reason: "非单日数据" };
  if (typeof r.date !== "string" || !r.date) return { ok: false, reason: "缺少日期" };
  if (r.date !== today) return { ok: false, reason: "日期未命中今日" };
  if (!Array.isArray(r.friends)) return { ok: false, reason: "好友数组异常" };
  const hours = Array.from({ length: 24 }, () => 0);
  for (const row of r.friends) {
    if (row === null || typeof row !== "object" || Array.isArray(row)) return { ok: false, reason: "小时数据异常" };
    const rr = row as Record<string, unknown>;
    const hs = rr.hours;
    if (!Array.isArray(hs) || hs.length !== 24) return { ok: false, reason: "小时数据异常" };
    let rowSum = 0;
    for (let h = 0; h < 24; h++) {
      const v = hs[h];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return { ok: false, reason: "小时数据异常" };
      rowSum += v;
      hours[h] += v;
    }
    const t = rr.total;
    if (typeof t !== "number" || !Number.isFinite(t) || t < 0 || t !== rowSum) return { ok: false, reason: "小时数据异常" };
  }
  return { ok: true, hours, total: hours.reduce((a, v) => a + v, 0) };
}

/* ── Hero local display helpers (read-only clocks and wording; the old
   four-stat sync cell moves to the playing-list heading, and the local
   PollState.updatedAt is kept distinct from the payload sampling stamp) ── */
const HERO_TZ = "Asia/Shanghai";
const HERO_TTL_MIN = 24 * 60;
const HERO_FUTURE_SKEW_MS = 2 * 60 * 1000;
const HERO_AXIS = [0, 6, 12, 18, 23] as const;

type HeroStamp = {
  known: boolean;
  at: number;
  clock: string;
  day: string;
  dateTime: string;
  short: string;
  mins: number | null;
  sameDay: boolean;
  expired: boolean;
  future: boolean;
};
const EMPTY_HERO_STAMP: HeroStamp = {
  known: false, at: 0, clock: "", day: "", dateTime: "", short: "",
  mins: null, sameDay: false, expired: false, future: false,
};

/* Server stamps are ISO-8601 with an explicit offset (fixtures may use Z);
   a missing offset is unknown, never browser-local time. */
function parseHeroStamp(raw: unknown): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(raw.trim());
  if (!m) return null;
  const Y = Number(m[1]), M = Number(m[2]), D = Number(m[3]);
  const H = Number(m[4]), Mi = Number(m[5]), S = Number(m[6]);
  if (M < 1 || M > 12 || D < 1 || D > 31 || H > 23 || Mi > 59 || S > 59) return null;
  const base = Date.UTC(Y, M - 1, D, H, Mi, S, 0);
  const chk = new Date(base);
  if (chk.getUTCFullYear() !== Y || chk.getUTCMonth() !== M - 1 || chk.getUTCDate() !== D) return null;
  let offMin = 0;
  if (m[8] !== "Z") {
    const oh = Number(m[8].slice(1, 3)), om = Number(m[8].slice(4, 6));
    if (oh > 23 || om > 59) return null;
    offMin = (m[8][0] === "-" ? -1 : 1) * (oh * 60 + om);
  }
  const frac = m[7] ? Number((m[7] + "000").slice(0, 3)) : 0;
  return base + frac - offMin * 60000;
}

function readHeroStamp(at: number | null, nowMs: number, todayIso: string, ageMins?: number | null): HeroStamp {
  if (at == null || !Number.isFinite(at) || at <= 0) return EMPTY_HERO_STAMP;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return EMPTY_HERO_STAMP;
  const day = d.toLocaleDateString("en-CA", { timeZone: HERO_TZ });
  const clock = d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: HERO_TZ });
  const p = day.split("-");
  const short = `${Number(p[1])} 月 ${Number(p[2])} 日 ${clock}`;
  const mins = ageMins != null && Number.isFinite(ageMins)
    ? ageMins
    : Math.max(0, Math.floor((nowMs - at) / 60000));
  return {
    known: true,
    at,
    clock,
    day,
    dateTime: `${day} ${clock} UTC+8`,
    short,
    mins,
    sameDay: day === todayIso,
    expired: mins >= HERO_TTL_MIN,
    future: at - nowMs > HERO_FUTURE_SKEW_MS,
  };
}

function heroAgo(mins: number): string {
  return mins >= 60 ? `${Math.floor(mins / 60)} 小时前` : `${mins} 分钟前`;
}

type HeroTone = "ok" | "warn" | "bad" | "";
type HeroFriendsView = {
  current: boolean;
  label: string;
  syncText: string;
  syncTitle: string;
  tone: HeroTone;
  note: string | null;
  noteTone: HeroTone;
};

function readHeroFriends(
  poll: PollState<{ friends: FriendRow[] }>,
  list: FriendRow[] | null,
  ageMins: number | null,
  sampleAt: number | null,
  nowMs: number,
  todayIso: string,
): HeroFriendsView {
  const error = poll.error;
  const failed = error !== null && error !== undefined && error !== "";
  const formatIssue = list === null && failed && /格式异常/.test(error ?? "");
  const localAt = Number.isFinite(poll.updatedAt) && poll.updatedAt > 0 ? poll.updatedAt : null;
  const sample = readHeroStamp(sampleAt, nowMs, todayIso);
  const local = readHeroStamp(localAt, nowMs, todayIso, ageMins);
  const localAgo = local.mins != null && local.mins >= 2 ? `（${heroAgo(local.mins)}）` : "";
  const utc = sample.known || local.known ? " UTC+8" : "";
  const sampleShortTxt = !sample.known ? "采样时间未知"
    : (sample.expired || !sample.sameDay) ? `采样 ${sample.dateTime}`
    : `采样 ${sample.clock}`;
  const localShortTxt = !local.known ? "本地同步未知"
    : (local.expired || !local.sameDay) ? `本地同步 ${local.dateTime}`
    : `本地同步 ${local.clock}${localAgo}`;
  const syncTitle = `采样时间 ${sample.known ? sample.dateTime : "未知"} · 本地同步时间 ${local.known ? local.dateTime : "未知"}${failed ? ` · 最近一次同步失败（${error}），自动重试中` : ""}`;
  const current = list !== null && !failed && local.known && !local.future && local.sameDay
    && nowMs - local.at < 120000 && sample.known && !sample.future && sample.sameDay
    && !sample.expired && (sample.mins ?? 99) < 2;
  let syncText: string;
  let tone: HeroTone;
  if (list === null) {
    if (failed) {
      syncText = formatIssue ? "格式异常 · 无可用记录" : "同步失败 · 无可用记录";
      tone = "bad";
    } else if (poll.fetching) {
      syncText = "正在同步…";
      tone = "";
    } else {
      syncText = "等待同步…";
      tone = "";
    }
  } else if (failed) {
    const lastTxt = sample.known
      ? `上次记录 ${sampleShortTxt}${sample.expired ? " · 已过期" : ""} · ${localShortTxt}${utc}`
      : local.known
        ? `上次记录 采样时间未知 · ${localShortTxt}${utc}`
        : "上次记录 时间未知";
    syncText = `更新失败 · ${lastTxt}`;
    tone = "bad";
  } else if (!sample.known) {
    syncText = local.known
      ? `上次记录 · 采样时间未知 · ${localShortTxt}${utc}`
      : "上次记录 · 时间未知";
    tone = "warn";
  } else if (current) {
    syncText = `采样 ${sample.clock} · ${local.known ? `本地同步 ${local.clock}` : "本地同步未知"}${utc}`;
    tone = "ok";
  } else if (sample.expired) {
    syncText = `上次记录 · 采样 ${sample.dateTime} · 已过期${local.known ? ` · 本地同步 ${local.clock}` : " · 本地同步未知"}`;
    tone = "bad";
  } else if (!sample.sameDay) {
    syncText = `上次记录 · 采样 ${sample.short} UTC+8${local.known ? ` · 本地同步 ${local.clock}` : " · 本地同步未知"}`;
    tone = "bad";
  } else if (sample.future) {
    syncText = `上次记录 · 采样时间异常（${sample.dateTime}）${local.known ? ` · 本地同步 ${local.clock}` : " · 本地同步未知"}`;
    tone = "bad";
  } else {
    syncText = `上次记录 · 采样 ${sample.clock} · ${heroAgo(sample.mins ?? 0)}${local.known ? ` · 本地同步 ${local.clock}` : " · 本地同步未知"}`;
    tone = "warn";
  }
  const label = current ? "正在玩的游戏" : list === null ? "正在玩的游戏" : "上次在玩";
  let note: string | null = null;
  let noteTone: HeroTone = "";
  if (list === null) {
    note = failed
      ? (formatIssue ? "好友列表格式异常 · 自动重试中" : "好友列表暂不可用 · 自动重试中")
      : poll.fetching ? "正在同步好友状态…" : "等待同步好友状态…";
    noteTone = failed ? "bad" : "";
  }
  return { current, label, syncText, syncTitle, tone, note, noteTone };
}

/* B2 time-selection interface: Hero exposes the UTC+8 hour on .hero-graph
   and accepts an optional picker callback; pointer / readout linkage is B2. */
export type HeroHourPick = (hour: number) => void;

export function Hero({ friends, sampleAt, localMins, onPickHour, pickedHour }: {
  friends: PollState<{ friends: FriendRow[] }>;
  sampleAt: number | null;
  localMins: number | null;
  onPickHour?: HeroHourPick;
  /** the ONE selected hour (shared with band 01); null = no manual pick */
  pickedHour?: number | null;
}) {
  const list = friends.data?.friends ?? null;
  const groups = useMemo(() => summarizePlaying(list), [list]);
  const playing = groups ? groups.reduce((a, g) => a + g.count, 0) : null;
  const onlineIdle = list ? list.filter((f) => !(f.gameextrainfo ?? "").trim() && f.personastate > 0).length : null;
  const total = list ? list.length : null;
  const nowMs = new Date().getTime();
  /* today's play across EVERYONE, shared entry with band 01's "today"
     poll — the bars are the hour scale of the print, labelled 今日合计 */
  const m = usePoll<FriendHourlyMatrixResp>("/api/friend-hourly-matrix?date=today", 60000, 8);
  /* the current UTC+8 date is re-read every render (useAge already ticks
     every 30s) so a stale response stops counting as today after midnight
     even when m.data keeps the same reference */
  const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: HERO_TZ });
  const fv = readHeroFriends(friends, list, localMins, sampleAt, nowMs, todayIso);
  const historical = list !== null && !fv.current;
  const fvTone = fv.tone === "ok" ? "fresh-ok" : fv.tone === "warn" ? "fresh-warm" : fv.tone === "bad" ? "fresh-stale" : "";
  // Only last_poll is a collection time. The server generates updated_at on each response.
  const matrixSampleAt = parseHeroStamp(m.data?.last_poll);
  const matrixLocalAt = Number.isFinite(m.updatedAt) && m.updatedAt > 0 ? m.updatedAt : null;
  const matrixSample = readHeroStamp(matrixSampleAt, nowMs, todayIso);
  const matrixLocal = readHeroStamp(matrixLocalAt, nowMs, todayIso);
  const day = useMemo(
    () => (m.data === null ? null : validateTodayMatrix(m.data, todayIso)),
    [m.data, todayIso],
  );
  const dayHours = day && day.ok ? day.hours : null;
  const dayTotal = day && day.ok ? day.total : null;
  const rawHour = Number(new Date().toLocaleTimeString("en-GB", { timeZone: HERO_TZ, hour: "2-digit", hour12: false }));
  const nowHour = ((Number.isFinite(rawHour) ? rawHour : 0) % 24 + 24) % 24;
  const maxMin = Math.max(...(dayHours ?? [0]), 1);
  const matrixSyncNote = matrixSample.known && !matrixSample.future && matrixSample.sameDay
    ? `上次记录 采样 ${matrixSample.clock}`
    : matrixLocal.known
      ? `上次记录 本地同步 ${matrixLocal.clock}`
      : "上次记录时间未知";
  const matrixReason = day && !day.ok
    ? `${day.reason}${m.error ? " · 更新失败" : ""}`
    : m.error
      ? "同步失败，自动重试"
      : m.fetching
        ? "正在同步…"
        : "等待同步";
  const totalFmt = dayTotal !== null ? hoursFmt(dayTotal) : "—";
  const matrixCap = dayHours
    ? `今日合计（含本人）${m.error ? ` · 更新失败 · ${matrixSyncNote}` : ""}`
    : `今日时长待同步 · ${matrixReason}`;
  const matrixAria = dayHours
    ? `今日我和好友的游玩小时分布（含本人），合计 ${totalFmt}${m.error ? `；更新失败，${matrixSyncNote}` : ""}`
    : `今日我和好友的游玩小时分布（含本人）· 今日时长待同步，${matrixReason}`;
  /* B2 dial picking: pointer previews (the hand follows the mouse over the
     disc), pointerdown / arrow keys LOCK the hour into the shared state.
     The dial stays decorative unless a picker is wired in. Hover preview
     never commits; touch taps commit directly on pointerdown. */
  const dialRef = useRef<SVGSVGElement>(null);
  const [hoverHour, setHoverHour] = useState<number | null>(null);
  const handHour = hoverHour ?? pickedHour ?? nowHour;
  const hourFromEvent = (e: { clientX: number; clientY: number }): number | null => {
    const svg = dialRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    // viewBox 0 0 628 560 · preserveAspectRatio xMidYMid meet
    const scale = Math.min(r.width / 628, r.height / 560);
    const ox = r.left + (r.width - 628 * scale) / 2;
    const oy = r.top + (r.height - 560 * scale) / 2;
    const dx = e.clientX - (ox + 385 * scale);
    const dy = e.clientY - (oy + 235 * scale);
    const dist = Math.hypot(dx, dy) / scale;
    if (dist > 215 || dist < 60) return null; // inside the dial band only
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90; // 00 at top, clockwise
    if (deg < 0) deg += 360;
    return Math.round(deg / 15) % 24;
  };
  const onDialMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType !== "mouse") return;
    setHoverHour(hourFromEvent(e));
  };
  const onDialLeave = () => setHoverHour(null);
  const onDialDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const h = hourFromEvent(e);
    if (h != null && onPickHour) {
      setHoverHour(null);
      onPickHour(h);
    }
  };
  const onDialKey = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    if (!onPickHour) return;
    const cur = pickedHour ?? nowHour;
    let next: number | null = null;
    if (e.key === "ArrowLeft") next = Math.max(cur - 1, 0);
    else if (e.key === "ArrowRight") next = Math.min(cur + 1, 23);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 23;
    if (next == null) return;
    e.preventDefault();
    onPickHour(next);
  };
  const dialInteractive = onPickHour != null;
  const dialProps = dialInteractive
    ? ({
        role: "slider",
        tabIndex: 0,
        "aria-label": "选择小时：左右方向键或点击时盘，选定后用主按钮带选时进入好友时段",
        "aria-valuemin": 0,
        "aria-valuemax": 23,
        "aria-valuenow": pickedHour ?? nowHour,
        "aria-valuetext": pickedHour == null ? "未选时" : `${String(pickedHour).padStart(2, "0")}:00`,
        onPointerDown: onDialDown,
        onPointerMove: onDialMove,
        onPointerLeave: onDialLeave,
        onKeyDown: onDialKey,
      } as const)
    : ({ "aria-hidden": true, focusable: false } as const);

  const groupsShown = groups ? groups.slice(0, 4) : [];
  const moreGroups = groups && groups.length > 4 ? groups.slice(4) : [];
  const mobileSummary = groups && groups.length > 0
    ? groups.length > 1
      ? groups[0].name.length > 16
        ? `共 ${groups.length} 款游戏`
        : `${groups[0].name} 等 ${groups.length} 款`
      : groups[0].name.length > 18
        ? "共 1 款游戏"
        : groups[0].name
    : "";
  const enter = (i: number): CSSProperties => ({ "--ei": i } as CSSProperties);
  return (
    <section className="hero hero--split" id="top" data-enter aria-labelledby="hero-h">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1 className="hero-h1" id="hero-h" data-e style={enter(0)}>
            <span className="hero-latin">Steam</span>{" "}好友动态
          </h1>
          <dl className="hero-stats" data-e style={enter(1)}>
            <div className="hs hs-playing">
              <dt>{historical ? "上次在玩" : "正在玩"}</dt>
              <dd>{playing ?? "—"}<span className="hs-u"> 人</span></dd>
            </div>
            <div className="hs">
              <dt>{historical ? "上次在线未玩" : "在线未玩"}</dt>
              <dd>{onlineIdle ?? "—"}<span className="hs-u"> 人</span></dd>
            </div>
            <div className="hs">
              <dt>好友总数</dt>
              <dd>{total ?? "—"}<span className="hs-u"> 人</span></dd>
            </div>
          </dl>
          <div className="hero-now" data-e style={enter(2)}>
            <div className="hero-now-head">
              {/* a list label, not a heading — the h1 is the page's only h1
                  and the sections' h2s follow in order */}
              <span className="hero-now-title">{fv.label}</span>
              <span className={`hero-sync ${fvTone}`} title={fv.syncTitle}>{fv.syncText}</span>
            </div>
            {fv.note && (
              <p className={`hero-state ${fv.noteTone === "bad" ? "fresh-stale" : ""}`}>
                {fv.note}
              </p>
            )}
            {list !== null && groups !== null && groups.length > 0 && (
              <>
                <ul className="playing-list playing-list--desk">
                  {groupsShown.map((g) => (
                    <li key={g.name}>
                      <span className="pl-name">{g.name}</span>
                      <span className="pl-n">× {g.count}</span>
                    </li>
                  ))}
                </ul>
                {moreGroups.length > 0 && (
                  <details className="hero-games hero-games--more">
                    <summary>
                      <span>另有 {moreGroups.length} 款</span>
                      <b>查看全部</b>
                    </summary>
                    <ul className="playing-list playing-list--more">
                      {moreGroups.map((g) => (
                        <li key={g.name}>
                          <span className="pl-name">{g.name}</span>
                          <span className="pl-n">× {g.count}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <details className="hero-games hero-games--m">
                  <summary>
                    <span className="hg-sum">{mobileSummary}</span>
                    <b>查看游戏</b>
                  </summary>
                  <ul className="playing-list playing-list--m">
                    {groups.map((g) => (
                      <li key={g.name}>
                        <span className="pl-name">{g.name}</span>
                        <span className="pl-n">× {g.count}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </>
            )}
            {list !== null && groups !== null && groups.length === 0 && (
              <p className={`hero-state ${fv.current ? "" : "fresh-warm"}`}>
                {list.length === 0 ? "好友列表为空" : fv.current ? "当前没有好友在玩" : "上次记录中没有好友在玩"}
              </p>
            )}
          </div>
          <a className="btn btn-primary hero-cta" href="#s01" data-e style={enter(3)}>
            查看好友时段
            <svg className="hero-cta-arrow" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" focusable="false">
              <path d="M10 2v15m-6-6 6 6 6-6" />
            </svg>
          </a>
        </div>
          <div className="hero-visual" data-e style={enter(2)}>
          <div className="hero-art">
            <svg className="art-lines hero-art-svg" viewBox="0 0 628 560" preserveAspectRatio="xMidYMid meet" ref={dialRef} {...dialProps}>
              <g transform="translate(385 235)">
                <circle className="hero-disc" r="186" />
                <circle className="hero-ring" r="197" />
                {Array.from({ length: 96 }, (_, i) => {
                  const major = i % 4 === 0;
                  const hour = i / 4;
                  const long = major && hour % 6 === 0;
                  const len = major ? (long ? 21 : 12) : 4;
                  return (
                    <line
                      key={i}
                      className={major ? (long ? "hero-tick hero-tick--major hero-tick--long" : "hero-tick hero-tick--major") : "hero-tick"}
                      transform={`rotate(${i * 3.75})`}
                      y1={-198}
                      y2={-198 - len}
                    />
                  );
                })}
                <g className="hero-hand" transform={`rotate(${handHour * 15})`}>
                  <line y1={-198} y2={-223} />
                  <circle cy={-227} r={4} />
                </g>
              </g>
              <path className="hero-cross" d="M8 18h18m-9-9v18M602 18h18m-9-9v18M8 540h18m-9-9v18M602 540h18m-9-9v18" />
            </svg>
            {/* intrinsic 525×700 keeps the hero free of layout shift */}
            <img className="art-print" src={henryArt} width={525} height={700} alt="铅笔画：Henry 骑在马上，肩扛旗帜（天国拯救）" fetchPriority="high" />
          </div>
          <div
            className="art-scale hero-graph"
            role="img"
            aria-label={matrixAria}
            aria-busy={!dayHours && m.fetching ? true : undefined}
            data-hour={nowHour}
            data-pick-ready={onPickHour ? "true" : undefined}
          >
            <div className="art-head">
              <span className="art-title">我和好友的游玩时长</span>
              <span className="art-total">{totalFmt}</span>
            </div>
            {pickedHour != null && (
              <p className="hero-pick">
                已选 {String(pickedHour).padStart(2, "0")}:00
                {dayHours ? (dayHours[pickedHour] > 0 ? ` · ${Math.round(dayHours[pickedHour])} 分` : " · 本小时没有游玩记录") : ""}
              </p>
            )}
            <span className="art-cap">{matrixCap}</span>
            <div className="art-bars" aria-hidden="true">
              {dayHours && Array.from({ length: 24 }, (_, h) => {
                const v = dayHours[h];
                const pct = Math.round((v / maxMin) * 100);
                const cls = [v <= 0 ? "zero" : "", h === nowHour ? "now" : "", h === pickedHour ? "sel" : ""].filter(Boolean).join(" ");
                return <i key={h} className={cls} style={{ "--v": `${pct}%` } as CSSProperties} />;
              })}
            </div>
            <div className="art-ticks" aria-hidden="true">
              {HERO_AXIS.map((h) => (
                <span key={h} className={h === nowHour ? "now" : h === pickedHour ? "sel" : undefined}>{String(h).padStart(2, "0")}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
