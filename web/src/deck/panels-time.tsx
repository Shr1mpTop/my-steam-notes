import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  fmtClock,
  usePoll,
  type FriendHeatResp,
  type FriendHourlyMatrixResp,
  type FriendHourlyRow,
  type FriendPollsResp,
  type HourlyResp,
  type NightOwlsResp,
  type PlayDailyResp,
  type PlayRhythmResp,
  type PollsResp,
  type PresenceDailyResp,
} from "../app/api";
import { Panel, Spark, HourCols, Heat, HBars, Stat, Skeleton, Empty, Err, Avatar } from "./kit";
import { hours, minutes, WD_LABELS, ago, showTip, hideTip, nonzeroQuartiles, tipBar, compactMin, heroNum, ROW_T, SECT, burstConfetti, subscribeTxt, getTextMode } from "./fmt";

/* ------------------------------------------------------------------ *
 * Group 2 — time + heat
 * ------------------------------------------------------------------ */

const HOUR_SHORT = (h: number) => String(h).padStart(2, "0");
const SV_TZ = { timeZone: "Asia/Singapore" } as const;
const serverToday = () => new Date().toLocaleDateString("sv", SV_TZ); // yyyy-mm-dd (+8)
const serverHour = () =>
  Number(new Date().toLocaleString("en-GB", { hour: "2-digit", hour12: false, ...SV_TZ }));

const HDR_STICKY = { position: "sticky", top: 0, zIndex: 1, background: "var(--paper, var(--panel))" } as const;
const NOW_EDGE = { borderLeft: "1px solid var(--line)" } as const;

/** yyyy-mm-dd (UTC-tagged) -> weekday number, shared by the day strip + spark weekend tint */
const utcWeekday = (d: string): number => new Date(`${d}T00:00:00Z`).getUTCDay();

const CELL_BASE = {
  display: "block", height: 16, borderRadius: 2, textAlign: "center", lineHeight: "16px",
  fontFamily: "var(--mono)", fontSize: 8,
} as const;
const MX_BG = ["rgba(255,255,255,0.035)", "rgba(61,220,151,0.18)", "rgba(61,220,151,0.42)", "rgba(61,220,151,0.7)"] as const;
const ME_ROW = { background: "var(--indigo-dim)", margin: "0 -4px", padding: "2px 4px", borderRadius: 3 } as const;

/** Who plays what, when — one row per friend × 24 hourly cells.
 *  Default = NOW: today's cells fill in live as the collector polls (60s).
 *  Day picker browses the retained week day by day; ALL = hour-of-day total
 *  across the whole window. Cell hover = games played that hour (with split);
 *  NOW column = what each friend is playing at this very moment; click row =
 *  expand to the per-hour game timeline. */
export function WhoPlaysWhenPanel() {
  const [day, setDay] = useState<string>("today");
  const [open, setOpen] = useState<string | null>(null);
  const [minTotal, setMinTotal] = useState(0);
  // TEXT MODE: cells become density characters (·░▒▓█) — pure terminal rows
  const txt = useSyncExternalStore(subscribeTxt, getTextMode, () => false);
  // narrow viewports: drop the NOW column and shrink the name column so the
  // 24 cells keep readable width (inline grid template can't use media queries)
  const [narrow, setNarrow] = useState(() => (typeof window !== "undefined" ? window.matchMedia?.("(max-width: 700px)").matches ?? false : false));
  useEffect(() => {
    const mq = window.matchMedia?.("(max-width: 700px)");
    if (!mq) return;
    const on = (e: MediaQueryListEvent) => setNarrow(e.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  const live = day === "today";
  const m = usePoll<FriendHourlyMatrixResp>(`/api/friend-hourly-matrix?date=${day}`, live ? 60000 : 600000);
  const rows = useMemo(() => (m.data?.friends ?? []).filter((f) => f.total >= minTotal), [m.data, minTotal]);
  // quartile shading + window aggregates: memoized so opening a row / flipping
  // the day strip doesn't re-sort ~45×24 cells on every render. Thresholds come
  // from fmt.nonzeroQuartiles — the panels-side twin of kit <Heat/>'s shading.
  const { T, vmax, sumMin } = useMemo(() => {
    const cells = rows.flatMap((f) => f.hours);
    return { T: nonzeroQuartiles(cells), vmax: Math.max(1, ...cells), sumMin: rows.reduce((a, f) => a + f.total, 0) };
  }, [rows]);
  const nowH = live ? serverHour() : -1;
  const nowPlaying = Object.keys(m.data?.now ?? {}).length;
  const dateLabel = m.data?.mode === "day" ? m.data.date?.slice(5) ?? "" : "";
  const span = m.data
    ? m.data.mode === "day"
      ? `${dateLabel}${live ? " · live" : ""}`
      : `${m.data.from.slice(5, 10)} → ${m.data.to.slice(5, 10)} · Σ`
    : "";
  const histDays = (m.data?.days ?? []).filter((d) => d !== serverToday()).reverse();
  return (
    <Panel
      title="WHO PLAYS WHEN"
      sub={`// friend × hour · ${span}`}
      accent="mint"
      meta={
        <span>
          <span className="num dim" title={`data built ${m.data?.updated_at ?? "—"}`}>
            {m.data ? `${fmtClock(m.data.updated_at)} · ${ago(m.data.updated_at)}` : "—"}
          </span>
          <span className="tag mint">{live ? "60s" : "10m"}</span>
          <span className="seg">
            {[0, 30, 120].map((t) => (
              <button key={t} className={minTotal === t ? "on" : ""} onClick={() => setMinTotal(t)}>{t === 0 ? "all" : `≥${minutes(t)}`}</button>
            ))}
          </span>
        </span>
      }
    >
      {m.error && <Err error={m.error} />}
      {!m.data && !m.error && <Skeleton n={8} h={14} />}
      {/* day picker: NOW = today live · retained days (scrolls) · ALL = whole window */}
      <div className="daystrip">
        <div className="strip">
          <span className="seg">
            <button className={live ? "on" : ""} onClick={() => setDay("today")}>NOW</button>
            {histDays.map((d) => {
              const wd = utcWeekday(d);
              return (
                <button
                  key={d}
                  className={day === d ? "on" : ""}
                  style={day !== d && (wd === 0 || wd === 6) ? { color: "var(--violet)" } : undefined}
                  onClick={() => setDay(d)}
                >
                  {d.slice(5)}
                </button>
              );
            })}
            <button className={day === "all" ? "on" : ""} onClick={() => setDay("all")}>ALL</button>
          </span>
        </div>
        <span className="count dim">{m.data ? <span><b>{rows.length}</b>/{m.data.count}</span> : ""}</span>
      </div>
      {m.data && rows.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {heroNum(minutes(sumMin), "Σ playtime · window", "mint")}
          <span className="tag mint" style={{ marginLeft: "auto" }}>{nowPlaying} playing now</span>
        </div>
      )}
      {m.data && rows.length === 0 && (() => {
        // day just started / collector restarted: show who's live RIGHT NOW
        const nowNames = Object.values(m.data.now ?? {}).map((n) => n.game);
        return (
          <Empty>
            {m.data.mode === "day" && live
              ? nowNames.length > 0
                ? <>no polls yet {dateLabel} (day just started) · live: <span className="mint">{nowNames.slice(0, 4).join(" · ")}</span></>
                : <>no polls yet {dateLabel} — day just started, cells land with the next poll round</>
              : <>no playing polls {m.data.mode === "day" ? "on this day" : "in window"}</>}
          </Empty>
        );
      })()}
      {m.data && rows.length > 0 && (
        <div className="mx-scrollwrap">
          <div className="scroller" style={{ maxHeight: 430 }}>
            <div style={{ display: "grid", gridTemplateColumns: narrow ? "92px repeat(24, minmax(0, 1fr)) 30px 0" : "132px repeat(24, minmax(0, 1fr)) 34px 96px", gap: 2, alignItems: "center", fontSize: 9 }}>
              {/* header */}
              <span style={HDR_STICKY} />
              {Array.from({ length: 24 }, (_, h) => (
                <span key={h} className={`num${h === nowH ? " mx-now" : ""}`} style={{ ...HDR_STICKY, color: h === nowH ? "var(--mint)" : "var(--txt-4)", fontWeight: h === nowH ? 700 : 400, textAlign: "center" }}>{h % 3 === 0 ? HOUR_SHORT(h) : ""}</span>
              ))}
              <span className="num" style={{ ...HDR_STICKY, color: "var(--txt-4)", textAlign: "right" }}>min</span>
              {!narrow && <span className="num" style={{ ...HDR_STICKY, ...NOW_EDGE, color: nowPlaying ? "var(--mint)" : "var(--txt-4)", paddingLeft: 4 }}>NOW</span>}
              {rows.map((f) => (
                <FriendHourRow
                  key={f.steamid}
                  f={f}
                  T={T}
                  txt={txt}
                  open={open === f.steamid}
                  onToggle={() => setOpen(open === f.steamid ? null : f.steamid)}
                  dateLabel={dateLabel || "Σ"}
                  nowGame={narrow ? undefined : m.data?.now?.[f.steamid]}
                  narrow={narrow}
                />
              ))}
            </div>
          </div>
          {rows.length * 18 + 14 > 430 && <div className="fade-more" />}
          <div className="mx-breath" aria-hidden="true" />
        </div>
      )}
      {m.data && rows.length > 0 && (
        <div className="heat-legend" style={{ marginTop: 4 }}>
          <span>0</span>
          <i style={{ background: "rgba(61,220,151,0.15)" }} />
          <span className="num">{minutes(T[0])}</span>
          <i style={{ background: "rgba(61,220,151,0.4)" }} />
          <span className="num">{minutes(T[1])}</span>
          <i style={{ background: "rgba(61,220,151,0.7)" }} />
          <span className="num">{minutes(T[2])}</span>
          <i style={{ background: "var(--mint)" }} />
          <span className="num">{minutes(vmax)}</span>
          <span style={{ marginLeft: "auto" }}>hover cell = games that hour · NOW = playing this minute · click row = timeline</span>
        </div>
      )}
    </Panel>
  );
}

function FriendHourRow({ f, T, txt, open, onToggle, dateLabel, nowGame, narrow }: {
  f: FriendHourlyRow;
  T: number[];
  txt: boolean;
  open: boolean;
  onToggle: () => void;
  dateLabel: string;
  nowGame?: { game: string; ts: string };
  narrow?: boolean;
}) {
  const peak = f.hours.indexOf(Math.max(...f.hours));
  // game totals across all hours for the expanded view
  const gameTotals = useMemo(() => {
    const acc = new Map<string, number>();
    (f.gsets ?? []).forEach((gl, h) => { if (f.hours[h] > 0) gl.forEach((g) => acc.set(g.game, (acc.get(g.game) ?? 0) + g.minutes)); });
    return [...acc.entries()].sort((a, b) => b[1] - a[1]);
  }, [f]);
  return (
    <>
      <div
        className="row click"
        style={{ padding: "1px 2px", gap: 5, cursor: "pointer" }}
        onClick={onToggle}
        onMouseEnter={(e) => showTip(e, (
          <>
            <div className="dt-hd">{f.name} <span>{minutes(f.total)} total</span></div>
            {nowGame && <div className="dt-row"><span className="dt-game mint">now · {nowGame.game}</span></div>}
            <div className="dt-sub">click = per-hour game timeline</div>
          </>
        ), "mint")}
        onMouseLeave={hideTip}
      >
        {Avatar(f.avatar, f.name)}
        <span className={`ellip${open ? " mint" : ""}`} style={{ flex: 1, fontSize: 10.5, fontWeight: open ? 700 : 500 }}>{f.name}</span>
      </div>
      {f.hours.map((v, h) => {
        const q = v <= 0 ? 0 : v <= T[0] ? 1 : v <= T[1] ? 2 : v <= T[2] ? 3 : 4;
        const gl = f.gsets?.[h] ?? [];
        const gmax = Math.max(1, ...gl.map((g) => g.minutes));
        const hh2 = String((h + 1) % 24).padStart(2, "0");
        return (
          <span
            key={`${h}-${v}`}
            className="mx-cell"
            onMouseEnter={(e) => showTip(e, (
              <>
                <div className="dt-hd">{f.name} <span>{dateLabel} {HOUR_SHORT(h)}:00–{hh2}:00</span></div>
                {gl.length > 0 ? gl.map((g) => (
                  <div className="dt-row" key={g.game}>
                    <span className="dt-game">{g.game}</span>
                    <i className="dt-bar" style={{ width: tipBar(g.minutes, gmax) }} />
                    <b>{minutes(g.minutes)}</b>
                  </div>
                )) : (
                  <div className="dt-row dim"><span className="dt-game">no game recorded</span><b className="dim">{minutes(v)}</b></div>
                )}
              </>
            ), "mint")}
            onMouseLeave={hideTip}
            style={{
              ...CELL_BASE,
              fontWeight: txt ? 700 : v >= T[2] ? 700 : 400,
              background: txt ? "transparent" : q === 4 ? "var(--mint)" : MX_BG[q],
              color: txt
                ? q === 0 ? "var(--txt-4)" : q === 1 ? "var(--txt-3)" : q === 2 ? "var(--txt-2)" : q === 3 ? "var(--txt)" : "var(--txt-hi)"
                : q >= 3 ? "#06120c" : v > 0 ? "rgba(230,233,240,0.75)" : "transparent",
              outline: txt ? "none" : h === peak && v > 0 ? "1px solid rgba(245,185,66,0.6)" : "none",
              cursor: "default",
              animationDelay: txt || v <= 0 ? `${h * 0.12}s` : undefined,
            }}
          >
            {txt
              ? v <= 0 ? "·" : q === 1 ? "░" : q === 2 ? "▒" : q === 3 ? "▓" : "█"
              : v > 0 ? compactMin(v) : ""}
          </span>
        );
      })}
      <span className="num" style={{ fontSize: 9.5, textAlign: "right", color: v2c(f.total) }}>{compactMin(f.total)}</span>
      {!narrow && (
        <span
          style={{ fontSize: 8, color: nowGame ? "var(--mint)" : "var(--txt-4)", paddingLeft: 4, display: "inline-flex", alignItems: "center", gap: 3, minWidth: 0, ...NOW_EDGE }}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{f.name} · now</div>
              {nowGame
                ? <div className="dt-row"><span className="dt-game">{nowGame.game}</span><b>{ago(nowGame.ts)}</b></div>
                : <div className="dt-row dim"><span className="dt-game">not in game</span></div>}
            </>
          ), "mint")}
          onMouseLeave={hideTip}
        >
          {nowGame && <i className="live-dot pulse" style={{ width: 4, height: 4, flex: "none" }} />}
          <span className="ellip" style={{ flex: 1, minWidth: 0 }}>{nowGame ? nowGame.game : "—"}</span>
        </span>
      )}
      {open && (
        <div className="mx-expand" style={{ gridColumn: "1 / -1", padding: "4px 0 6px 20px", display: "grid", gap: 4 }}>
          {/* what they played, totals for the selected day / window */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px", fontSize: 10 }}>
            {gameTotals.slice(0, 8).map(([g, n]) => (
              <span key={g} style={{ display: "inline-flex", gap: 4, alignItems: "baseline", maxWidth: 190 }}>
                <span className="ellip mint">{g}</span>
                <span className="num dim" style={{ fontSize: 9.5 }}>{minutes(n)}</span>
              </span>
            ))}
            {gameTotals.length === 0 && <span className="dim" style={{ fontSize: 10 }}>no game names recorded</span>}
          </div>
          {/* per-hour timeline: hour -> games with minutes */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(225px, 1fr))", gap: "1px 14px", fontSize: 9.5 }}>
            {f.hours.map((v, h) => {
              if (v <= 0) return null;
              const gl = f.gsets?.[h] ?? [];
              return (
                <span key={h} style={{ display: "flex", gap: 5, alignItems: "baseline", minWidth: 0 }}>
                  <span className="num" style={{ color: h === peak ? "var(--amber)" : "var(--mint)", width: 32, flex: "none" }}>{HOUR_SHORT(h)}:00</span>
                  <span className="ellip" style={{ flex: 1, minWidth: 0, color: "var(--txt-2)" }}>
                    {gl.length > 0 ? gl.map((g) => `${g.game} ${minutes(g.minutes)}`).join(" · ") : minutes(v)}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

function v2c(total: number): string {
  return total >= 300 ? "var(--mint)" : total >= 60 ? "var(--txt-2)" : "var(--txt-3)";
}

export function MyHistoryPanel() {
  const d = usePoll<PlayDailyResp>("/api/play-daily?days=60", 300000, 8);
  const daily = d.data?.daily ?? [];
  const s = d.data?.summary;
  const today = daily.length ? daily.length - 1 : undefined;
  // once per render instead of four inline Math.max/slice(-30).reduce passes
  const maxDay = Math.max(...daily.map((x) => x.hours));
  const playedDays = daily.filter((x) => x.hours > 0).length;
  const games7 = daily.slice(-7).reduce((a, x) => a + x.games, 0);
  const total30 = daily.slice(-30).reduce((a, x) => a + x.hours, 0);
  return (
    <Panel
      title="MY PLAY"
      sub="// 60 days"
      accent="indigo"
      meta={
        <span>
          <span><b className="indigo">{s ? hours(s.avg_7d) : "—"}</b> 7d avg</span>
          <span><b className="ice">{s ? hours(s.avg_30d) : "—"}</b> 30d avg</span>
          <span><b className="mint">{s?.current_streak ?? "—"}</b> streak</span>
        </span>
      }
    >
      {d.error && <Err error={d.error} />}
      {!d.data && !d.error && <Skeleton n={4} h={30} />}
      {d.data && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {heroNum(
              s?.best_day ? hours(s.best_day.hours) : "—",
              "peak day",
              "indigo",
              s?.best_day ? `${s.best_day.d.slice(5)} · ${s.best_day.top_game ?? "—"}` : undefined,
            )}
            <span className="dim" style={{ fontSize: 10, marginLeft: "auto" }}>longest streak <b className="num" style={{ color: "var(--txt)" }}>{s?.longest_streak ?? "—"}d</b></span>
          </div>
          <div style={{ flex: 1, minHeight: 80 }}>
            <Spark
              values={daily.map((x) => x.hours)}
              height={96}
              today={today}
              weekend={(i) => { const wd = utcWeekday(daily[i].d); return wd === 0 || wd === 6; }}
              title={(i, v) => `${daily[i].d} · ${v.toFixed(1)}h · ${daily[i].games} games${daily[i].top_game ? ` · ${daily[i].top_game}` : ""}`}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--mono)", fontSize: 9, color: "var(--txt-3)" }}>
            <span>{daily[0]?.d.slice(5)}</span>
            <span style={{ display: "flex", gap: 10 }}>
              <span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: "var(--indigo)", marginRight: 4 }} />weekday</span>
              <span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: "var(--violet)", marginRight: 4 }} />weekend</span>
              <span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: "var(--mint)", marginRight: 4 }} />today</span>
            </span>
            <span>{daily[daily.length - 1]?.d.slice(5)}</span>
          </div>
          <div className="stat-row">
            <Stat v={playedDays} l="played days" />
            <Stat v={maxDay >= 10 ? hours(maxDay) : maxDay.toFixed(1)} l="max day" tone="amber" />
            <Stat v={games7} l="games 7d" tone="ice" />
            <Stat v={total30 >= 10 ? hours(total30) : total30.toFixed(1)} l="total 30d" tone="mint" />
          </div>
        </>
      )}
    </Panel>
  );
}

export function HourlyPanel() {
  const h = usePoll<HourlyResp>("/api/hourly", 300000);
  const vals = Array.from({ length: 24 }, (_, i) => h.data?.hourly_minutes[String(i).padStart(2, "0")] ?? 0);
  const total = vals.reduce((a, b) => a + b, 0);
  const peak = vals.indexOf(Math.max(...vals));
  const night = vals.slice(0, 6).reduce((a, b) => a + b, 0);
  return (
    <Panel
      title="MY HOURS"
      sub="// 24h distribution"
      accent="violet"
      meta={<span><b className="amber">{minutes(total)}</b> total</span>}
    >
      {h.error && <Err error={h.error} />}
      {!h.data && !h.error && <Skeleton n={3} h={40} />}
      {h.data && (
        <>
          {heroNum(`${HOUR_SHORT(peak)}:00`, "peak hour", "violet")}
          <HourCols values={vals} height={64} fmtTip={(hh, v) => `${HOUR_SHORT(hh)}:00 · ${minutes(v)}`} />
          <div style={{ display: "flex", gap: 10, fontSize: 9.5, color: "var(--txt-3)", marginTop: 2 }}>
            <span><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: "var(--violet)", marginRight: 3 }} />00–06 <b className="num" style={{ color: "var(--txt-2)" }}>{total ? Math.round((night / total) * 100) : 0}%</b></span>
            <span><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: "var(--amber)", marginRight: 3 }} />06–12</span>
            <span><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: "var(--ice)", marginRight: 3 }} />12–18</span>
            <span><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: "var(--mint)", marginRight: 3 }} />18–24</span>
          </div>
        </>
      )}
    </Panel>
  );
}

export function WeekdayPanel() {
  const r = usePoll<PlayRhythmResp>("/api/play-rhythm", 600000);
  const rows = useMemo(() => {
    // wd: 0=Sun..6=Sat -> sort Mon first
    return [...(r.data?.weekday ?? [])].sort((a, b) => ((a.wd + 6) % 7) - ((b.wd + 6) % 7));
  }, [r.data]);
  const best = rows.length ? rows.reduce((a, b) => (b.avg_h > a.avg_h ? b : a)) : null;
  return (
    <Panel title="WEEKDAY" sub="// rhythm" accent="amber" meta={<span>avg h / day</span>}>
      {r.error && <Err error={r.error} />}
      {!r.data && !r.error && <Skeleton n={7} />}
      {r.data && best && (
        <>
          {heroNum(`${best.avg_h}h`, `top · 周${WD_LABELS[best.wd]}`, "amber", `${best.played_days}/${best.days} days played`)}
          <div style={{ height: 2 }} />
        </>
      )}
      {r.data && (
        <HBars
          rows={rows.map((x) => ({
            key: String(x.wd),
            label: `周${WD_LABELS[x.wd]}`,
            value: x.avg_h,
            right: `${x.avg_h}h`,
            sub: `${x.played_days}/${x.days} days · max ${x.max_h}h`,
            color: x.wd === 0 || x.wd === 6 ? "violet" : x.wd === 5 ? "amber" : "ice",
          }))}
        />
      )}
    </Panel>
  );
}

export function FriendHeatPanel() {
  const h = usePoll<FriendHeatResp>("/api/friend-heat", 120000, 8);
  const [view, setView] = useState<"grid" | "ascii">("grid");
  // TEXT MODE: the heat grid IS the ascii art — force the char rendering
  const txt = useSyncExternalStore(subscribeTxt, getTextMode, () => false);
  const shown = txt ? "ascii" : view;
  const grid = useMemo(() => h.data?.grid ?? [], [h.data]);
  const flat = useMemo(() => grid.flat(), [grid]);
  const total = flat.reduce((a, b) => a + b, 0);
  let peak = { wd: 0, h: 0, v: 0 };
  grid.forEach((row, wd) => row.forEach((v, hh) => { if (v > peak.v) peak = { wd, h: hh, v }; }));
  const curve = Array.from({ length: 24 }, (_, i) => h.data?.curve[String(i).padStart(2, "0")] ?? 0);
  // case #103: dither/ascii rendering of the heat grid — density chars by quartile
  const asciiArt = useMemo(() => {
    if (!grid.length) return "";
    const [t1, t2, t3] = nonzeroQuartiles(flat);
    return grid
      .map((row) => [...row].map((v) => (v <= 0 ? "·" : v <= t1 ? "░" : v <= t2 ? "▒" : v <= t3 ? "▓" : "█")).join(""))
      .join("\n");
  }, [grid, flat]);
  return (
    <Panel
      title="FRIEND HEAT"
      sub="// 7×24 · 120d polls"
      accent="violet"
      meta={
        <span>
          {!txt && (
            <span className="seg">
              <button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")}>grid</button>
              <button className={view === "ascii" ? "on" : ""} onClick={() => setView("ascii")}>ascii</button>
            </span>
          )}
          <span>total <b className="num">{total.toLocaleString()}</b> · peak <b className="amber">周{WD_LABELS[peak.wd]} {HOUR_SHORT(peak.h)}:00</b></span>
        </span>
      }
    >
      {h.error && <Err error={h.error} />}
      {!h.data && !h.error && <Skeleton n={6} h={18} />}
      {h.data && (
        <>
          {shown === "ascii" ? (
            <pre
              className="heat-ascii"
              title={`peak 周${WD_LABELS[peak.wd]} ${HOUR_SHORT(peak.h)}:00 · ${peak.v} polls`}
            >{asciiArt}</pre>
          ) : (
            <Heat grid={grid} cellTitle={(wd, hh, v) => `周${WD_LABELS[wd]} ${HOUR_SHORT(hh)}:00 · ${v} polls`} />
          )}
          <div style={{ marginTop: 6 }}>
            <div style={{ ...SECT, marginBottom: 2 }}>playing now · last 24h curve</div>
            <HourCols values={curve} height={44} fmtTip={(hh, v) => `${HOUR_SHORT(hh)}:00 · ${v} friends in game`} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <div style={{ ...SECT, marginBottom: 3 }}>week top games</div>
              {(h.data.week ?? []).slice(0, 5).map((w, i) => (
                <div key={w.name} className="row" style={{ padding: "1px 0" }}>
                  <span className="num dim" style={{ width: 12, color: i < 3 ? "var(--amber)" : undefined, fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</span>
                  <span className="ellip" style={{ flex: 1, fontSize: 10.5 }}>{w.name}</span>
                  <span className="num" style={{ fontSize: 10 }}>{w.poll_hours}h</span>
                </div>
              ))}
            </div>
            <div>
              <div style={{ ...SECT, marginBottom: 3 }}>night owls · 00–06</div>
              <NightOwlMini />
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}

function NightOwlMini() {
  const o = usePoll<NightOwlsResp>("/api/night-owls", 600000);
  return (
    <>
      {(o.data?.night_owls ?? []).slice(0, 5).map((x, i) => (
        <div key={x.name} className="row" style={{ padding: "1px 0" }}>
          <span className="num dim" style={{ width: 12, color: i < 3 ? "var(--amber)" : undefined, fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</span>
          <span className="ellip" style={{ flex: 1, fontSize: 10.5 }}>{x.name}</span>
          <span className="num amber" style={{ fontSize: 10 }}>{x.night_hours}h</span>
        </div>
      ))}
    </>
  );
}

export function PresenceDailyPanel() {
  const p = usePoll<PresenceDailyResp>("/api/presence-daily?days=30", 300000);
  const rows = (p.data?.daily ?? []).slice(-14);
  // once per render; "—" discipline kept for empty windows (no /0)
  const activeSum = rows.reduce((a, r) => a + r.friends_active, 0);
  const avgActive = activeSum ? Math.round(activeSum / rows.length) : "—";
  return (
    <Panel title="FRIEND PRESENCE" sub="// 14d online hours" accent="ice" meta={<span><b>{rows.length}</b>d window</span>}>
      {p.error && <Err error={p.error} />}
      {!p.data && !p.error && <Skeleton n={4} h={30} />}
      {p.data && (
        <>
          {heroNum(avgActive, "avg active / day", "ice")}
          <Spark values={rows.map((r) => r.online_hours)} height={52} color="ice" title={(i) => `${rows[i].d} · ${rows[i].online_hours}h online · ${rows[i].friends_active} friends`} />
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--mono)", fontSize: 9, color: "var(--txt-3)" }}>
            <span>{rows[0]?.d.slice(5)}</span>
            <span>{rows[rows.length - 1]?.d.slice(5)}</span>
          </div>
          <HBars rows={rows.slice(-7).reverse().map((r) => ({ key: r.d, label: r.d.slice(5), value: r.online_hours, right: `${r.online_hours}h`, sub: `${r.friends_active} friends`, color: "ice" }))} />
        </>
      )}
    </Panel>
  );
}

export function PollStreamPanel({ limit = 14 }: { limit?: number }) {
  const self = usePoll<PollsResp>(`/api/polls?limit=${limit * 2}`, 30000);
  const fr = usePoll<FriendPollsResp>(`/api/friend-polls?limit=${limit * 3}`, 30000);
  const events = useMemo(() => {
    const a = (self.data?.polls ?? []).filter((p) => p.gameextrainfo).map((p) => ({ ts: p.timestamp, who: "ME", me: true, game: p.gameextrainfo }));
    const b = (fr.data?.friend_polls ?? []).filter((p) => p.gameextrainfo).map((p) => ({ ts: p.timestamp, who: p.personaname, me: false, game: p.gameextrainfo }));
    return [...a, ...b].sort((x, y) => (y.ts > x.ts ? 1 : -1)).slice(0, limit);
  }, [self.data, fr.data, limit]);
  const streamErr = self.error || fr.error;
  // paper drops when I start playing (symmetry with the friends side, case #046)
  const lastMePlay = useRef<string | null>(null);
  useEffect(() => {
    const me = events.find((e) => e.me);
    if (!me) return;
    if (lastMePlay.current === null) {
      lastMePlay.current = me.ts; // first observation: don't celebrate history
      return;
    }
    if (me.ts > lastMePlay.current) {
      lastMePlay.current = me.ts;
      const r = document.querySelector<HTMLElement>('[data-title="POLL STREAM"]')?.getBoundingClientRect();
      burstConfetti(r ? r.left + 60 : 140, r ? Math.max(50, r.top + 20) : 140, 18);
    }
  }, [events]);
  return (
    <Panel title="POLL STREAM" sub="// game events" accent="mint" meta={<span className="tag mint">30s</span>}>
      {streamErr && <Err error={streamErr} />}
      {events.length === 0 && !self.data && !fr.data && <Skeleton n={5} />}
      {events.length === 0 && (self.data || fr.data) && <Empty>no game events yet</Empty>}
      {events.map((e) => (
        <div
          className="row stream-row"
          key={`${e.ts}-${e.who}`}
          style={{ ...(e.me ? ME_ROW : undefined), ...ROW_T }}
          onMouseEnter={(e2) => showTip(e2, (
            <>
              <div className="dt-hd">{e.me ? "ME" : e.who} <span>{fmtClock(e.ts)} · {ago(e.ts)} ago</span></div>
              <div className="dt-row"><span className="dt-game">{e.game}</span></div>
            </>
          ), e.me ? "indigo" : "mint")}
          onMouseLeave={hideTip}
        >
          <span className="num dim" style={{ fontSize: 10, width: 36 }}>{fmtClock(e.ts)}</span>
          <span className={`ellip${e.me ? " indigo" : ""}`} style={{ width: 78, fontWeight: e.me ? 700 : 500, fontSize: 10.5 }}>{e.me ? "★ ME" : e.who}</span>
          <span className="ellip mint" style={{ flex: 1, fontFamily: "var(--mono)", fontSize: 10 }}>{e.game}</span>
        </div>
      ))}
    </Panel>
  );
}
