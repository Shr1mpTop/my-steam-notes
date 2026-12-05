import { useEffect, useState } from "react";
import { refreshAll, usePoll, type FriendDetailResp } from "../app/api";
import { Topbar, MePanel, FriendsNowPanel, FriendDayPanel, PresenceTodayPanel } from "./panels-live";
import { MyHistoryPanel, HourlyPanel, WeekdayPanel, FriendHeatPanel, WhoPlaysWhenPanel, PresenceDailyPanel, PollStreamPanel } from "./panels-time";
import { LeaderboardPanel, SharedPanel, AchievePanel, RarePanel, MoversPanel, GenresPanel, PlatformPanel, ValuePanel, LibraryPanel, RecentPanel, ConcurrentPanel, HotWeekPanel } from "./panels-social";
import { NewsPanel, RecordsPanel, LevelsPanel, CountriesPanel, BansPanel, SweepsPanel, CoplayPanel, TableStatsPanel } from "./panels-world";
import { Stat, Skeleton, Err, Avatar, Panel, DataTip } from "./kit";
import { hours, ago } from "./fmt";
import type { DashboardData } from "../types";
import "./deck.css";

/* ------------------------------------------------------------------ *
 * STEAM·DECK — single-screen dense command deck.
 * Three independent masonry columns (left: me · middle: friends live ·
 * right: comparison + world), then a full-width library shelf.
 * Every panel owns its polling/skeleton/error, so columns can be
 * reshuffled without data plumbing.
 * ------------------------------------------------------------------ */

export function DeckApp() {
  const [pick, setPick] = useState<string | null>(null);
  const [spin, setSpin] = useState(false);
  const dash = usePoll<DashboardData>(dashboardPathSafe(), 60000);
  useEffect(() => { document.title = "STEAM·DECK"; }, []);
  return (
    <>
      <Topbar
        spinning={spin}
        onRefresh={() => {
          setSpin(true);
          refreshAll();
          setTimeout(() => setSpin(false), 900);
        }}
      />
      <div className="deck-cols">
        {/* ---------- left: identity + my time + my library ---------- */}
        <div className="deck-col">
          <ColHead n="01" t="Me · Time · Library" />
          <MePanel dash={dash.data} />
          <MyHistoryPanel />
          <HourlyPanel />
          <WeekdayPanel />
          <RecentPanel />
          <ValuePanel />
          <GenresPanel />
          <PlatformPanel />
          <ConcurrentPanel />
          <TableStatsPanel />
        </div>

        {/* ---------- middle: friends live ---------- */}
        <div className="deck-col">
          <ColHead n="02" t="Friends · Live" />
          <FriendsNowPanel onPick={setPick} />
          <FriendHeatPanel />
          <WhoPlaysWhenPanel />
          <PresenceTodayPanel />
          <FriendDayPanel />
          <PresenceDailyPanel />
          <PollStreamPanel limit={18} />
          <HotWeekPanel />
          <SweepsPanel />
        </div>

        {/* ---------- right: comparison + world ---------- */}
        <div className="deck-col">
          <ColHead n="03" t="Compare · World" />
          <LeaderboardPanel />
          <SharedPanel />
          <AchievePanel />
          <RarePanel />
          <MoversPanel />
          <LevelsPanel />
          <CoplayPanel />
          <NewsPanel limit={14} />
          <RecordsPanel />
          <CountriesPanel />
          <BansPanel />
          <Legend />
        </div>
      </div>
      {/* ---------- full-width shelf ---------- */}
      <div style={{ padding: "0 var(--gap) var(--gap)", maxWidth: 1920, margin: "0 auto" }}>
        <LibraryPanel />
      </div>
      {pick && <FriendSheet steamid={pick} onClose={() => setPick(null)} />}
      <DataTip />
    </>
  );
}

function ColHead({ n, t }: { n: string; t: string }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "4px 2px 0" }}>
      <span className="num" style={{ fontSize: 9, color: "var(--txt-4)", fontWeight: 700 }}>{n}</span>
      <span style={{ fontFamily: "var(--mono)", fontSize: 9.5, fontWeight: 700, letterSpacing: "0.18em", textTransform: "uppercase", color: "var(--txt-3)" }}>{t}</span>
      <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
    </div>
  );
}

function dashboardPathSafe(): string {
  if (typeof document === "undefined") return "/data/dashboard.json";
  try {
    return new URL("data/dashboard.json", document.baseURI).pathname;
  } catch {
    return "/data/dashboard.json";
  }
}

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
              <div>
                <div className="dim" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.12em", marginBottom: 4 }}>top games</div>
                {games.map((g) => (
                  <div key={g.appid} className="row" style={{ padding: "2px 0" }}>
                    <span className="ellip" style={{ flex: 1, fontSize: 11 }}>{g.name}</span>
                    {g.my_hours != null && g.my_hours > 0 && <span className="tag indigo">me {hours(g.my_hours)}</span>}
                    <span className="num" style={{ fontSize: 11, width: 56, textAlign: "right" }}>{hours(g.hours)}</span>
                  </div>
                ))}
              </div>
              <div className="dim" style={{ fontSize: 9.5 }}>sweep {sw?.status ?? "—"} · detail {ago(d.data.updated_at)}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
