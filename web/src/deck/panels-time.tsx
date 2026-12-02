import { useMemo } from "react";
import {
  fmtClock,
  usePoll,
  type FriendHeatResp,
  type FriendPollsResp,
  type HourlyResp,
  type NightOwlsResp,
  type PlayDailyResp,
  type PlayRhythmResp,
  type PollsResp,
  type PresenceDailyResp,
} from "../app/api";
import { Panel, Spark, HourCols, Heat, HBars, Stat, Skeleton, Empty, Err } from "./kit";
import { hours, minutes, WD_LABELS } from "./fmt";

/* ------------------------------------------------------------------ *
 * Group 2 — time + heat
 * ------------------------------------------------------------------ */

export function MyHistoryPanel() {
  const d = usePoll<PlayDailyResp>("/api/play-daily?days=60", 300000);
  const daily = d.data?.daily ?? [];
  const s = d.data?.summary;
  const today = daily.length ? daily.length - 1 : undefined;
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
          <div style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "2px 0" }}>
            <span className="big num">{s?.best_day ? hours(s.best_day.hours) : "—"}</span>
            <span className="dim" style={{ fontSize: 10 }}>peak {s?.best_day?.d.slice(5)} · {s?.best_day?.top_game}</span>
            <span className="dim" style={{ fontSize: 10, marginLeft: "auto" }}>longest streak <b className="num" style={{ color: "var(--txt)" }}>{s?.longest_streak ?? "—"}d</b></span>
          </div>
          <div style={{ flex: 1, minHeight: 80 }}>
            <Spark
              values={daily.map((x) => x.hours)}
              height={96}
              today={today}
              weekend={(i) => { const wd = new Date(daily[i].d + "T00:00:00Z").getUTCDay(); return wd === 0 || wd === 6; }}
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
            <Stat v={daily.filter((x) => x.hours > 0).length} l="played days" />
            <Stat v={Math.max(...daily.map((x) => x.hours), 0) >= 10 ? hours(Math.max(...daily.map((x) => x.hours))) : `${Math.max(...daily.map((x) => x.hours)).toFixed(1)}`} l="max day" tone="amber" />
            <Stat v={daily.slice(-7).reduce((a, x) => a + x.games, 0)} l="games 7d" tone="ice" />
            <Stat v={daily.slice(-30).reduce((a, x) => a + x.hours, 0) >= 10 ? hours(daily.slice(-30).reduce((a, x) => a + x.hours, 0)) : daily.slice(-30).reduce((a, x) => a + x.hours, 0).toFixed(1)} l="total 30d" tone="mint" />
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
      meta={<span><b className="amber">{String(peak).padStart(2, "0")}:00</b> peak</span>}
    >
      {h.error && <Err error={h.error} />}
      {!h.data && !h.error && <Skeleton n={3} h={40} />}
      {h.data && (
        <>
          <HourCols values={vals} height={64} fmtTip={(hh, v) => `${String(hh).padStart(2, "0")}:00 · ${minutes(v)}`} />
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
  return (
    <Panel title="WEEKDAY" sub="// rhythm" accent="amber" meta={<span>avg h / day</span>}>
      {r.error && <Err error={r.error} />}
      {!r.data && !r.error && <Skeleton n={7} />}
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
  const h = usePoll<FriendHeatResp>("/api/friend-heat", 120000);
  const grid = h.data?.grid ?? [];
  const flat = grid.flat();
  const total = flat.reduce((a, b) => a + b, 0);
  let peak = { wd: 0, h: 0, v: 0 };
  grid.forEach((row, wd) => row.forEach((v, hh) => { if (v > peak.v) peak = { wd, h: hh, v }; }));
  const curve = Array.from({ length: 24 }, (_, i) => h.data?.curve[String(i).padStart(2, "0")] ?? 0);
  return (
    <Panel
      title="FRIEND HEAT"
      sub="// 7×24 · 120d polls"
      accent="violet"
     
      meta={<span>total <b className="num">{total.toLocaleString()}</b> · peak <b className="amber">周{WD_LABELS[peak.wd]} {String(peak.h).padStart(2, "0")}:00</b></span>}
    >
      {h.error && <Err error={h.error} />}
      {!h.data && !h.error && <Skeleton n={6} h={18} />}
      {h.data && (
        <>
          <Heat grid={grid} cellTitle={(wd, hh, v) => `周${WD_LABELS[wd]} ${String(hh).padStart(2, "0")}:00 · ${v} polls`} />
          <div style={{ marginTop: 6 }}>
            <div className="dim" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 2 }}>playing now · last 24h curve</div>
            <HourCols values={curve} height={44} fmtTip={(hh, v) => `${String(hh).padStart(2, "0")}:00 · ${v} friends in game`} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <div className="dim" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 3 }}>week top games</div>
              {(h.data.week ?? []).slice(0, 5).map((w, i) => (
                <div key={w.name} className="row" style={{ padding: "1px 0" }}>
                  <span className="num dim" style={{ width: 12 }}>{i + 1}</span>
                  <span className="ellip" style={{ flex: 1, fontSize: 10.5 }}>{w.name}</span>
                  <span className="num" style={{ fontSize: 10 }}>{w.poll_hours}h</span>
                </div>
              ))}
            </div>
            <div>
              <div className="dim" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 3 }}>night owls · 00–06</div>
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
          <span className="num dim" style={{ width: 12 }}>{i + 1}</span>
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
  return (
    <Panel title="FRIEND PRESENCE" sub="// 14d online hours" accent="ice" meta={<span><b>{rows.reduce((a, r) => a + r.friends_active, 0) ? Math.round(rows.reduce((a, r) => a + r.friends_active, 0) / rows.length) : "—"}</b> avg active/day</span>}>
      {p.error && <Err error={p.error} />}
      {!p.data && !p.error && <Skeleton n={4} h={30} />}
      {p.data && (
        <Spark values={rows.map((r) => r.online_hours)} height={52} color="ice" title={(i) => `${rows[i].d} · ${rows[i].online_hours}h online · ${rows[i].friends_active} friends`} />
      )}
      {p.data && (
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "var(--mono)", fontSize: 9, color: "var(--txt-3)" }}>
          <span>{rows[0]?.d.slice(5)}</span>
          <span>{rows[rows.length - 1]?.d.slice(5)}</span>
        </div>
      )}
      {p.data && (
        <HBars rows={rows.slice(-7).reverse().map((r) => ({ key: r.d, label: r.d.slice(5), value: r.online_hours, right: `${r.online_hours}h`, sub: `${r.friends_active} friends`, color: "ice" }))} />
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
  return (
    <Panel title="POLL STREAM" sub="// game events" accent="mint" meta={<span className="tag mint">30s</span>}>
      {(self.error || fr.error) && <Err error={(self.error || fr.error) as string} />}
      {events.length === 0 && !self.data && !fr.data && <Skeleton n={5} />}
      {events.length === 0 && (self.data || fr.data) && <Empty>no game events yet</Empty>}
      {events.map((e, i) => (
        <div className="row" key={i} style={e.me ? { background: "var(--indigo-dim)", margin: "0 -4px", padding: "2px 4px", borderRadius: 3 } : undefined}>
          <span className="num dim" style={{ fontSize: 10, width: 36 }}>{fmtClock(e.ts)}</span>
          <span className={`ellip${e.me ? " indigo" : ""}`} style={{ width: 78, fontWeight: e.me ? 700 : 500, fontSize: 10.5 }}>{e.me ? "★ ME" : e.who}</span>
          <span className="ellip mint" style={{ flex: 1, fontFamily: "var(--mono)", fontSize: 10 }}>{e.game}</span>
        </div>
      ))}
    </Panel>
  );
}
