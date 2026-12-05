import { memo, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  refreshAll,
  usePoll,
  dashboardPath,
  type FriendDetailResp,
  type FriendsResp,
  type StatusResp,
} from "../app/api";
import { MePanel, FriendsNowPanel, FriendDayPanel, PresenceTodayPanel } from "./panels-live";
import { MyHistoryPanel, HourlyPanel, WeekdayPanel, FriendHeatPanel, WhoPlaysWhenPanel, PresenceDailyPanel, PollStreamPanel } from "./panels-time";
import { LeaderboardPanel, SharedPanel, AchievePanel, RarePanel, MoversPanel, GenresPanel, PlatformPanel, ValuePanel, LibraryPanel, RecentPanel, ConcurrentPanel, HotWeekPanel } from "./panels-social";
import { NewsPanel, RecordsPanel, LevelsPanel, CountriesPanel, BansPanel, SweepsPanel, CoplayPanel, TableStatsPanel } from "./panels-world";
import { Stat, Skeleton, Err, Avatar, Panel, DataTip, AsciiImg, CursorTrail, BootSequence, CustomCursor, ConfettiLayer } from "./kit";
import { hours, ago, dateStr, toggleTextMode, subscribeTxt, getTextMode } from "./fmt";
import type { DashboardData } from "../types";
import brandArt from "./ascii-brand.txt?raw";
import "./deck.css";

function useTxtMode(): boolean {
  return useSyncExternalStore(subscribeTxt, getTextMode, () => false);
}

/* ------------------------------------------------------------------ *
 * STEAM·DECK — single-screen dense command deck.
 * Chrome (top status band + KPI vitals strip + section heads) lives here
 * in the shell; every panel still owns its own polling/skeleton/error.
 * The panel field (three columns + library shelf) is memoized as one
 * block, so chrome state (pick/spin) never re-renders 30 panels.
 * ------------------------------------------------------------------ */

const DASH_PATH = dashboardPath();

export function DeckApp() {
  const [pick, setPick] = useState<string | null>(null);
  const [spin, setSpin] = useState(false);
  const txt = useTxtMode();
  const dash = usePoll<DashboardData>(DASH_PATH, 60000);
  // phosphor terminal palette lives on <html> so body/aurora/panels all re-skin
  useEffect(() => {
    document.documentElement.classList.toggle("txt-mode", txt);
  }, [txt]);
  const closeSheet = useCallback(() => setPick(null), []);
  const onRefresh = useCallback(() => {
    setSpin(true);
    refreshAll();
    setTimeout(() => setSpin(false), 900);
  }, []);
  useEffect(() => { document.title = "STEAM·DECK"; }, []);
  // scrollytelling: bands reveal when they enter the viewport (instead of all
  // cascading at load), and the rail of the band covering viewport centre
  // lights up — the page tells you where you are
  useEffect(() => {
    const bands = [...document.querySelectorAll<HTMLElement>(".band")];
    if (!("IntersectionObserver" in window)) {
      bands.forEach((b) => b.classList.add("vis"));
      return;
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
    bands.forEach((b) => io.observe(b));
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const mid = window.innerHeight * 0.45;
        let live: HTMLElement | null = null;
        document.querySelectorAll<HTMLElement>(".band").forEach((b) => {
          const r = b.getBoundingClientRect();
          const covers = r.top <= mid && r.bottom >= mid;
          b.classList.toggle("band-live", covers);
          if (covers) live = b;
        });
        void live;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  // masthead parallax (case #075 family): ascii brand drifts up slightly as
  // the page scrolls, adding depth between chrome and content
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = document.querySelector<HTMLElement>(".ascii-stack");
        if (el) el.style.transform = `translateY(${Math.min(46, window.scrollY * -0.14)}px)`;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  // cursor spotlight: feed --mx/--my to the hovered panel / KPI card so its
  // baked-in accent glow follows the pointer (one delegated listener)
  useEffect(() => {
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = (e.target as Element | null)?.closest?.(".panel, .kpi, .masthead") as HTMLElement | null;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <>
      <BootSequence />
      <DeckTopbar spinning={spin} onRefresh={onRefresh} />
      <Masthead />
      <KpiStrip dash={dash.data} />
      <DeckBody dash={dash.data} onPick={setPick} />
      {pick && <FriendSheet steamid={pick} onClose={closeSheet} />}
      <DataTip />
      <CustomCursor />
      <CursorTrail />
      <ConfettiLayer />
      <div className="grain" aria-hidden="true" />
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Masthead — Isometric1 ASCII block letters (rendered at build time
 * by scripts/ascii-brand.mjs, font from patorjk TAAG) beside a live
 * ticker marquee streaming whatever the collectors just saw.
 * ------------------------------------------------------------------ */

const TICKER_SEP = "·";

function Masthead() {
  // same engine entries the topbar/KPI strip already poll — zero extra traffic
  const friends = usePoll<FriendsResp>("/api/friends", 45000, 10);
  const status = usePoll<StatusResp>("/api/status", 20000, 10);
  const col = status.data?.collector;
  const list = friends.data?.friends ?? [];
  const playing = list.filter((f) => f.gameextrainfo);
  const online = list.filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  const seq = (k: string) => (
    <span className="ticker-seq" key={k}>
      {playing.slice(0, 8).map((f) => (
        <span className="ti" key={f.steamid}>
          <b>{f.personaname}</b> <i>{f.gameextrainfo}</i>
          <span className="ti-sep">{TICKER_SEP}</span>
        </span>
      ))}
      <span className="ti"><b className="mint">{playing.length}</b> playing<span className="ti-sep">{TICKER_SEP}</span></span>
      <span className="ti"><b className="ice">{online}</b> online<span className="ti-sep">{TICKER_SEP}</span></span>
      <span className="ti"><b>{friends.data?.count ?? "—"}</b> friends<span className="ti-sep">{TICKER_SEP}</span></span>
      <span className="ti"><b className="amber">{col ? ago(col.updated_at) : "—"}</b> heartbeat<span className="ti-sep">{TICKER_SEP}</span></span>
    </span>
  );
  return (
    <div className="masthead">
      <div className="ascii-stack">
        <pre className="ascii-brand ghost" aria-hidden="true">{brandArt}</pre>
        <pre className="ascii-brand ink" aria-label="STEAM DECK">{brandArt}</pre>
      </div>
      <span className="masthead-rule" aria-hidden="true" />
      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">{seq("a")}{seq("b")}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Top status band — glass bar: brand · collector vitals · friend
 * pulses · live clock. Also owns the global keyboard map
 * (j/k scroll · g/G top/bottom · 1/2/3 jump to column · r refresh ·
 * ? help · esc close) and the shortcut cheat-sheet.
 * ------------------------------------------------------------------ */

const KEY_HELP: ReadonlyArray<readonly [string, string]> = [
  ["j / k", "scroll down / up"],
  ["g / G", "top / bottom"],
  ["1 2 3", "jump to band"],
  ["r", "refresh all"],
  ["t", "text mode"],
  ["click title", "fold / unfold panel"],
  ["esc", "close"],
];

function fmtUp(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function DeckTopbar({ spinning, onRefresh }: { spinning: boolean; onRefresh: () => void }) {
  const txt = useTxtMode();
  // same endpoints/intervals the old Topbar polled — shared engine entries,
  // no extra traffic (KpiStrip subscribes to the same two)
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
          const band = document.querySelectorAll<HTMLElement>(".band")[Number(e.key) - 1];
          band?.scrollIntoView({ behavior: "smooth", block: "start" });
          break;
        }
        case "?": setHelp((h) => !h); break;
        case "Escape": setHelp(false); break;
        case "t": case "T": toggleTextMode(); break;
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
  const list = friends.data?.friends ?? [];
  const playing = list.filter((f) => f.gameextrainfo).length;
  const online = list.filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  return (
    <>
      <header className="topbar">
        <div className="brand">
          <i className="brand-mark" aria-hidden="true" />
          <b>STEAM<i>·</i>DECK</b>
          <span>steam.zhili-he.top</span>
        </div>
        <span className="tb-sep" />
        <span className="tb-stat tb-beacon" data-alive={!alive ? "down" : col?.online ? "live" : "idle"}>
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
          <button className={`tb-btn${txt ? " on" : ""}`} onClick={() => toggleTextMode()} title="text mode (T)">TXT</button>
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

/* ------------------------------------------------------------------ *
 * KPI vitals strip — the deck's headline numbers in one glass row:
 * player · library · total time · playing now · friends online ·
 * collector heartbeat. Fed by the dashboard poll + the same
 * status/friends entries the topbar uses (zero extra endpoints).
 * data-accent hooks the CSS layer to the frozen glow tokens.
 * ------------------------------------------------------------------ */

function KpiStrip({ dash }: { dash: DashboardData | null }) {
  const status = usePoll<StatusResp>("/api/status", 20000, 10);
  const friends = usePoll<FriendsResp>("/api/friends", 45000, 10);
  const col = status.data?.collector;
  const list = friends.data?.friends ?? [];
  const playing = list.filter((f) => f.gameextrainfo).length;
  const online = list.filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  const nowPlaying = list.find((f) => f.gameextrainfo)?.gameextrainfo;
  const stats = dash?.stats;
  // dashboard.json's legacy peak_day can carry absurd pre-recompute values;
  // a real day can never exceed 1440 minutes — hide anything above that
  const peak = stats?.peak_day && stats.peak_day.minutes > 0 && stats.peak_day.minutes <= 1440 ? stats.peak_day : null;
  const hbAccent = !status.data && !status.error ? "dim" : status.error ? "coral" : col?.errors ? "amber" : "mint";
  return (
    <div className="kpi-strip" role="list" aria-label="deck vitals">
      <div className="kpi" role="listitem" data-accent="amber">
        <span className="kpi-l">player</span>
        <div className="kpi-id">
          {Avatar(dash?.player?.avatarfull, dash?.player?.personaname ?? "—")}
          <span className="kpi-v num" key={`p${dash?.player?.personaname ?? "—"}`}>{dash?.player ? dash.player.level.toLocaleString() : "—"}</span>
        </div>
        <span className="kpi-sub ellip">{dash?.player?.personaname ?? "—"}</span>
      </div>
      <div className="kpi" role="listitem" data-accent="indigo">
        <span className="kpi-l">library</span>
        <span className="kpi-v num" key={`l${stats ? stats.total_games : "—"}`}>{stats ? stats.total_games.toLocaleString() : "—"}</span>
        <span className="kpi-sub ellip">{stats ? `${stats.played_games} played · ${stats.loyalty_label}` : "—"}</span>
      </div>
      <div className="kpi" role="listitem" data-accent="ice">
        <span className="kpi-l">total time</span>
        <span className="kpi-v num" key={`t${dash?.milestone ? dash.milestone.total_hours : "—"}`}>{dash?.milestone ? hours(dash.milestone.total_hours) : "—"}</span>
        <span className="kpi-sub">{peak ? `peak ${hours(peak.minutes)} / day` : "—"}</span>
      </div>
      <div className="kpi" role="listitem" data-accent="mint">
        <span className="kpi-l">playing now</span>
        <span className="kpi-v num" key={`n${friends.data ? playing : "—"}`}>{friends.data ? playing : "—"}</span>
        <span className="kpi-sub ellip">{nowPlaying ?? "—"}</span>
      </div>
      <div className="kpi" role="listitem" data-accent="violet">
        <span className="kpi-l">friends online</span>
        <span className="kpi-v num" key={`o${friends.data ? online : "—"}`}>{friends.data ? online : "—"}</span>
        <span className="kpi-sub">{friends.data ? `${friends.data.count} tracked` : "—"}</span>
      </div>
      <div className="kpi" role="listitem" data-accent={hbAccent}>
        <span className="kpi-l">collector</span>
        <span className="kpi-v num" key={`c${col ? col.updated_at : status.error ? "down" : "—"}`}>{col ? ago(col.updated_at) : status.error ? "down" : "—"}</span>
        <span className="kpi-sub">{col ? `ticks ${col.ticks.toLocaleString()} · err ${col.errors}` : "—"}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Panel field — BROADCAST layout: seven editorial bands, each with a
 * vertical rail (index + band name) and its own asymmetric grid. No two
 * bands share the same arrangement; the live matrix is the front page.
 * ------------------------------------------------------------------ */

function SecHead({ n, t, hint }: { n: string; t: string; hint?: string }) {
  return (
    <div className="sechead">
      <span className="sechead-idx num">{n}</span>
      <span className="sechead-t">{t}</span>
      {hint && <span className="sechead-hint">{hint}</span>}
      <span className="sechead-rule" aria-hidden="true" />
    </div>
  );
}

function Band({ n, v, t, children }: { n: string; v: string; t: string; children: ReactNode }) {
  return (
    <section className="band" data-band={n}>
      <span className="band-rail" aria-hidden="true">
        <span className="band-n num">{n}</span>
        <span className="band-v">{v}</span>
        <span className="band-rule" />
      </span>
      <div className="band-body">
        {/* the linen rope the notes hang from */}
        <svg className="rope" viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,7 Q250,21 500,13 T1000,9" fill="none" stroke="#8d7d54" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M0,7 Q250,21 500,13 T1000,9" fill="none" stroke="#c9b98a" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="14 7" opacity="0.9" />
        </svg>
        <SecHead n={n} t={t} />
        <div className="band-grid">{children}</div>
      </div>
    </section>
  );
}

const DeckBody = memo(function DeckBody({ dash, onPick }: { dash: DashboardData | null; onPick: (id: string) => void }) {
  return (
    <main className="deck-stream">
      {/* band 01 — FRONT PAGE: identity + the live matrix, the star of the page */}
      <Band n="01" v="FRONT PAGE" t="LIVE MATRIX · NOW">
        <div className="band-grid band-front">
          <div className="stack">
            <MePanel dash={dash} />
            <Panel title="SELF · AS TEXT" sub="// text-image" accent="indigo">
              <AsciiImg src={dash?.player?.avatarfull ?? ""} cols={40} rows={20} className="ascii-img self-ascii" />
              {(!dash?.player?.avatarfull) && <Skeleton n={3} />}
            </Panel>
            <ConcurrentPanel />
          </div>
          <WhoPlaysWhenPanel />
        </div>
      </Band>
      {/* band 02 — THE WIRE: heat art, telegraph stream, today's presence */}
      <Band n="02" v="THE WIRE" t="HEAT · STREAM · PRESENCE">
        <div className="band-grid band-3">
          <FriendHeatPanel />
          <PollStreamPanel limit={18} />
          <PresenceTodayPanel />
        </div>
      </Band>
      {/* band 03 — SOCIETY: who is on, what they played, the ladder */}
      <Band n="03" v="SOCIETY" t="WHO · WHAT · LADDER">
        <div className="band-grid band-3">
          <FriendsNowPanel onPick={onPick} />
          <FriendDayPanel />
          <LeaderboardPanel />
        </div>
      </Band>
      {/* band 04 — MY TIME: 60-day history wide, rhythms stacked beside it */}
      <Band n="04" v="MY TIME" t="HISTORY & RHYTHM">
        <div className="band-grid band-time">
          <MyHistoryPanel />
          <div className="stack">
            <HourlyPanel />
            <WeekdayPanel />
            <PresenceDailyPanel />
          </div>
        </div>
      </Band>
      {/* band 05 — COMPARE: me against them */}
      <Band n="05" v="COMPARE" t="ME VS THEM">
        <div className="band-grid band-4">
          <SharedPanel />
          <AchievePanel />
          <RarePanel />
          <MoversPanel />
        </div>
      </Band>
      {/* band 06 — THE WORLD: feeds, ladders, risk */}
      <Band n="06" v="THE WORLD" t="FEEDS · LADDERS · RISK">
        <div className="band-grid band-3">
          <NewsPanel limit={14} />
          <LevelsPanel />
          <CountriesPanel />
          <BansPanel />
          <RecordsPanel />
          <CoplayPanel />
        </div>
      </Band>
      {/* band 07 — ASSETS: the inventory desk */}
      <Band n="07" v="ASSETS" t="INVENTORY DESK">
        <div className="band-grid band-4">
          <ValuePanel />
          <RecentPanel />
          <HotWeekPanel />
          <GenresPanel />
          <PlatformPanel />
          <SweepsPanel />
          <TableStatsPanel />
          <Legend />
        </div>
      </Band>
      {/* full-width shelf — the library closes the transmission */}
      <div className="deck-shelf">
        <Band n="08" v="VAULT" t="LIBRARY SHELF">
          <LibraryPanel />
        </Band>
      </div>
    </main>
  );
});

function Legend() {
  return (
    <Panel title="Legend" sub="// colour code">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, fontSize: 10 }}>
        {([["indigo", "me / primary"], ["mint", "in game / positive"], ["ice", "time / info"], ["violet", "friends / social"], ["amber", "rank / money"], ["coral", "risk / dormant"]] as const).map(([c, l]) => (
          <span key={c} className="dim2"><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: `var(--${c})`, marginRight: 6 }} />{l}</span>
        ))}
      </div>
    </Panel>
  );
}

function FriendSheet({ steamid, onClose }: { steamid: string; onClose: () => void }) {
  const d = usePoll<FriendDetailResp>(`/api/friend/${steamid}`, 120000);
  const live = d.data?.live;
  const games = [...(d.data?.games ?? [])].sort((a, b) => b.hours - a.hours).slice(0, 10);
  const sw = d.data?.sweep;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="mask" onClick={onClose} role="presentation">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h">
          {Avatar(live?.avatarfull, live?.personaname ?? "…", true)}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="nm ellip">{live?.personaname ?? "loading…"}</div>
            <div className="st">
              <span className={`live-dot${live?.gameextrainfo ? " pulse" : live && live.personastate > 0 ? "" : " off"}`} />
              {live?.gameextrainfo ? <span className="mint" style={{ fontFamily: "var(--mono)" }}>{live.gameextrainfo}</span> : live && live.personastate > 0 ? "online" : "offline"}
            </div>
          </div>
          {live?.profileurl && <a className="tag gray" href={live.profileurl} target="_blank" rel="noreferrer">profile ↗</a>}
          <button className="tb-btn" onClick={onClose}>×</button>
        </div>
        <div className="sheet-b">
          {!d.data && <Skeleton n={4} h={14} />}
          {d.error && <Err error={d.error} />}
          {d.data && (
            <>
              <div className="stat-row">
                <Stat v={d.data.level?.player_level ?? "—"} l="level" tone="amber" />
                <Stat v={d.data.level?.badges_count ?? "—"} l="badges" />
                <Stat v={sw?.game_count ?? "—"} l="library" />
                <Stat v={sw ? hours((sw.total_minutes ?? 0) / 60) : "—"} l="total hours" tone="mint" />
                <Stat v={d.data.shared_count ?? "—"} l="shared w/ me" tone="indigo" />
              </div>
              <div className="sheet-ascii">
                <AsciiImg src={live?.avatarfull ?? ""} cols={44} rows={22} className="ascii-portrait" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="dim" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 4 }}>top games</div>
                  {games.map((g) => (
                    <div key={g.appid} className="row" style={{ padding: "2px 0" }}>
                      <span className="ellip" style={{ flex: 1, fontSize: 11 }}>{g.name}</span>
                      {g.my_hours != null && g.my_hours > 0 && <span className="tag indigo">me {hours(g.my_hours)}</span>}
                      <span className="num" style={{ fontSize: 11, width: 56, textAlign: "right" }}>{hours(g.hours)}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="dim" style={{ fontSize: 9.5 }}>sweep {sw?.status ?? "—"} · detail {ago(d.data.updated_at)}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
