import { useEffect, useMemo, useRef, useState } from "react";
import { usePoll, fmtClock, type FriendDayResp, type FriendRow, type FriendsResp, type MeResp, type PresenceTodayResp, type StatusResp } from "../app/api";
import { Panel, Stat, Skeleton, Empty, Err, Avatar, AsciiImg } from "./kit";
import { hours, minutes, ago, showTip, hideTip, tipBar, heroNum, ROW_T, burstConfetti } from "./fmt";
import type { ReactNode } from "react";

/* ------------------------------------------------------------------ *
 * Group 1 — identity + live presence
 * ------------------------------------------------------------------ */

type PresenceState = "playing" | "online" | "away" | "snooze" | "offline";

function stateOf(f: { personastate: number; gameextrainfo: string }): PresenceState {
  if (f.gameextrainfo) return "playing";
  if (f.personastate === 1) return "online";
  if (f.personastate === 3) return "away";
  if (f.personastate === 4) return "snooze";
  return "offline";
}

const STATE_LABEL: Record<PresenceState, string> = { playing: "in game", online: "online", away: "away", snooze: "snooze", offline: "offline" };

const TIP_ACCENT: Partial<Record<PresenceState, "mint" | "ice" | "amber" | "violet">> = { playing: "mint", online: "ice", away: "amber", snooze: "violet" };

/** "Xh ago" from a unix lastlogoff stamp — null when unknown (never fabricated). */
function lastSeenAgo(f: FriendRow): string | null {
  return f.lastlogoff ? `${ago(new Date(f.lastlogoff * 1000).toISOString())} ago` : null;
}

/* Hover card for a friends-now row. Playing/online/away/snooze get a state-accented
 * card; offline gets a plain card (accent omitted) only when lastlogoff is known —
 * never fabricated, everything comes off the row itself. */
function friendTip(f: FriendRow, s: PresenceState, maxGC: number): { node: ReactNode; accent?: string } | null {
  const lastSeen = s === "offline" ? lastSeenAgo(f) : null;
  const sweep = f.total_minutes != null && f.total_minutes > 0 ? hours(f.total_minutes / 60) : null;
  if (s === "offline" && !lastSeen) return null;
  return {
    accent: TIP_ACCENT[s],
    node: (
      <>
        <div className="dt-hd">{f.personaname} <span>{STATE_LABEL[s]}</span></div>
        {s === "playing" && <div className="dt-row"><span className="dt-game">{f.gameextrainfo}</span></div>}
        <div className="dt-row">
          <span className="dt-game">library</span>
          {f.game_count ? <i className="dt-bar" style={{ width: Math.max(4, Math.min(46, Math.round(4 + (f.game_count / maxGC) * 42))) }} /> : null}
          <b>{f.game_count != null ? f.game_count.toLocaleString() : "—"}</b>
        </div>
        {sweep && <div className="dt-row dim"><span className="dt-game">sweep playtime · {sweep}</span></div>}
        {lastSeen && <div className="dt-sub">last logoff · {lastSeen}</div>}
      </>
    ),
  };
}

export function MePanel({ dash }: { dash: { player?: { avatarfull?: string; personaname?: string; level?: number } } | null }) {
  const me = usePoll<MeResp>("/api/me", 20000, 9);
  const status = usePoll<StatusResp>("/api/status", 20000, 10);
  const p = me.data;
  const pres = p?.latest_presence;
  const st = pres?.gameextrainfo ? "playing" : pres && pres.personastate > 0 ? "online" : "offline";
  const col = status.data?.collector;
  const player = dash?.player;
  return (
    <Panel title="ME" sub="// identity" accent="indigo" meta={<span>{pres ? <span className="num">{ago(pres.timestamp)}</span> : "…"}</span>}>
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        {Avatar(player?.avatarfull, player?.personaname ?? "ME", true)}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: 6 }}>
            <span className="ellip" style={{ color: "var(--txt-hi, #fff)" }}>{player?.personaname || "—"}</span>
            {player?.level ? <span className="tag amber">LV {player.level}</span> : null}
          </div>
          <div className={`state ${st}`} style={{ marginTop: 3 }}>
            <span className={`live-dot${st === "offline" ? " off" : " pulse"}`} />
            {pres?.gameextrainfo ? <span className="ellip" style={{ fontFamily: "var(--mono)" }}>{pres.gameextrainfo}</span> : STATE_LABEL[st]}
          </div>
        </div>
      </div>
      {heroNum(p ? hours(p.total_hours) : "—", "total playtime", "mint", p ? `${p.library_games} games owned` : undefined)}
      <div className="stat-row">
        <Stat v={p ? p.library_games : "—"} l="library" />
        <Stat v={p ? hours(p.two_week_hours) : "—"} l="2 weeks" tone="ice" />
        <Stat v={col ? `${(col.steam_calls_total / 1000).toFixed(1)}k` : "—"} l="api calls" />
      </div>
      <div className="kv" style={{ marginTop: 4, paddingTop: 6, borderTop: "1px solid var(--line)" }}>
        <span>uptime</span>
        <b className="ice">{col ? fmtUp(col.uptime_seconds) : "—"}</b>
        <span>ticks</span>
        <b>{col?.ticks ?? "—"}</b>
        <span>errors</span>
        <b className={col?.errors ? "coral" : ""}>{col?.errors ?? "—"}</b>
        <span>db</span>
        <b>{status.data?.db_bytes ? `${(status.data.db_bytes / 1048576).toFixed(1)} MB` : "—"}</b>
      </div>
    </Panel>
  );
}

function fmtUp(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export function FriendsNowPanel({ onPick }: { onPick: (id: string) => void }) {
  const friends = usePoll<FriendsResp>("/api/friends", 45000, 10);
  const [mode, setMode] = useState<"all" | "active">("active");
  const rows = useMemo(() => {
    const list = [...(friends.data?.friends ?? [])];
    const rank = (f: (typeof list)[number]) => { const s = stateOf(f); return s === "playing" ? 0 : s === "online" ? 1 : s === "away" ? 2 : s === "snooze" ? 3 : 4; };
    list.sort((a, b) => rank(a) - rank(b) || (b.game_count ?? 0) - (a.game_count ?? 0));
    return mode === "active" ? list.filter((f) => stateOf(f) !== "offline") : list;
  }, [friends.data, mode]);
  const counts: Record<PresenceState, number> = { playing: 0, online: 0, away: 0, snooze: 0, offline: 0 };
  (friends.data?.friends ?? []).forEach((f) => { counts[stateOf(f)]++; });
  const maxGC = Math.max(...rows.map((f) => f.game_count ?? 0), 1);
  // paper drops (case #046): celebrate the moment a friend STARTS playing
  const prevPlaying = useRef<Set<string>>(new Set());
  useEffect(() => {
    const nowPlaying = new Set(
      (friends.data?.friends ?? []).filter((f) => f.gameextrainfo).map((f) => f.steamid),
    );
    let born = 0;
    nowPlaying.forEach((id) => {
      if (!prevPlaying.current.has(id) && born < 3) {
        born++;
        const el = document.querySelector<HTMLElement>(`[data-sid="${id}"]`);
        const r = el?.getBoundingClientRect();
        burstConfetti(r ? r.left + 30 : 120, r ? Math.max(40, r.top) : 120, 14);
      }
    });
    prevPlaying.current = nowPlaying;
  }, [friends.data]);
  if (friends.error) return <Panel title="FRIENDS" sub="// now" accent="violet"><Err error={friends.error} /></Panel>;
  return (
    <Panel
      title="FRIENDS"
      sub="// now"
      accent="violet"
      scroll
      meta={
        <>
          <span><b className="mint">{counts.playing}</b> play</span>
          <span><b className="ice">{counts.online}</b> on</span>
          <span><b>{counts.offline}</b> off</span>
          <span className="seg">
            <button className={mode === "active" ? "on" : ""} onClick={() => setMode("active")}>active</button>
            <button className={mode === "all" ? "on" : ""} onClick={() => setMode("all")}>all {friends.data?.count ?? ""}</button>
          </span>
        </>
      }
    >
      {!friends.data && <Skeleton n={8} />}
      {friends.data && rows.length === 0 && <Empty>nobody in this view</Empty>}
      {rows.map((f) => {
        const s = stateOf(f);
        const tip = friendTip(f, s, maxGC);
        const subColor = s === "playing" || s === "offline" ? undefined : s === "online" ? "var(--ice)" : s === "away" ? "var(--amber)" : "var(--violet)";
        return (
          <div
            className="row click"
            key={f.steamid}
            data-sid={f.steamid}
            onClick={() => onPick(f.steamid)}
            style={{ ...ROW_T, padding: "3px 2px", ...(s === "playing" ? { background: "var(--mint-dim)", boxShadow: "inset 2px 0 0 var(--mint)" } : {}) }}
            onMouseEnter={tip ? (e) => showTip(e, tip.node, tip.accent) : undefined}
            onMouseLeave={tip ? hideTip : undefined}
          >
            <span className="av-wrap">
              {Avatar(f.avatarfull, f.personaname)}
              {f.avatarfull && <AsciiImg src={f.avatarfull} cols={12} rows={6} className="a-ascii" />}
            </span>
            <div className="who">
              <b className="ellip">{f.personaname}</b>
              <span className="ellip" style={{ color: subColor }}>
                {s === "playing" ? f.gameextrainfo : s === "offline" ? (lastSeenAgo(f) ?? "offline") : STATE_LABEL[s]}
              </span>
            </div>
            <span className={`state ${s}`}><span className={`live-dot${s === "offline" ? " idle" : s === "playing" ? " pulse" : ""}`} /></span>
            <span className="num dim" style={{ fontSize: 10, width: 34, textAlign: "right" }}>{f.game_count ?? "—"}</span>
          </div>
        );
      })}
    </Panel>
  );
}

export function FriendDayPanel() {
  const fd = usePoll<FriendDayResp>("/api/friend-day", 120000);
  const rows = useMemo(() => [...(fd.data?.sessions ?? [])].sort((a, b) => b.minutes - a.minutes).slice(0, 14), [fd.data]);
  const maxMin = Math.max(rows[0]?.minutes ?? 0, 1);
  return (
    <Panel title="FRIEND DAY" sub="// who played what today" accent="violet" meta={<span>{fd.data?.date?.slice(5) ?? ""}</span>}>
      {fd.error && <Err error={fd.error} />}
      {!fd.data && !fd.error && <Skeleton n={5} />}
      {rows.length === 0 && fd.data && <Empty>no sessions today</Empty>}
      <table className="tbl">
        <thead><tr><th>who</th><th>game</th><th className="r">span</th><th className="r">min</th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr
              key={`${s.name}-${s.first_seen}`}
              style={ROW_T}
              onMouseEnter={(e) => showTip(e, (
                <>
                  <div className="dt-hd">{s.name} <span>{fmtClock(s.first_seen)}–{fmtClock(s.last_seen)}</span></div>
                  <div className="dt-row"><span className="dt-game">{s.game || "—"}</span><i className="dt-bar" style={{ width: tipBar(s.minutes, maxMin) }} /><b>{s.minutes}m</b></div>
                  <div className="dt-row dim"><span className="dt-game">{s.polls} polls</span></div>
                </>
              ), "mint")}
              onMouseLeave={hideTip}
            >
              <td className="ellip" style={{ maxWidth: 96 }}>{s.name}</td>
              <td className="ellip mint" style={{ maxWidth: 120, fontFamily: "var(--mono)", fontSize: 10 }}>{s.game}</td>
              <td className="r num dim" style={{ fontSize: 10 }}>{s.first_seen.slice(11, 16)}–{s.last_seen.slice(11, 16)}</td>
              <td className="r num">{minutes(s.minutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export function PresenceTodayPanel() {
  const t = usePoll<PresenceTodayResp>("/api/presence-today", 120000);
  const rows = t.data?.today ?? [];
  const max = Math.max(...rows.map((r) => r.minutes), 1);
  return (
    <Panel title="PRESENCE" sub="// today leaders" accent="ice" meta={<span><b>{t.data?.count ?? "—"}</b> seen</span>}>
      {t.error && <Err error={t.error} />}
      {!t.data && !t.error && <Skeleton n={6} />}
      {t.data && rows.length === 0 && <Empty>no presence recorded today</Empty>}
      {rows.slice(0, 10).map((r, i) => (
        <div
          className="row"
          key={r.name}
          style={ROW_T}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{r.name} <span>#{i + 1} today</span></div>
              {r.game
                ? <div className="dt-row"><span className="dt-game">{r.game}</span><i className="dt-bar" style={{ width: tipBar(r.minutes, max) }} /><b>{r.minutes}m</b></div>
                : <div className="dt-row dim"><span className="dt-game">no game</span><b>{r.minutes}m</b></div>}
            </>
          ), "ice")}
          onMouseLeave={hideTip}
        >
          <span className="num dim" style={{ width: 14, color: i < 3 ? "var(--amber)" : undefined, fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</span>
          {Avatar(r.avatar, r.name)}
          <div className="who">
            <b className="ellip">{r.name}</b>
            <span className={`ellip${r.game ? " mint" : ""}`}>{r.game || "online · no game"}</span>
          </div>
          <div className="track" style={{ flex: 1 }}><i className="ice" style={{ width: `${(r.minutes / max) * 100}%` }} /></div>
          <span className="num" style={{ fontSize: 10, width: 40, textAlign: "right" }}>{minutes(r.minutes)}</span>
        </div>
      ))}
    </Panel>
  );
}
