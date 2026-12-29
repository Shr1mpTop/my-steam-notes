import { useCallback, useSyncExternalStore } from "react";

/* ------------------------------------------------------------------ *
 * Phone data API (api_server.py :8083 behind nginx :8082 /api/) —
 * the same steam.db the matrix terminal at steam.zhili-he.top reads.
 * Poll engine: one shared timer + cache per endpoint, scoped to the
 * mounted subscribers so background tabs cost nothing.
 * ------------------------------------------------------------------ */

export interface MeResp {
  updated_at: string;
  latest_presence: { timestamp: string; personastate: number; gameextrainfo: string; gameid: string };
  library_games: number;
  total_hours: number;
  two_week_hours: number;
}

interface SelfPoll {
  timestamp: string;
  personastate: number;
  gameextrainfo: string;
  gameid: string;
}

export interface PollsResp {
  updated_at: string;
  polls: SelfPoll[];
}

interface FriendPoll {
  steamid: string;
  personaname: string;
  personastate: number;
  gameextrainfo: string;
  gameid: string;
  timestamp: string;
}

export interface FriendPollsResp {
  updated_at: string;
  friend_polls: FriendPoll[];
}

export interface FriendRow {
  steamid: string;
  personaname: string;
  personastate: number;
  gameextrainfo: string;
  gameid: string;
  lastlogoff: number;
  avatarfull: string;
  updated_at: string;
  sweep_status?: string | null;
  game_count?: number | null;
  total_minutes?: number | null;
}

export interface FriendDetailResp {
  updated_at: string;
  steamid: string;
  live: {
    personaname: string;
    personastate: number;
    gameextrainfo: string;
    gameid: string;
    avatarfull: string;
    profileurl: string;
    lastlogoff: number;
  };
  sweep?: { status?: string; game_count?: number; total_minutes?: number } | null;
  level?: { player_level?: number; badges_count?: number } | null;
  shared_count?: number;
  games?: { appid: number; name: string; hours: number; my_hours?: number; shared?: boolean }[];
}

interface LeaderRow {
  name: string;
  avatar: string;
  hours: number;
  two_week_hours: number;
  is_self: boolean;
  rank: number;
}

export interface LeaderboardsResp {
  updated_at: string;
  count: number;
  leaderboard_total: LeaderRow[];
  leaderboard_2weeks?: LeaderRow[];
}

interface MoverRow {
  appid: number;
  name: string;
  now_2w: number;
  prev_2w: number;
  now_total: number;
  prev_total: number;
  d_total: number;
}

export interface MoversResp {
  updated_at: string;
  as_of: string | null;
  prev: string | null;
  gap_days: number | null;
  gainers: MoverRow[];
  losers: MoverRow[];
}

interface SharedGame {
  appid: number;
  name: string;
  my_hours: number;
  friend_count: number;
  friend_hours_total: number;
  friends: { name: string; hours: number }[];
}

export interface SharedResp {
  updated_at: string;
  count: number;
  shared_games: SharedGame[];
}

export interface GenreRow {
  genre: string;
  games: number;
  hours: number;
}

export interface GenresResp {
  updated_at: string;
  mix: GenreRow[];
  drift?: { ym: string; top: { genre: string; hours: number }[]; total_hours: number }[];
}

export interface LibraryValueResp {
  updated_at: string;
  summary: {
    owned: number;
    priced: number;
    value_usd: number;
    list_usd: number;
    saved_usd: number;
    hours: number;
    usd_per_hour: number;
    dormant_usd: number;
    dormant_n: number;
    hours_pct: number;
  };
  top_value: { name: string; fmt: string; usd: number; hours: number; usd_per_hour: number }[];
}

export interface RareAchievementsResp {
  updated_at: string;
  rare: { game: string; apiname: string; pct: number; unlocked_on: string; days_ago: number; label: string }[];
}

interface NewsItem {
  appid: number;
  game_name: string;
  title: string;
  url: string;
  date: number;
  update_type: string;
}

export interface NewsResp {
  updated_at: string;
  count: number;
  news: NewsItem[];
}

interface CoplayMoment {
  d: string;
  h: string;
  name: string;
  names: string;
  my_polls: number;
  friends: number;
}

export interface CoplayResp {
  updated_at: string;
  total_30d: number;
  moments: CoplayMoment[];
}

export interface PresenceTodayResp {
  updated_at: string;
  date: string;
  count: number;
  today: { name: string; minutes: number; game: string; avatar: string; hours: number }[];
}

export interface NightOwlsResp {
  updated_at: string;
  count: number;
  night_owls: { name: string; night_hours: number }[];
}

export interface PlayDailyResp {
  updated_at: string;
  end: string;
  days: number;
  daily: { d: string; hours: number; games: number; top_game: string | null }[];
  summary?: {
    avg_7d: number;
    avg_30d: number;
    current_streak: number;
    longest_streak: number;
    best_day: { d: string; hours: number; games: number; top_game: string | null } | null;
  };
}

export interface PlayRhythmResp {
  updated_at: string;
  weekday: { wd: number; days: number; played_days: number; avg_h: number; max_h: number }[];
  weeks?: { wk: string; days: number; hours: number }[];
  me_hourly?: Record<string, number>;
}

export interface HotWeekResp {
  updated_at: string;
  count: number;
  hot_games: { appid: number; name: string; week_minutes: number; players: number; week_hours: number; my_hours: number }[];
}

export interface BansResp {
  updated_at: string;
  checked: number;
  flagged: number;
  flagged_friends: { steamid: string; name: string; avatar: string; community_banned: number; vac_banned: number; num_vac_bans: number; days_since_last_ban: number; num_game_bans: number; economy_ban: string }[];
}

interface HourGame {
  game: string;
  minutes: number;
}

export interface FriendHourlyRow {
  steamid: string;
  name: string;
  avatar: string;
  /** playing minutes per local hour 0..23 (single day, or window for date=all) */
  hours: number[];
  /** most-played game per hour (null when not playing) */
  games: (string | null)[];
  /** top games per hour with minutes (best first) — cell tooltips + expanded rows */
  gsets?: HourGame[][];
  total: number;
}
export interface FriendHourlyMatrixResp {
  updated_at: string;
  count: number;
  from: string;
  to: string;
  /** "day" = single local day (date param) · "all" = whole retained window */
  mode?: "day" | "all";
  /** selected day for mode=day, else null */
  date?: string | null;
  /** distinct dates with poll data (retention window) — day picker */
  days?: string[];
  /** newest poll row overall — data freshness even when viewing past days */
  last_poll?: string;
  /** steamid -> live game from the latest friend poll round */
  now?: Record<string, { game: string; ts: string }>;
  friends: FriendHourlyRow[];
}

/* ------------------------------------------------------------------ *
 * Poll engine
 * ------------------------------------------------------------------ */

export interface PollState<T> {
  data: T | null;
  error: string | null;
  updatedAt: number;
  fetching: boolean;
}

interface Entry {
  state: PollState<unknown>;
  timer: ReturnType<typeof setInterval> | null;
  subs: Set<() => void>;
  inflight: Promise<void> | null;
  /** Date.now() of the moment the last subscriber left (null while mounted) */
  idleSince: number | null;
}

const PHONE_BASE = "https://steam.zhili-he.top";
const entries = new Map<string, Entry>();
// holder object on purpose: the react-hooks purity rules flag plain `let`
// reassignment inside async helpers, while property mutation is fine.
const baseState: { override: string | null; issued: number; decided: number } = {
  override: null, issued: 0, decided: 0,
};

function rememberBase(request: number, base: string | null): void {
  // Count confirmations and clears even if the value did not change.
  // An older request finishing later must not reverse a newer decision.
  if (request < baseState.decided) return;
  baseState.decided = request;
  baseState.override = base;
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as unknown;
}

async function fetchApi(path: string): Promise<unknown> {
  // Static paths (including both dashboard aliases) and absolute URLs
  // never consult or change the API preference. The public host is direct.
  if (!path.startsWith("/api/") || typeof location === "undefined" || location.hostname === "steam.zhili-he.top") {
    return fetchJson(path, 15000);
  }

  const request = ++baseState.issued;
  if (!baseState.override) {
    try {
      return await fetchJson(path, 15000);
    } catch {
      // The public attempt below is also the primary for a confirmed base.
    }
  }

  try {
    const data = await fetchJson(PHONE_BASE + path, 15000);
    rememberBase(request, PHONE_BASE);
    return data;
  } catch (publicError) {
    // Stop using a failed base immediately, even if the last rescue fails.
    rememberBase(request, null);
    try {
      return await fetchJson(path, 15000);
    } catch {
      throw publicError;
    }
  }
}

function getEntry(path: string): Entry {
  let e = entries.get(path);
  if (!e) {
    // hydrate from the offline snapshot: the page opens with the last
    // known good data (its own updatedAt marks it as recent-or-stale)
    const snap = loadSnapshot(path);
    e = {
      state: { data: snap?.data ?? null, error: null, updatedAt: snap?.updatedAt ?? 0, fetching: false },
      timer: null,
      subs: new Set(),
      inflight: null,
      idleSince: null,
    };
    entries.set(path, e);
  }
  return e;
}

function emit(e: Entry) {
  e.subs.forEach((fn) => fn());
}

/* ------------------------------------------------------------------ *
 * Request scheduler: cap concurrent API calls (browser allows ~6 per
 * host anyway, but then queues them blindly). Here the queue is explicit
 * and priority-ordered so above-the-fold panels win ties.
 * ------------------------------------------------------------------ */

const MAX_INFLIGHT = 6;
/* state kept in one object: the hooks lint treats reassigning module-level
 * `let`s called from inside subscribe() as a render side effect */
const sched = { queue: [] as { start: () => void; prio: number; seq: number }[], inflight: 0, seq: 0 };

function schedule(prio: number, start: () => void): void {
  if (sched.inflight < MAX_INFLIGHT) {
    sched.inflight++;
    start();
    return;
  }
  sched.queue.push({ start, prio, seq: sched.seq++ });
  sched.queue.sort((a, b) => b.prio - a.prio || a.seq - b.seq);
}

function done(): void {
  sched.inflight = Math.max(0, sched.inflight - 1);
  const next = sched.queue.shift();
  if (next) {
    sched.inflight++;
    next.start();
  }
}

/* offline snapshots: the last good payload per path persists in
 * localStorage so a fresh load renders real data instantly — even when
 * the phone API is asleep — and stale views keep their own timestamps */
const snapKey = (path: string) => `sketch.data:${path}`;

function loadSnapshot(path: string): { data: unknown; updatedAt: number } | null {
  try {
    const raw = localStorage.getItem(snapKey(path));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; data?: unknown };
    if (!parsed || parsed.data === undefined || parsed.data === null) return null;
    return { data: parsed.data, updatedAt: typeof parsed.ts === "number" ? parsed.ts : 0 };
  } catch {
    return null;
  }
}

function saveSnapshot(path: string, data: unknown): void {
  try {
    localStorage.setItem(snapKey(path), JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* quota / private mode — snapshots are best-effort */
  }
}

function runFetch(e: Entry, path: string, prio = 0): Promise<void> {
  if (e.inflight) return e.inflight;
  e.state = { ...e.state, fetching: true };
  emit(e);
  e.inflight = new Promise<void>((resolve) => {
    schedule(prio, () => {
      fetchApi(path)
        .then((data) => {
          e.state = { data, error: null, updatedAt: Date.now(), fetching: false };
          saveSnapshot(path, data);
        })
        .catch((err) => {
          e.state = { ...e.state, error: err instanceof Error ? err.message : String(err), fetching: false };
        })
        .finally(() => {
          e.inflight = null;
          emit(e);
          done();
          resolve();
        });
    });
  });
  return e.inflight;
}

/* ------------------------------------------------------------------ *
 * Idle sweep: entries are keyed by full path, so date-scoped endpoints
 * (day picker: ?date=YYYY-MM-DD) and per-friend sheets accrue one entry
 * per browsed key. Entries are intentionally never DELETED from the map
 * — a render can already hold the object, and swapping identity under a
 * hook would orphan its subscription. Instead, once an entry has been
 * mount-less for IDLE_TTL_MS the sweeper drops its cached payload, which
 * is where the real memory lives. The timer is armed lazily on the first
 * idle entry and disarms itself when none remain.
 * ------------------------------------------------------------------ */

const IDLE_TTL_MS = 10 * 60 * 1000;
let sweepTimer: ReturnType<typeof setInterval> | null = null;

function sweepTick(): void {
  const now = Date.now();
  let anyIdle = false;
  entries.forEach((e) => {
    if (e.idleSince == null) return;
    if (e.subs.size > 0 || e.inflight) {
      // safety net — unsubscribe only sets idleSince at size 0
      e.idleSince = null;
      return;
    }
    anyIdle = true;
    if (now - e.idleSince >= IDLE_TTL_MS) {
      e.state = { data: null, error: null, updatedAt: 0, fetching: false };
      e.idleSince = null;
    }
  });
  if (!anyIdle && sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
}

function armSweeper(): void {
  if (!sweepTimer) sweepTimer = setInterval(sweepTick, 60_000);
}

/* `enabled` defers the FIRST start of an entry (E1 near-screen subscription,
 * batch-E/e1-director REPORT §3): with false there is no timer and no fetch
 * — the entry keeps whatever offline snapshot it hydrated with, and the
 * band shows its ordinary pre-data state. Flipping enabled re-runs
 * subscribe through useSyncExternalStore, which starts both from here.
 * The latch is one-way at the call sites: scrolling out never unmounts a
 * band, so an activated entry keeps polling as before. */
export function usePoll<T>(path: string, intervalMs: number, prio = 0, enabled = true): PollState<T> {
  const entry = getEntry(path);
  // subscribe() is the canonical useSyncExternalStore pattern: it mutates the
  // module-level store entry on purpose. The compiler lint flags that as a
  // render side effect; it is not — it runs in the subscribe effect.
  /* eslint-disable react-hooks/immutability */
  const subscribe = useCallback(
      (cb: () => void) => {
        entry.idleSince = null; // resubscribe cancels any pending idle sweep
        entry.subs.add(cb);
        if (enabled) {
          if (!entry.timer) entry.timer = setInterval(() => void runFetch(entry, path, prio), intervalMs);
          if (!entry.inflight && Date.now() - entry.state.updatedAt > intervalMs) void runFetch(entry, path, prio);
        }
        return () => {
        entry.subs.delete(cb);
        if (entry.subs.size === 0) {
          if (entry.timer) {
            clearInterval(entry.timer);
            entry.timer = null;
          }
          // keep the cached payload warm for a quick remount, but mark the
          // entry for the idle sweeper so browsed dates can't pile up
          entry.idleSince = Date.now();
          armSweeper();
        }
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [path, intervalMs, prio, enabled],
  );
  /* eslint-enable react-hooks/immutability */
  const getSnapshot = useCallback(() => entry.state, [entry]);
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return entry.state as PollState<T>;
}

/* Same-origin live dashboard (nginx aliases /app/data/dashboard.json).
 * Safe against odd document.baseURI values (about:blank iframes etc.). */
export function dashboardPath(): string {
  if (typeof document === "undefined") return "/data/dashboard.json";
  try {
    return new URL("data/dashboard.json", document.baseURI).pathname;
  } catch {
    return "/data/dashboard.json";
  }
}

export const WD_LABELS = ["日", "一", "二", "三", "四", "五", "六"];
