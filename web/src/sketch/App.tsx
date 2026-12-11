import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties, ReactNode } from "react";
import { usePoll, dashboardPath } from "./api";
import type { BansResp, CoplayResp, FriendDetailResp, FriendHourlyMatrixResp, FriendHourlyRow, FriendPollsResp, FriendRow, GenreRow, GenresResp, HotWeekResp, LeaderboardsResp, LibraryValueResp, MeResp, MoversResp, NewsResp, NightOwlsResp, PlayDailyResp, PlayRhythmResp, PollsResp, PresenceTodayResp, RareAchievementsResp, SharedResp } from "./api";
import type { DashboardData } from "../types";
import { RoughFrame } from "./frames";
import rough from "roughjs";
import type { RoughSVG } from "roughjs/bin/svg";
import { quartiles, levelOf, cellOpacity, hoursFmt, fmtClock, dispName, crayon } from "./sketchy";
import { WD_LABELS } from "./api";
import { getTheme, cycleTheme, subscribeTheme, THEME_LABEL, type ThemeName } from "./theme";
import { subscribeTip, getTip, showTip, moveTip, hideTip, flashTip } from "./tip";
import { attachInkConfetti, inkBurst } from "./confetti";
import "./theme.css";

/* data age, re-ticked every 30s — an ink stamp that shows staleness */
function useAge(updatedAt: number): { label: string; cls: string } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, []);
  if (!updatedAt) return { label: "", cls: "" };
  const stamp = new Date(updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Singapore" });
  const mins = Math.max(0, Math.floor((now - updatedAt) / 60000));
  if (mins < 2) return { label: `数据新鲜 · ${stamp}`, cls: "fresh-ok" };
  if (mins < 15) return { label: `数据 ${mins} 分钟前 · ${stamp}`, cls: "fresh-warm" };
  return { label: `数据 ${mins >= 60 ? `${Math.floor(mins / 60)} 小时` : `${mins} 分钟`}前 · ${stamp}`, cls: "fresh-stale" };
}

/* ── masthead: ascii brand + title + live meta ── */
function Masthead({ friends, playing, updatedAt }: { friends: FriendRow[] | null; playing: number; updatedAt: number }) {
  const online = (friends ?? []).filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  // per-game play summary for the headline stat: group friends by the
  // normalised title (normGame — trim/lowercase/whitespace/trademarks),
  // keep the FIRST raw display name per group, ignore empties; sorted by
  // friend count desc, ties broken by display name (stable across polls)
  const playingGames = useMemo(() => {
    const groups = new Map<string, { name: string; count: number }>();
    for (const f of friends ?? []) {
      const raw = f.gameextrainfo?.trim();
      if (!raw) continue;
      const k = normGame(raw);
      const g = groups.get(k);
      if (g) g.count += 1;
      else groups.set(k, { name: raw, count: 1 });
    }
    return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [friends]);
  const gameSummary = playingGames.map((g) => `${g.name} ×${g.count}`).join(" · ");
  const age = useAge(updatedAt);
  return (
    <div className="masthead">
      <div className="mast-mark" aria-hidden="true">
        <span className="mm-note" />
        <span className="mm-clip" />
      </div>
      <div className="mast-title">
        <div className="h1">The Sketch Desk</div>
        <div className="h2">hand-drawn steam telemetry · clipped to the wire</div>
      </div>
      <span className="mast-spacer" />
      <div className="mast-meta">
        <span
          className="mast-now"
          title={gameSummary || undefined}
          aria-label={gameSummary ? `${playing} playing now · ${gameSummary}` : undefined}
        ><b className="mast-playing">{playing}</b> playing now{playingGames.length > 0 ? ` · ${playingGames.length} games` : ""}</span>
        <span><b>{online}</b> online · <b>{friends?.length ?? "—"}</b> friends</span>
        {age.label && <span className={`fresh ${age.cls}`}>◈ {age.label}</span>}
        {/* theme toggle lives in the status column, below the freshness stamp */}
        <ThemeToggle />
      </div>
    </div>
  );
}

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
function Note({ seed, w, dy, rot, title, hint, count, mark, children }: {
  seed: number; w?: string; dy?: number; rot?: number;
  title: string; hint?: string; count?: string; mark?: string; children: ReactNode;
}) {
  return (
    <article
      className="note sway"
      data-rot={rot ?? 0}
      data-mark={mark}
      style={{ width: w, "--dy": `${dy ?? 0}px`, "--rot": `${rot ?? 0}deg` } as CSSProperties}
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

/* ── band wrapper (registers the rope anchor with the stage) ── */
/* ── band wrapper (registers the rope anchor with the stage) ── */
function Band({ n, v, children }: { n: string; v: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <section className="band" ref={ref} data-band={n}>
      <div className="band-head">
        <span className="band-no">{n}</span>
        <span className="bh-title">
          {[...v].map((c, i) => (
            <span key={i} className="ch" style={{ "--i": i } as CSSProperties}>{c}</span>
          ))}
        </span>
        <span className="bh-rule" />
      </div>
      {children}
    </section>
  );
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

/* ── band 01: front page — self note + presence heat matrix ── */
function MeNote({ dash }: { dash: DashboardData | null }) {
  const me = usePoll<MeResp>("/api/me", 30000, 8);
  const avatar = dash?.player?.avatarfull;
  const p = me.data?.latest_presence;
  const st = p?.gameextrainfo ? `▸ ${p.gameextrainfo}` : p && p.personastate > 0 ? "online" : "offline";
  return (
    <Note seed={0} w="31%" dy={6} rot={0.35} title="Self Desk" hint="me · status" count={st}>
      {avatar && <img src={avatar} alt="" referrerPolicy="no-referrer" className="self-ava" />}
      {/* overflow:hidden = BFC beside the floated .self-ava: the hero stats
        narrow and wrap in the remaining width instead of overlapping it */}
      <div style={{ display: "flex", gap: 20, marginTop: 10, flexWrap: "wrap", overflow: "hidden" }}>
        <div className="hero"><div className="n">{me.data ? hoursFmt(me.data.total_hours * 60) : "—"}</div><div className="l">total hours</div></div>
        <div className="hero"><div className="n">{me.data ? hoursFmt(me.data.two_week_hours * 60) : "—"}</div><div className="l">2 weeks</div></div>
        <div className="hero"><div className="n">{me.data?.library_games ?? "—"}</div><div className="l">library</div></div>
      </div>
    </Note>
  );
}

function TodayBand({ dash, onPick }: { dash: DashboardData | null; onPick: (f: PickedFriend) => void }) {
  // "today" rides the live 60s poll; any picked date is an immutable
  // historical fetch (the phone caches past days for an hour)
  const [day, setDay] = useState<string>("today");
  const m = usePoll<FriendHourlyMatrixResp>(`/api/friend-hourly-matrix?date=${day}`, day === "today" ? 60000 : 3600000, 8);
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
  const active = friends.filter((f) => f.total > 0);
  const idle = friends.length - active.length;
  const shown = showAll ? friends : active;
  const hasData = (iso: string) => (m.data?.days ?? []).includes(iso);
  const pickedDay = dayLabel(sel);
  // keep the picked day stamp in view inside the filmstrip (nearest/center
  // never scrolls the page vertically when the strip is already on screen)
  const chipRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = chipRef.current;
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "nearest", inline: "center", behavior: smooth ? "smooth" : "auto" });
  }, [sel, m.data]);

  return (
    <Band n="01" v={isToday ? "TODAY · WHO IS PLAYING" : `${pickedDay} · WHO WAS PLAYING`}>
      <div className="band-row">
        <MeNote dash={dash} />
        <Note
          seed={1} w="63%" dy={0} rot={-0.35}
          title="Presence Heat"
          hint={isToday ? "friend × hour · playing polls today" : "friend × hour · that day's poll ledger"}
          count={m.data ? `${navDays.length} days on file` : undefined}
        >
          {/* ── day filmstrip: one stamp per retained day, no arrows, no dropdown ── */}
          <div className="daystrip" role="tablist" aria-label="ledger day">
            {navDays.map((d) => {
              const on = d === sel;
              const nodata = !hasData(d);
              return (
                <button
                  key={d}
                  ref={on ? chipRef : undefined}
                  className={`daychip${on ? " on" : ""}${nodata ? " nodata" : ""}`}
                  role="tab"
                  aria-selected={on}
                  title={nodata ? `${dayLabel(d)}没有轮询记录` : undefined}
                  onClick={() => setDay(d === today ? "today" : d)}
                >
                  {d === today ? "今天" : dayLabel(d)}
                </button>
              );
            })}
          </div>
          <div className="heat-stats">
            <div className="hero"><div className="n">{hoursFmt(sum)}</div><div className="l">Σ playtime · {isToday ? "today" : pickedDay}</div></div>
            <div className="hero"><div className="n">{players}</div><div className="l">{isToday ? "played today" : "played that day"}</div></div>
            <div className="hero"><div className="n">{isToday ? toClock : `${fromClock}–${toClock}`}</div><div className="l">{isToday ? "last poll landed" : "poll span · that day"}</div></div>
          </div>
          {/* the day at a glance: every game anyone played, minutes-weighted */}
          {tally.length > 0 && (
            <div className="day-tally" aria-label="games played that day">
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
              <div className="heat-row ref" title="typical hour shape · whole-window Σ across friends">
                <span className="hn">Σ窗口</span>
                <span className="heat-cells">
                  {refVals.map((v, h) => (
                    <span key={h} className="hc" style={{ opacity: cellOpacity(levelOf(v, refT)) * 0.55 }} />
                  ))}
                </span>
                <span className="ht" />
              </div>
            )}
            {shown.map((f) => {
              const isMe = f.name === "ME";
              const games = dayGameTotals(f);
              const live = isToday ? m.data?.now?.[f.steamid]?.game : undefined;
              const played = f.hours.map((v, h) => ({ v, h })).filter((x) => x.v > 0);
              const lines = [
                `${dispName(f.name)} · ${hoursFmt(f.total)} ${isToday ? "today" : pickedDay}`,
                ...(live ? [`▸ right now · ${live}`] : []),
                ...(played.length ? played.map((x) => `${String(x.h).padStart(2, "0")}:00 ${f.games[x.h] ?? "?"} · ${x.v}m`) : ["nothing played"]),
                ...(isMe ? ["that's you"] : ["click for the dossier"]),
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
                      if (!isMe) {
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
                      }
                    }}
                  >
                    <span className="hn">
                      {f.avatar ? <img className="hava" src={f.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" /> : null}
                      <em className="nm-t" style={{ color: isMe ? "var(--mint)" : f.total > 0 ? "var(--ink)" : "var(--ink-3)", fontWeight: isMe ? 700 : 400 }}>{dispName(f.name)}</em>
                      {live && <b className="now" title={live}>▶</b>}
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
                        const gl = [g.game, `${hoursFmt(g.minutes)} ${isToday ? "today" : pickedDay}`];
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
                      {games.length > 4 && <span className="dg more" title={`${games.length - 4} more titles`}>+{games.length - 4}</span>}
                    </div>
                  )}
                </div>
              );
            })}
            {friends.length === 0 && (
              <div className="wire-row"><span className="gm">{m.fetching ? "unrolling the ledger…" : "no polls recorded this day — the collector was asleep"}</span></div>
            )}
            {idle > 0 && (
              <button className="idle-toggle" onClick={() => setShowAll((s) => !s)}>
                {showAll ? "▾ fold idle friends" : `▸ ${idle} friends with no playtime ${isToday ? "today" : "that day"}`}
              </button>
            )}
          </div>
          <div className="heat-legend" aria-hidden="true">
            <span className="lg-hint">颜色 = 游戏 · 深浅 = 时长</span>
            <span className="hc" style={{ opacity: cellOpacity(1) }} />
            <span>&lt;15m</span>
            <span className="hc" style={{ opacity: cellOpacity(2) }} />
            <span>15–30m</span>
            <span className="hc" style={{ opacity: cellOpacity(3) }} />
            <span>30–60m</span>
            <span className="hc" style={{ opacity: cellOpacity(4) }} />
            <span>≥ 60m</span>
          </div>
        </Note>
      </div>
    </Band>
  );
}

/* ── band 02: the wire (telegraph) + presence ── */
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
      // one ink pulse near band 02's rope segment — stage.ts listens on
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
    <Band n="02" v="THE WIRE">
      <div className="band-row">
        <Note seed={2} w="52%" dy={12} rot={0.3} title="Telegraph" hint="game events · merged runs" mark="telegraph">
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
          {events.length === 0 && <div className="wire-row"><span className="gm">no transmissions yet — the wire is quiet</span></div>}
        </Note>
        <Note seed={3} w="34%" dy={22} rot={-0.3} title="Presence Today" hint="online minutes" count="leaderboard">
          {(() => {
            // when every row sits at the poll cap the bars carry zero
            // information — fall back to a pure text ranking
            const allCapped = top.length > 1 && top.every((r) => Math.round((r.minutes / maxMin) * 100) >= 97);
            return top.map((r, i) => {
              const nm = dispName(r.name);
              const lines = [nm, `${hoursFmt(r.minutes)} online today · rank ${i + 1}`];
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
                  <span className="nm">{nm}</span>
                  {!allCapped && <span className="cbar"><i style={{ width: Math.round((r.minutes / maxMin) * 100) + "%" }} /></span>}
                  <span className="hrs">{Math.round((r.minutes / maxMin) * 100) >= 97 ? "≥ " : ""}{hoursFmt(r.minutes)}</span>
                </div>
              );
            });
          })()}
          {top.length === 0 && <div className="wire-row"><span className="gm">nobody recorded yet today</span></div>}
        </Note>
      </div>
    </Band>
  );
}

/* ── band 03: the ladder ── */
function LadderBand() {
  const l = usePoll<LeaderboardsResp>("/api/leaderboards", 120000, 5);
  const rows = (l.data?.leaderboard_2weeks ?? []).length > 0 ? l.data!.leaderboard_2weeks! : (l.data?.leaderboard_total ?? []).slice(0, 10);
  const max = Math.max(...rows.map((r) => r.two_week_hours ?? r.hours), 1);
  return (
    <Band n="03" v="THE LADDER">
      <div className="band-row">
        <Note seed={4} w="100%" dy={0} rot={0.2} title="Two Weeks · Ladder" hint="hours · everyone" count={`${rows.length} ranked`}>
          {rows.map((r, i) => {
            const hrs = l.data?.leaderboard_2weeks ? r.two_week_hours : r.hours;
            const nm = dispName(r.name);
            const lines = [`${nm}`, `rank ${String(i + 1).padStart(2, "0")} · ${hoursFmt(hrs * 60)}`, l.data?.leaderboard_2weeks ? "2-week window" : "lifetime"];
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
                <span className="nm">{nm}</span>
                <span className="cbar"><i style={{ width: Math.round((hrs / max) * 100) + "%" }} /></span>
                <span className={`hrs${hrs < 60 ? " weak" : ""}`}>{hoursFmt(hrs * 60)}</span>
              </div>
            );
          })}
          {rows.length === 0 && <div className="wire-row"><span className="gm">ladder warming up…</span></div>}
        </Note>
      </div>
    </Band>
  );
}

/* ── band 04: my time — 60-day char history + weekly rhythm ── */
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
    [`${WD_LABELS[x.wd]} · avg ${x.avg_h.toFixed(1)} h`, `peak ${x.max_h.toFixed(1)} h · played ${x.played_days}/${x.days} days`];
  const tip = (x: number, y: number, t: string, lines: string[]) => (t === "mouse" ? showTip(x, y, lines) : flashTip(x, y, lines));
  return (
    <Note seed={17} w="36%" dy={4} rot={0.3} title="Weekly Rhythm" hint="avg hours · per weekday" count={r.data ? WD_LABELS.length + "d" : undefined}>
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
          <div className="dossier-sec" style={{ marginTop: 8 }}>my hour heat</div>
          <div className="heat-cells mini" title="playing-poll density by hour of day · self-quartiled">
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
  const daily = d.data?.daily ?? [];
  const maxH = Math.max(...daily.map((x) => x.hours), 1);
  const W = daily.length * 8 || 1;
  const best = daily.reduce<{ d: string; hours: number } | null>((b, x) => (!b || x.hours > b.hours ? { d: x.d, hours: x.hours } : b), null);
  const total60 = daily.reduce((a, x) => a + x.hours, 0);
  const streak = (() => {
    let s = 0;
    for (let i = daily.length - 1; i >= 0 && daily[i].hours > 0; i--) s++;
    return s;
  })();
  return (
    <Band n="04" v="MY TIME · 60 DAYS">
      <div className="band-row">
        <RhythmNote />
        <Note seed={5} w="62%" dy={0} rot={-0.25} title="Sixty Days of Ink" hint="daily hours · one line per day" count={`${streak}d streak`}>
          <svg className="spark" viewBox={`0 0 ${W} 44`} preserveAspectRatio="none" role="img" aria-label="daily playtime, last 60 days">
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
          <div style={{ display: "flex", gap: 30, marginTop: 12, flexWrap: "wrap" }}>
            <div className="hero"><div className="n">{hoursFmt(total60 * 60)}</div><div className="l">Σ · 60 days</div></div>
            <div className="hero"><div className="n">{best ? hoursFmt(best.hours * 60) : "—"}</div><div className="l">peak day {best ? `· ${best.d.slice(5)}` : ""}</div></div>
          </div>
        </Note>
      </div>
    </Band>
  );
}

/* ── band 05: the vault — library value ── */
function VaultBand() {
  const v = usePoll<LibraryValueResp>("/api/library-value", 300000, 4);
  const g = usePoll<GenresResp>("/api/genres", 600000, 3);
  const s = v.data?.summary;
  const top = (v.data?.top_value ?? []).slice(0, 6);
  const maxV = Math.max(...top.map((t) => t.usd), 1);
  const genres = (g.data?.mix ?? []).slice(0, 7);
  const maxG = Math.max(...genres.map((x) => x.hours), 1);
  const gTip = (x: GenreRow) => [x.genre, `${x.games} games · ${hoursFmt(x.hours * 60)} lifetime`];
  const gt = (e: { pointerType: string; clientX: number; clientY: number }, x: GenreRow) => (e.pointerType === "mouse" ? showTip(e.clientX, e.clientY, gTip(x)) : flashTip(e.clientX, e.clientY, gTip(x)));
  return (
    <Band n="05" v="THE VAULT">
      <div className="band-row">
        <Note seed={6} w="30%" dy={10} rot={-0.3} title="Library Value" hint="priced titles" count={s ? `$${Math.round(s.value_usd).toLocaleString("en-US")}` : "—"}>
          <div style={{ display: "grid", gap: 4 }}>
            <div className="ladder-row"><span className="nm">owned</span><span className="cbar"><i style={{ width: "100%" }} /></span><span className="hrs">{s?.owned ?? "—"}</span></div>
            <div className="ladder-row"><span className="nm">priced</span><span className="cbar"><i style={{ width: Math.round(((s?.priced ?? 0) / (s?.owned ?? 1)) * 100) + "%" }} /></span><span className="hrs">{s?.priced ?? "—"}</span></div>
            <div className="ladder-row"><span className="nm">dormant</span><span className="cbar"><i style={{ width: Math.round(((s?.dormant_n ?? 0) / (s?.owned ?? 1)) * 100) + "%" }} /></span><span className="hrs">{s?.dormant_n ?? "—"}</span></div>
            <div className="ladder-row"><span className="nm">$/hour</span><span className="hrs">{s ? `$${s.usd_per_hour.toFixed(2)}` : "—"}</span></div>
          </div>
        </Note>
        <Note seed={18} w="31%" dy={22} rot={0.25} title="Genres" hint="hours-weighted mix" count={`${g.data?.mix?.length ?? 0}`}>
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
          {genres.length === 0 && <div className="wire-row"><span className="gm">genre mix warming up…</span></div>}
        </Note>
        <Note seed={7} w="36%" dy={22} rot={0.3} title="Top Value" hint="most expensive titles">
          {top.map((t) => (
            <div key={t.fmt} className="ladder-row">
              <span className="nm">{t.name ?? t.fmt}</span>
              <span className="cbar"><i style={{ width: Math.round((t.usd / maxV) * 100) + "%" }} /></span>
              <span className="hrs">${Math.round(t.usd)}</span>
            </div>
          ))}
          {top.length === 0 && <div className="wire-row"><span className="gm">valuations warming up…</span></div>}
        </Note>
      </div>
    </Band>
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const live = d.data?.live;
  const games = (d.data?.games ?? []).slice(0, 8);
  const maxH = Math.max(...games.map((g) => g.hours), 1);
  // today vs 7-day rhythm heat, each self-quartiled: "today vs usual"
  const T = useMemo(() => quartiles(pick.hours.filter((v) => v > 0)), [pick.hours]);
  const T7 = useMemo(() => quartiles((pick.allHours ?? []).filter((v) => v > 0)), [pick.allHours]);
  return (
    <div className="mask" onClick={onClose} role="presentation">
      <div className="dossier" onClick={(e) => e.stopPropagation()}>
        <RoughFrame seed={11} />
        <div className="dossier-head">
          {live?.avatarfull && (
            <img src={live.avatarfull} alt="" referrerPolicy="no-referrer" className="dossier-ava" />
          )}
          <div>
            {live?.profileurl ? (
              <a className="nm" href={live.profileurl} target="_blank" rel="noreferrer" title="open the Steam profile" style={{ color: "inherit", textDecoration: "none" }}>
                {live.personaname ?? pick.name}
              </a>
            ) : (
              <div className="nm">{live?.personaname ?? pick.name}</div>
            )}
            <div className="st">
              {live?.gameextrainfo ? <span className="on">{live.gameextrainfo}</span> : live && live.personastate > 0 ? <span>online</span> : <span>offline</span>}
              {d.data?.level?.player_level != null && <span> · lv {d.data.level.player_level}</span>}
              {d.data?.shared_count != null && <span> · {d.data.shared_count} shared</span>}
            </div>
          </div>
          <button className="x" onClick={onClose} aria-label="close">×</button>
        </div>
        <div className="dossier-body">
          <div className="dossier-sec">{pick.dayLabel ?? "today"} vs 7-day rhythm</div>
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
              <span className="hn">周</span>
              <span className="heat-cells mini">
                {pick.allHours.map((v, h) => (
                  <span key={h} className="hc" style={{ opacity: cellOpacity(levelOf(v, T7)), "--gc": pick.allGames?.[h] ? crayon(pick.allGames[h]!).solid : undefined, "--gc-b": pick.allGames?.[h] ? crayon(pick.allGames[h]!).bright : undefined } as CSSProperties} />
                ))}
              </span>
            </div>
          )}
          <div className="dossier-sec">top games · lifetime</div>
          {games.map((g) => {
            const lines = [
              g.name,
              `them ${hoursFmt(g.hours * 60)}`,
              g.my_hours != null && g.my_hours > 0 ? `me ${hoursFmt(g.my_hours * 60)} · shared` : "not on my shelf",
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
                    <a href={`https://store.steampowered.com/app/${g.appid}/`} target="_blank" rel="noreferrer" style={{ color: "inherit" }} title="unresolved name — open the Steam store page by appid">{g.name}</a>
                  ) : (
                    g.name
                  )}
                </span>
                <span className="cbar"><i style={{ width: Math.round((g.hours / maxH) * 100) + "%" }} /></span>
                <span className="hrs">{hoursFmt(g.hours * 60)}</span>
              </div>
            );
          })}
          {games.length === 0 && <div className="wire-row"><span className="gm">no games recorded on record</span></div>}
          {(d.data?.games ?? []).length > 8 && (
            <div className="wire-row"><span className="gm">+ {(d.data?.games ?? []).length - 8} more titles on their shelf</span></div>
          )}
          {shared.length > 0 && (
            <>
              <div className="dossier-sec">you two · shared shelf</div>
              {shared.map((s) => {
                const fh = s.friends.find((f) => f.name === pick.name)?.hours ?? 0;
                const lines = [s.name, `them ${hoursFmt(fh * 60)} · me ${hoursFmt((s.my_hours || 0) * 60)}`];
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

/* ── band 06: the world — news, rare, risk ── */
function WorldBand() {
  const news = usePoll<NewsResp>("/api/news?limit=8", 300000, 3);
  const rare = usePoll<RareAchievementsResp>("/api/rare-achievements", 600000, 3);
  const bans = usePoll<BansResp>("/api/bans", 600000, 3);
  return (
    <Band n="06" v="THE WORLD">
      <div className="band-row">
        <Note seed={8} w="35%" dy={8} rot={0.3} title="Update Wire" hint="latest patch notes · click to open" count={`${news.data?.news?.length ?? 0}`}>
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
          {(news.data?.news ?? []).length === 0 && <div className="wire-row"><span className="gm">no patch notes on the wire</span></div>}
        </Note>
        <Note seed={9} w="32%" dy={20} rot={-0.3} title="Rare Feats" hint="global unlock % · bar = rarity" count={`${rare.data?.rare?.length ?? 0}`}>
          {(rare.data?.rare ?? []).slice(0, 5).map((r) => {
            const lines = [r.label ?? r.apiname, `${r.game} · ${r.pct}% of all players unlocked it${typeof r.days_ago === "number" ? ` · ${r.days_ago}d ago` : ""}`];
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
          {(rare.data?.rare ?? []).length === 0 && <div className="wire-row"><span className="gm">nothing rare yet</span></div>}
        </Note>
        <Note seed={10} w="30%" dy={30} rot={0.25} title="Risk Desk" hint="bans on record" count={`${bans.data?.flagged ?? 0}`}>
          {(bans.data?.flagged_friends ?? []).slice(0, 5).map((b) => (
            <div key={b.steamid} className="ladder-row">
              <span className="nm">{safeName(b.name)}</span>
              <span className="cbar"><i style={{ width: Math.round((b.days_since_last_ban / 3650) * 100) + "%" }} /></span>
              <span className="hrs">{b.days_since_last_ban > 3650 ? "eons" : `${b.days_since_last_ban}d`}</span>
            </div>
          ))}
          {bans.data && bans.data.checked > bans.data.flagged && (
            <div className="ladder-row"><span className="nm dim">{bans.data.checked - bans.data.flagged} friends · clean record</span></div>
          )}
          {(bans.data?.flagged_friends ?? []).length === 0 && <div className="wire-row"><span className="gm">clean record — nobody flagged</span></div>}
        </Note>
      </div>
    </Band>
  );
}

/* ── band 07: ebb & flow — coplay + movers + hot week ── */
function RhythmBand() {
  const cop = usePoll<CoplayResp>("/api/coplay", 300000, 3);
  const mov = usePoll<MoversResp>("/api/movers", 300000, 3);
  const hot = usePoll<HotWeekResp>("/api/hot-week?limit=6", 300000, 3);
  const gainers = (mov.data?.gainers ?? []).slice(0, 4);
  const losers = (mov.data?.losers ?? []).slice(0, 3);
  return (
    <Band n="07" v="EBB & FLOW">
      <div className="band-row">
        <Note seed={12} w="34%" dy={6} rot={0.3} title="Coplay Moments" hint="same game, same hour" count={cop.data ? "30d" : undefined}>
          {(cop.data?.moments ?? []).slice(0, 6).map((m) => {
            const who = m.names || "好友们";
            const mins = m.my_polls || 0;
            const lines = [`${m.d.slice(5)} 和 ${who} 一起玩 ${m.name}`, `${m.h}:00 前后 · 约 ${hoursFmt(mins)}`];
            return (
              <div
                key={`${m.d}-${m.h}-${m.name}`}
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
                <span className="nm">{`${m.d.slice(5)} 和 ${who}`}</span>
                <span className="cbar"><i style={{ width: Math.round((m.friends / 8) * 100) + "%" }} /></span>
                <span className="hrs">{hoursFmt(mins)}</span>
              </div>
            );
          })}
          {(cop.data?.moments ?? []).length === 0 && (
            <div className="empty-doodle">
              <svg viewBox="0 0 140 44" aria-hidden="true">
                <path d="M8 32 Q 30 6, 56 26 T 104 18 T 132 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="7 5" />
                <circle cx="56" cy="26" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                <circle cx="104" cy="18" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              <span className="gm">no shared hours in the window — the lines never crossed</span>
            </div>
          )}
        </Note>
        <Note seed={13} w="33%" dy={18} rot={-0.3} title="Two-Week Movers" hint="2w delta">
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
          {gainers.length + losers.length > 0 && gainers.length + losers.length < 4 && (
            <div className="ladder-row"><span className="nm dim">the rest of the roster held steady</span></div>
          )}
        </Note>
        <Note seed={14} w="31%" dy={28} rot={0.25} title="Hot This Week" hint="friend-hours">
          {(hot.data?.hot_games ?? []).slice(0, 6).map((h) => (
            <div key={h.appid} className="ladder-row">
              <span className={`nm${/^App \d+$/.test(h.name ?? "") ? " dim" : ""}`}>{h.name}</span>
              <span className="cbar"><i style={{ width: Math.round((h.week_hours / Math.max(...(hot.data?.hot_games ?? []).map((x) => x.week_hours), 1)) * 100) + "%" }} /></span>
              <span className="hrs">{hoursFmt(h.week_hours * 60)}</span>
            </div>
          ))}
        </Note>
      </div>
    </Band>
  );
}

/* ── band 08: the shelf — covers as pencil-sketch cards ── */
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
    <Band n="08" v="THE SHELF">
      <div className="band-row shelf-row">
        {covers.map((game, i) => {
          const tier = tierOf(i);
          // hang offset scaled by size — big cards barely drop, smalls scatter
          const dy = tier === "l" ? (i % 3) * 5 : tier === "m" ? (i % 4) * 6 + (i % 2) * 4 : (i % 4) * 8 + (i % 2) * 6;
          const liveCount = live.get(normGame(game.name)) ?? 0;
          return (
          <a
            key={game.appid}
            className={`cover-note cover-${tier}${live.has(normGame(game.name)) ? " live-cover" : ""}`}
            data-norm={normGame(game.name)}
            data-rot={i % 2 ? 0.5 : -0.45}
            href={`https://store.steampowered.com/app/${game.appid}/`}
            target="_blank"
            rel="noreferrer"
            // live covers get the friend count in BOTH the tooltip and the
            // accessible name (aria-label overrides content naming); quiet
            // covers keep the original name — no aria-live anywhere (the
            // 45s poll would chatter), no focus stealing on data changes
            title={liveCount > 0
              ? `${game.name} · ${hoursFmt(game.hours * 60)} · ${liveCount} friend${liveCount > 1 ? "s" : ""} playing now · open the Steam store page`
              : `${game.name} · ${hoursFmt(game.hours * 60)} · open the Steam store page`}
            aria-label={liveCount > 0
              ? `${game.name}, ${hoursFmt(game.hours * 60)}, ${liveCount} friend${liveCount > 1 ? "s" : ""} playing now, opens the Steam store page`
              : undefined}
            style={{ "--dy": `${dy}px`, rotate: `${i % 2 ? 0.5 : -0.45}deg` } as CSSProperties}
          >
            <RoughFrame seed={20 + (i % 12)} />
            {liveCount > 0 && (
              <span className="cover-live" aria-hidden="true"><i />LIVE{liveCount > 1 ? ` · ${liveCount}` : ""}</span>
            )}
            {game.header_image && (
              <img
                src={game.header_image}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="cover-img"
                onError={(e) => {
                  // weak-network fallback: a hand-drawn empty polaroid, never a broken icon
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
        {covers.length === 0 && <div className="wire-row"><span className="gm">shelf warming up…</span></div>}
      </div>
    </Band>
  );
}

/* ── band 09: common ground — shared games + night owls ── */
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
    <Band n="09" v="COMMON GROUND">
      <div className="band-row">
        <Note seed={15} w="60%" dy={8} rot={-0.3} title="Shared Games" hint="me · friends · same library" count={`${sh.data?.count ?? 0}`}>
          {shared.map((s) => {
            const friendTop = [...s.friends].sort((a, b) => b.hours - a.hours)[0];
            const lines = [
              s.name,
              `me ${hoursFmt(s.my_hours * 60)} · ${s.friend_count} friends ${hoursFmt(s.friend_hours_total * 60)}`,
              `top friend ${friendTop ? `${friendTop.name} · ${hoursFmt(friendTop.hours * 60)}` : "—"}`,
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
          {shared.length === 0 && <div className="wire-row"><span className="gm">no shared titles recorded</span></div>}
        </Note>
        <Note seed={16} w="38%" dy={20} rot={0.3} title="Night Owls" hint="00–06 hours · lifetime" count={`${nowl.data?.count ?? 0}`}>
          {owls.map((o) => {
            const lines = [o.name, `${hoursFmt(o.night_hours * 60)} between 00:00 and 06:00 · lifetime`];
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
          {owls.length === 0 && <div className="wire-row"><span className="gm">nobody up past midnight… yet</span></div>}
        </Note>
      </div>
    </Band>
  );
}

/* ── App ── */
function useTheme(): ThemeName {
  return useSyncExternalStore(subscribeTheme, getTheme, () => "paper");
}

function ThemeToggle() {
  const theme = useTheme();
  return (
    <button
      className={`txt-toggle${theme === "txt" ? " on" : ""}`}
      onClick={cycleTheme}
      title="theme (T)"
      aria-label={`theme: ${THEME_LABEL[theme]} — press T to cycle`}
    >
      {THEME_LABEL[theme]}
    </button>
  );
}

/* ── band 10: THE PORTAL — gaussian splatting gallery ──
   real captured scenes (radiance fields) served from /scenes; the viewer
   library is a lazy chunk, files stream with progressiveLoad, and every
   scene is one crayon-colored card on the desk. */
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
  { file: "church.splat", title: "The Church", tag: "☁ HF 云端 · 教堂", mb: 52.4, url: "https://huggingface.co/datasets/Nehc/splats/resolve/main/church.splat", up: [0, -1, 0], pos: [0, 0.8, 3.4], look: [0, 0.3, 0] },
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

function SplatViewer({ scene, onClose, roamInfo }: { scene: SplatScene; onClose: () => void; roamInfo?: { index: number; total: number } }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<SplatsViewer | null>(null);
  const [status, setStatus] = useState("summoning the splats…");
  useEffect(() => {
    const host = hostRef.current;
    let dead = false;
    let viewer: SplatsViewer | null = null;
    let cleanupOrbit: (() => void) | null = null;
    (async () => {
      try {
        const GS = await import("@mkkellogg/gaussian-splats-3d");
        if (dead || !host) return;
        viewer = new GS.Viewer({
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
        viewerRef.current = viewer;
        // primary path: local file / external CDN stream. NOTE: the garden
        // mirror byte-parts (garden-parts/) exist as a documented offline
        // mirror, but the lib's non-progressive .splat load path yields an
        // empty render (tried blob+format, SplatLoader+optimize-off) — the
        // fallback loader waits for a lib upgrade; cloud streaming works.
        await withTimeout(
          viewer.addSplatScene(scene.url ?? sceneAssetUrl(scene.file), {
            progressiveLoad: true,
            showLoadingUI: false,
          }),
          20000,
          "cdn",
        );
        if (dead) return;
        viewer.start();
        // the lib measured the host before the overlay grid settled — nudge a resize
        window.dispatchEvent(new Event("resize"));
        setStatus("drag 环绕 · wheel 缩放 · ESC 离开");
        // cinematic auto-orbit: the camera slowly circles the scene until the
        // user grabs it (Rodrigues rotation around the pose's up axis)
        const camera = viewer.camera;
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
        setStatus(`portal failed: ${String(err).slice(0, 90)}`);
      }
    })();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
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
    };
  }, [scene, onClose]);
  return createPortal(
    <div className="splat-overlay" role="dialog" aria-label={`splat scene: ${scene.title}`}>
      <div className="splat-hud">
        <span className="sh-title">{scene.title}</span>
        <span className="sh-meta">{scene.tag} · {scene.mb.toFixed(1)} MB</span>
        {roamInfo && <span className="sh-roam">漫游 {roamInfo.index}/{roamInfo.total}</span>}
        <span className="sh-status">{status}</span>
        <button className="x" onClick={onClose} aria-label="close the portal">×</button>
      </div>
      <div className="splat-host" ref={hostRef} />
    </div>,
    // body portal: .band's non-none translate would otherwise hijack the
    // position:fixed containing block and squeeze the overlay into the band
    document.body,
  );
}

function PortalBand() {
  const total = SPLAT_SCENES.reduce((a, s) => a + s.mb, 0);
  const [pick, setPick] = useState<SplatScene | null>(null);
  const [roam, setRoam] = useState(false);
  const [roamIdx, setRoamIdx] = useState(0);
  // roam mode: cycle every scene — open, orbit ~16s, advance; ESC/X stops
  useEffect(() => {
    if (!roam) return;
    // async open — synchronous setState in an effect cascades renders
    const openTimer = setTimeout(() => setPick(SPLAT_SCENES[roamIdx % SPLAT_SCENES.length]), 60);
    const timer = setTimeout(() => setRoamIdx((i) => (i + 1) % SPLAT_SCENES.length), 16000);
    return () => { clearTimeout(openTimer); clearTimeout(timer); };
  }, [roam, roamIdx]);
  const closePortal = () => {
    setPick(null);
    setRoam(false);
    setRoamIdx(0);
  };
  return (
    <Band n="10" v="THE PORTAL">
      <div className="band-row">
        <Note
          seed={23} w="100%" dy={0} rot={0.2}
          title="Splat Gallery"
          hint="gaussian splatting · click to step inside a photo"
          count={`${total.toFixed(0)} MB of captured light`}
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
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse") showTip(e.clientX, e.clientY, lines);
                    else flashTip(e.clientX, e.clientY, lines);
                  }}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse") moveTip(e.clientX, e.clientY);
                  }}
                  onPointerLeave={() => hideTip()}
                  onClick={() => setPick(s)}
                >
                  <img
                    className="pc-thumb"
                    src={sceneAssetUrl(`thumbs/${s.file.replace(/\.\w+$/, "")}.jpg`)}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                  />
                  <span className="pc-name">{s.title}</span>
                  <span className="pc-meta">{s.tag}</span>
                  <span className="pc-mb">{s.mb.toFixed(1)} MB</span>
                </button>
              );
            })}
          </div>
          <div className="wire-row"><span className="gm">每一张都是真实场景的辐射场 — 点开即走入照片内部 · 拖拽环绕 · 滚轮缩放</span></div>
        </Note>
      </div>
      {pick && (
        <SplatViewer
          scene={pick}
          roamInfo={roam ? { index: (roamIdx % SPLAT_SCENES.length) + 1, total: SPLAT_SCENES.length } : undefined}
          onClose={closePortal}
        />
      )}
    </Band>
  );
}

/* ── fixed band rail: quick nav across the 7000px desk ── */
const RAIL_BANDS: [string, string][] = [
  ["01", "TODAY"], ["02", "WIRE"], ["03", "LADDER"], ["04", "MY TIME"], ["05", "VAULT"],
  ["06", "WORLD"], ["07", "EBB & FLOW"], ["08", "SHELF"], ["09", "COMMON"], ["10", "PORTAL"],
];

function BandRail({ live }: { live: string | null }) {
  return (
    <nav className="band-rail" aria-label="band navigation">
      {RAIL_BANDS.map(([n, label]) => (
        <button
          key={n}
          className={live === n ? "live" : ""}
          onClick={() => {
            // honour the system reduced-motion preference for the jump
            const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            document.querySelector(`[data-band="${n}"]`)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
          }}
          title={label}
          aria-label={`${label} (${n})`}
        >
          {n}
        </button>
      ))}
    </nav>
  );
}

/* ── desk characters: large pencil portraits melted into the paper as
   faint watermarks. `kind` picks the per-material CSS treatment
   (paper = white-bg graphite · canvas = textured wide poster ·
   cut = transparent png); `side` pins the caption to the inner edge.
   Anchored to the document via body{position:relative} → top is a %
   of the whole page: residents scatter down the margins with big
   paper gaps. Heights alternate per edge (no uniform strip); bleeds
   differ per poster — full-frame portraits bleed little, posters with
   empty margins bleed deep into that margin (mirage/valkyrie) — see
   the .dc-* rules in theme.css ── */
import gta5Art from "./chars/gta5.jpg";
import henryArt from "./chars/henry.jpg";
import mirageArt from "./chars/mirage.jpg";
import valkyrieArt from "./chars/Valkyrie.jpg";
import octaneArt from "./chars/动力小子.png";
import steveArt from "./chars/steve.jpg";

const DESK_CHARS: { src: string; id: string; name: string; kind: "paper" | "canvas" | "cut"; side: "l" | "r"; style: CSSProperties }[] = [
  { src: gta5Art, id: "gta", kind: "paper", side: "l", name: "GTA 三兄弟", style: { top: "6%", left: "-24px", rotate: "0.5deg", height: 430 } },
  { src: henryArt, id: "henry", kind: "paper", side: "r", name: "Henry · 天国拯救", style: { top: "17%", right: "-20px", rotate: "-0.8deg", height: 440 } },
  { src: mirageArt, id: "mirage", kind: "paper", side: "l", name: "Mirage", style: { top: "30%", left: "-72px", rotate: "0.8deg", height: 460 } },
  { src: valkyrieArt, id: "valkyrie", kind: "canvas", side: "r", name: "Valkyrie", style: { top: "44%", right: "-60px", rotate: "-1deg", height: 360 } },
  { src: octaneArt, id: "octane", kind: "cut", side: "l", name: "动力小子", style: { top: "58%", left: "-18px", rotate: "1deg", height: 490 } },
  { src: steveArt, id: "steve", kind: "paper", side: "r", name: "Steve · Minecraft", style: { top: "73%", right: "-24px", rotate: "-0.6deg", height: 380 } },
];

/* normalise a Steam title for the shelf LIVE match: trim, lowercase,
   collapse whitespace, drop trademark/copyright ornaments — nothing else,
   so the shelf match stays EXACT (equality, never fuzzy contains) */
const normGame = (s: string): string =>
  s.trim().toLowerCase().replace(/\s+/g, " ").replace(/[®™©]/g, "").trim();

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

/* ── ink range: the 60-day play curve rebuilt as a hand-drawn mountain
   range behind the whole desk — data as landscape. Three ridges (far/mid/
   near) are generated from play-daily hours (sqrt tames spikes), drawn by
   rough.js as hachure polygons; a sun/moon sweeps the sky by local hour;
   ridges drift at different rates while scrolling (parallax depth).
   Same poll path as MyTimeBand → shared entry, zero extra requests.
   Reduced motion: no parallax, the range stays still. ── */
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
  const daily = d.data?.daily ?? [];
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

export function SketchApp() {
  const [pick, setPick] = useState<PickedFriend | null>(null);
  const [liveBand, setLiveBand] = useState<string | null>(null);
  const theme = useTheme();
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
  // live beacon: the band under the viewport centre lights its index
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const mid = window.innerHeight * 0.45;
        let current: string | null = null;
        document.querySelectorAll<HTMLElement>(".band").forEach((b) => {
          const r = b.getBoundingClientRect();
          const isLive = r.top <= mid && r.bottom >= mid;
          b.classList.toggle("live", isLive);
          if (isLive && b.dataset.band) current = b.dataset.band;
        });
        setLiveBand((prev) => (prev === current ? prev : current));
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
  // one-shot ink stamp on the masthead "N playing now" stat — the SAME
  // value-change dedup gates it (identical polls never fire); reduced
  // motion skips the class entirely, the new value just appears
  const stampTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (stampTimer.current !== null) window.clearTimeout(stampTimer.current);
  }, []);
  useEffect(() => {
    if (lastActivity.current === playing) return;
    lastActivity.current = playing;
    window.dispatchEvent(new CustomEvent("sketch-activity", { detail: playing }));
    const stat = document.querySelector<HTMLElement>(".mast-playing");
    if (stat && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (!stat.classList.contains("mast-playing-stamp")) stat.classList.add("mast-playing-stamp");
      if (stampTimer.current !== null) window.clearTimeout(stampTimer.current);
      stampTimer.current = window.setTimeout(() => {
        stat.classList.remove("mast-playing-stamp");
        stampTimer.current = null;
      }, 420);
    }
  }, [playing]);
  // games friends are playing RIGHT NOW with per-title friend counts,
  // normalised for the shelf's exact LIVE match (see normGame) —
  // trimmed/lowercased/whitespace-collapsed, trademark ornaments stripped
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // the 3D stage (three.js = 536KB) loads on idle — first paint stays light,
  // the furniture fades in a beat later
  const stageCleanRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    attachInkConfetti();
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
    // scrollytelling reveal + live beacon, with a guaranteed-visible safety:
    // if IO never fires (headless, print, odd embeds) everything reveals
    const all = [...document.querySelectorAll<HTMLElement>(".band")];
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
  }, []);
  return (
    <>
      <InkRange />
      {/* watercolor edge-grain: one shared displacement filter that every
          wash pseudo-element references (theme.css filter: url(#wc-grain)) */}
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
      <canvas ref={canvasRef} className="stage-canvas" />
      <TipLayer />
      <BandRail live={liveBand} />
      <DeskChars counts={residentCounts} />

      <Masthead friends={friends.data?.friends ?? null} playing={playing} updatedAt={friends.updatedAt} />
      <TodayBand dash={dash} onPick={setPick} />
      <WireBand />
      <LadderBand />
      <MyTimeBand />
      <VaultBand />
      <WorldBand />
      <RhythmBand />
      <ShelfBand live={playingCounts} />
      <CommonBand />
      <PortalBand />
      {pick && <FriendDossier pick={pick} onClose={() => setPick(null)} />}
      <div className="wire-footer">
        <span>STEAM·SKETCH</span>
        <span className="rule" />
        <span>drawn while the quota lasts · data via steam.db · three.js + rough.js + ink</span>
      </div>
    </>
  );
}
