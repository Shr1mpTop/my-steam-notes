import { useEffect, useMemo, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { usePoll } from "../app/api";
import type { FriendHourlyMatrixResp, FriendPollsResp, FriendRow, LeaderboardsResp, PollsResp, PresenceTodayResp } from "../app/api";
import { RoughFrame, Clip } from "./frames";
import { quartiles, levelOf, charBar, hoursFmt, fmtClock } from "./sketchy";
import { attachStage } from "./stage";
import "./theme.css";
import brandArt from "../deck/ascii-brand.txt?raw";

/* ── masthead: ascii brand + title + live meta ── */
function Masthead({ friends, playing }: { friends: FriendRow[] | null; playing: number }) {
  const online = (friends ?? []).filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  const nowGame = (friends ?? []).find((f) => f.gameextrainfo)?.gameextrainfo;
  return (
    <div className="masthead">
      <pre className="ascii-brand" aria-label="STEAM SKETCH">{brandArt}</pre>
      <div className="mast-title">
        <div className="h1">The Sketch Desk</div>
        <div className="h2">hand-drawn steam telemetry · clipped to the wire</div>
      </div>
      <span className="mast-spacer" />
      <div className="mast-meta">
        <span><b>{playing}</b> playing now{nowGame ? ` · ${nowGame}` : ""}</span>
        <span><b>{online}</b> online · <b>{friends?.length ?? "—"}</b> friends</span>
      </div>
    </div>
  );
}

/* ── shared note frame ── */
function Note({ seed, w, dy, rot, title, hint, count, children }: {
  seed: number; w?: string; dy?: number; rot?: number;
  title: string; hint?: string; count?: string; children: ReactNode;
}) {
  return (
    <article
      className="note sway"
      style={{ width: w, "--dy": `${dy ?? 0}px`, "--rot": `${rot ?? 0}deg` } as CSSProperties}
    >
      <RoughFrame seed={seed} />
      <Clip />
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
function Band({ n, v, children }: { n: string; v: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <section className="band" ref={ref} data-band={n}>
      <div className="band-head">
        <span className="band-no">{n}</span>
        <span>{v}</span>
        <span style={{ flex: 1, height: 1, background: "rgba(51,50,46,0.3)" }} />
      </div>
      {children}
    </section>
  );
}

const rowName: CSSProperties = { display: "inline-block", minWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "bottom" };

/* ── band 01: today's density matrix ── */
function TodayBand() {
  const m = usePoll<FriendHourlyMatrixResp>("/api/friend-hourly-matrix?date=today", 60000, 8);
  const friends = useMemo(
    () => [...(m.data?.friends ?? [])].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    [m.data],
  );
  const flat = useMemo(() => friends.flatMap((f) => f.hours), [friends]);
  const T = useMemo(() => quartiles(flat), [flat]);
  const sum = useMemo(() => friends.reduce((a, f) => a + f.total, 0), [friends]);
  const players = friends.filter((f) => f.hours.some((v) => v > 0)).length;
  const toClock = m.data?.to ? new Date(m.data.to).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Singapore" }) : "—";

  return (
    <Band n="01" v="TODAY · WHO IS PLAYING">
      <div className="band-row">
        <Note seed={1} w="100%" dy={0} rot={-0.35} title="Density Matrix" hint="friend × hour · playing polls today" count={`${players} playing`}>
          <div className="density">
            {friends.map((f) => {
              const chars = f.hours.map((v) => {
                const lv = levelOf(v, T);
                return lv === 0 ? "·" : lv === 1 ? "░" : lv === 2 ? "▒" : lv === 3 ? "▓" : "█";
              }).join("");
              return (
                <div key={f.steamid} className="row" title={`${f.name} · ${hoursFmt(f.total)} today`}>
                  <span style={rowName}>{f.name}</span>
                  <span style={{ color: "var(--ink)" }}>{chars}</span>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 30, marginTop: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
            <div className="hero"><div className="n">{hoursFmt(sum)}</div><div className="l">Σ playtime · today</div></div>
            <div className="hero"><div className="n">{players}</div><div className="l">played today</div></div>
            <div className="hero"><div className="n">{toClock}</div><div className="l">last poll landed</div></div>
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
    return [...a, ...b].sort((x, y) => (y.ts > x.ts ? 1 : -1)).slice(0, 14);
  }, [self.data, fr.data]);
  const top = (pres.data?.today ?? []).slice(0, 6);
  const maxMin = Math.max(...top.map((r) => r.minutes), 1);

  return (
    <Band n="02" v="THE WIRE">
      <div className="band-row">
        <Note seed={2} w="52%" dy={12} rot={0.3} title="Telegraph" hint="game events · 30s wire">
          {events.map((e) => (
            <div key={`${e.ts}-${e.who}`} className="wire-row">
              <span className="tm">{fmtClock(e.ts)}</span>
              <span className={`who${e.me ? " me" : ""}`}>{e.who}</span>
              <span className="gm">▸ {e.game}</span>
            </div>
          ))}
          {events.length === 0 && <div className="wire-row"><span className="gm">no transmissions yet — the wire is quiet</span></div>}
        </Note>
        <Note seed={3} w="34%" dy={22} rot={-0.3} title="Presence Today" hint="online minutes" count="leaderboard">
          {top.map((r, i) => (
            <div key={r.name} className="ladder-row">
              <span className="rk">{i + 1}</span>
              <span className="nm">{r.name}</span>
              <span className="bar">{charBar(r.minutes, maxMin, 14)}</span>
              <span className="hrs">{hoursFmt(r.minutes)}</span>
            </div>
          ))}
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
            return (
              <div key={r.name} className={`ladder-row${r.is_self ? " me" : ""}`}>
                <span className={`rk${i < 3 ? " top" : ""}`}>{String(i + 1).padStart(2, "0")}</span>
                <span className="nm">{r.name}</span>
                <span className="bar">{charBar(hrs, max, 24)}</span>
                <span className="hrs">{hoursFmt(hrs * 60)}</span>
              </div>
            );
          })}
          {rows.length === 0 && <div className="wire-row"><span className="gm">ladder warming up…</span></div>}
        </Note>
      </div>
    </Band>
  );
}

/* ── App ── */
export function SketchApp() {
  const friends = usePoll<{ friends: FriendRow[] }>("/api/friends", 45000, 8);
  const playing = (friends.data?.friends ?? []).filter((f) => f.gameextrainfo).length;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    return attachStage(canvasRef.current, () => [...document.querySelectorAll<HTMLElement>(".band")]);
  }, []);
  return (
    <>
      <canvas ref={canvasRef} className="stage-canvas" />
      <Masthead friends={friends.data?.friends ?? null} playing={playing} />
      <TodayBand />
      <WireBand />
      <LadderBand />
      <div className="wire-footer">
        <span>STEAM·SKETCH</span>
        <span className="rule" />
        <span>drawn while the quota lasts · data via steam.db · three.js + rough.js + ink</span>
      </div>
    </>
  );
}
