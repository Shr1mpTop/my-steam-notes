import { useEffect, useMemo, useState } from "react";
import { usePoll, fmtClock, type FriendDayResp, type FriendRow, type FriendsResp, type MeResp, type PresenceTodayResp, type StatusResp } from "../app/api";
import { Panel, Stat, Skeleton, Empty, Err , Avatar } from "./kit";
import { hours, minutes, ago, dateStr, showTip, hideTip } from "./fmt";
import type { ReactNode } from "react";

/* ------------------------------------------------------------------ *
 * Group 1 — identity + live presence
 * ------------------------------------------------------------------ */

function stateOf(f: { personastate: number; gameextrainfo: string }): "playing" | "online" | "offline" | "away" | "snooze" {
  if (f.gameextrainfo) return "playing";
  if (f.personastate === 1) return "online";
  if (f.personastate === 3) return "away";
  if (f.personastate === 4) return "snooze";
  return "offline";
}

const STATE_LABEL: Record<string, string> = { playing: "in game", online: "online", away: "away", snooze: "snooze", offline: "offline" };

const TIP_ACCENT: Record<string, "mint" | "ice" | "amber" | "violet"> = { playing: "mint", online: "ice", away: "amber", snooze: "violet" };

/* Hover card for a friends-now row. Playing/online/away/snooze get a state-accented
 * card; offline gets a plain card (accent omitted) only when lastlogoff is known —
 * never fabricated, everything comes off the row itself. */
function friendTip(f: FriendRow, s: string, maxGC: number): { node: ReactNode; accent?: string } | null {
  const lastSeen = s === "offline" && f.lastlogoff ? `${ago(new Date(f.lastlogoff * 1000).toISOString())} ago` : null;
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
      <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
        {Avatar(player?.avatarfull, player?.personaname ?? "ME", true)}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
            <span className="ellip">{player?.personaname || "—"}</span>
            {player?.level && <span className="tag amber">LV {player.level}</span>}
          </div>
          <div className={`state ${st}`} style={{ marginTop: 2 }}>
            <span className={`live-dot${st === "offline" ? " off" : " pulse"}`} />
            {pres?.gameextrainfo ? <span className="ellip" style={{ fontFamily: "var(--mono)" }}>{pres.gameextrainfo}</span> : STATE_LABEL[st]}
          </div>
        </div>
      </div>
      <div className="stat-row">
        <Stat v={p ? p.library_games : "—"} l="library" />
        <Stat v={p ? hours(p.total_hours) : "—"} l="total" tone="mint" />
        <Stat v={p ? hours(p.two_week_hours) : "—"} l="2 weeks" tone="ice" />
        <Stat v={col ? `${(col.steam_calls_total / 1000).toFixed(1)}k` : "—"} l="api calls" />
      </div>
      <div className="kv" style={{ marginTop: 2 }}>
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
  const counts = { playing: 0, online: 0, away: 0, offline: 0 } as Record<string, number>;
  (friends.data?.friends ?? []).forEach((f) => { counts[stateOf(f)]++; });
  const maxGC = Math.max(...rows.map((f) => f.game_count ?? 0), 1);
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
      {rows.map((f) => {
        const s = stateOf(f);
        const tip = friendTip(f, s, maxGC);
        return (
          <div
            className="row click"
            key={f.steamid}
            onClick={() => onPick(f.steamid)}
            style={{ transition: "background 0.12s", ...(s === "playing" ? { boxShadow: "inset 2px 0 0 var(--mint)" } : {}) }}
            onMouseEnter={tip ? (e) => showTip(e, tip.node, tip.accent) : undefined}
            onMouseLeave={tip ? hideTip : undefined}
          >
            {Avatar(f.avatarfull, f.personaname)}
            <div className="who">
              <b className="ellip">{f.personaname}</b>
              <span className={`ellip${s === "playing" ? " mint" : ""}`}>{s === "playing" ? f.gameextrainfo : s === "offline" ? (f.lastlogoff ? ago(new Date(f.lastlogoff * 1000).toISOString()) + " ago" : "offline") : STATE_LABEL[s]}</span>
            </div>
            <span className={`state ${s}`}><span className={`live-dot${s === "offline" ? " idle" : s === "playing" ? " pulse" : ""}`} /></span>
            <span className="num dim" style={{ fontSize: 10 }}>{f.game_count ?? "—"}</span>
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
          {rows.map((s, i) => (
            <tr
              key={i}
              style={{ transition: "background 0.12s" }}
              onMouseEnter={(e) => showTip(e, (
                <>
                  <div className="dt-hd">{s.name} <span>{fmtClock(s.first_seen)}–{fmtClock(s.last_seen)}</span></div>
                  <div className="dt-row"><span className="dt-game">{s.game || "—"}</span><i className="dt-bar" style={{ width: Math.max(4, Math.round((s.minutes / maxMin) * 46)) }} /><b>{s.minutes}m</b></div>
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
      {rows.slice(0, 10).map((r, i) => (
        <div
          className="row"
          key={r.name}
          style={{ transition: "background 0.12s" }}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{r.name} <span>#{i + 1} today</span></div>
              {r.game
                ? <div className="dt-row"><span className="dt-game">{r.game}</span><i className="dt-bar" style={{ width: Math.max(4, Math.round((r.minutes / max) * 46)) }} /><b>{r.minutes}m</b></div>
                : <div className="dt-row dim"><span className="dt-game">no game</span><b>{r.minutes}m</b></div>}
            </>
          ), "ice")}
          onMouseLeave={hideTip}
        >
          <span className="num dim" style={{ width: 14 }}>{i + 1}</span>
          {Avatar(r.avatar, r.name)}
          <div className="who">
            <b className="ellip">{r.name}</b>
            <span className={`ellip${r.game ? " mint" : ""}`}>{r.game || "online · no game"}</span>
          </div>
          <div className="track" style={{ width: 44, flex: "none" }}><i className="ice" style={{ width: `${(r.minutes / max) * 100}%` }} /></div>
          <span className="num" style={{ fontSize: 10, width: 40, textAlign: "right" }}>{minutes(r.minutes)}</span>
        </div>
      ))}
    </Panel>
  );
}

const KEY_HELP: ReadonlyArray<readonly [string, string]> = [
  ["j / k", "scroll down / up"],
  ["g / G", "top / bottom"],
  ["1 2 3", "jump to column"],
  ["r", "refresh all"],
  ["click title", "fold / unfold panel"],
  ["esc", "close"],
];

export function Topbar({ onRefresh, spinning }: { onRefresh: () => void; spinning: boolean }) {
  const status = usePoll<StatusResp>("/api/status", 20000, 10);
  const friends = usePoll<FriendsResp>("/api/friends", 45000, 10);
  const [now, setNow] = useState(() => new Date());
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  // keyboard: j/k scroll · r refresh · 1/2/3 jump to column · ? help · esc close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case "j": case "J": window.scrollBy({ top: 320, behavior: "smooth" }); break;
        case "k": case "K": window.scrollBy({ top: -320, behavior: "smooth" }); break;
        case "r": case "R": onRefresh(); break;
        case "1": case "2": case "3": {
          const col = document.querySelectorAll<HTMLElement>(".deck-col")[Number(e.key) - 1];
          col?.scrollIntoView({ behavior: "smooth", block: "start" });
          break;
        }
        case "?": setHelp((h) => !h); break;
        case "Escape": setHelp(false); break;
        case "g":
          if (e.shiftKey) window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
          else window.scrollTo({ top: 0, behavior: "smooth" });
          break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onRefresh]);
  const col = status.data?.collector;
  const alive = !!status.data && !status.error;
  const playing = (friends.data?.friends ?? []).filter((f) => f.gameextrainfo).length;
  const online = (friends.data?.friends ?? []).filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  return (
    <>
    <header className="topbar">
      <div className="brand">
        <b>STEAM<i>·</i>DECK</b>
        <span>steam.zhili-he.top</span>
      </div>
      <span className="tb-sep" />
      <span className="tb-stat">
        <span className={`live-dot${!alive ? " off" : col?.online ? " pulse" : ""}`} />
        <span className="k">heartbeat</span>
        <b className="num">{col ? ago(col.updated_at) : "—"}</b>
      </span>
      <span className="tb-stat"><span className="k">uptime</span><b className="num">{col ? fmtUp(col.uptime_seconds) : "—"}</b></span>
      <span className="tb-stat"><span className="k">ticks</span><b className="num">{col?.ticks ?? "—"}</b></span>
      <span className="tb-stat"><span className="k">api</span><b className="num">{col ? col.steam_calls_total.toLocaleString() : "—"}</b></span>
      <span className="tb-stat"><span className="k">errors</span><b className={`num${col?.errors ? " coral" : ""}`}>{col?.errors ?? "—"}</b></span>
      <span className="tb-sep" />
      <span className="tb-stat"><span className="k">playing</span><b className="num mint">{playing}</b></span>
      <span className="tb-stat"><span className="k">online</span><b className="num ice">{online}</b></span>
      <span className="tb-stat"><span className="k">friends</span><b className="num">{friends.data?.count ?? "—"}</b></span>
      <div className="tb-right">
        {status.error && <span className="coral" style={{ fontSize: 10 }}>channel down · retrying</span>}
        <span className="tb-clock num">{now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Singapore" })}<small>{dateStr(now)}</small></span>
        <button className={`tb-btn${help ? " on" : ""}`} onClick={() => setHelp((h) => !h)} title="keyboard shortcuts">?</button>
        <button className={`tb-btn${spinning ? " spin" : ""}`} onClick={onRefresh} title="refresh all">⟳</button>
      </div>
    </header>
    {help && (
      <div className="tb-help">
        {KEY_HELP.map(([k, d]) => (
          <span key={k}><b className="num">{k}</b>{d}</span>
        ))}
      </div>
    )}
    </>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "6px 2px 0", borderBottom: "1px solid var(--line)" }}>
      <span style={{ fontFamily: "var(--mono)", fontSize: 10, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--txt-2)" }}>{children}</span>
      {right && <span className="dim" style={{ marginLeft: "auto", fontSize: 10 }}>{right}</span>}
    </div>
  );
}
