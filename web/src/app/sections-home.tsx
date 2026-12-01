import { useMemo } from "react";
import {
  fmtAgo,
  fmtClock,
  fmtMinutes,
  usePoll,
  type FriendDayResp,
  type FriendPoll,
  type FriendPollsResp,
  type FriendsResp,
  type PollsResp,
  type PresenceTodayResp,
  type SelfPoll,
} from "./api";
import { Empty, ErrorNote, SectionCard, Skeleton, Stat } from "./ui";
import { CountUp, Reveal } from "./motion";
import { MeHero, PlayingNow } from "./sections-live";
import type { DashboardData } from "../types";

function isPlayingRow(r: { gameextrainfo: string }): boolean {
  return !!r.gameextrainfo;
}

export interface GameEvent {
  ts: number;
  who: string;
  game: string;
  self: boolean;
}

/** 合并我 + 好友的轮询流，只留游戏事件，25 分钟窗口去重（会话起点）。 */
export function useGameEvents(selfLimit = 40, friendLimit = 90) {
  const selfPolls = usePoll<PollsResp>(`/api/polls?limit=${selfLimit}`, 30000);
  const friendPolls = usePoll<FriendPollsResp>(`/api/friend-polls?limit=${friendLimit}`, 30000);
  const events = useMemo(() => {
    const mine: GameEvent[] = (selfPolls.data?.polls ?? [])
      .filter(isPlayingRow)
      .map((p: SelfPoll) => ({ ts: new Date(p.timestamp).getTime(), who: "我", game: p.gameextrainfo, self: true }));
    const theirs: GameEvent[] = (friendPolls.data?.friend_polls ?? [])
      .filter(isPlayingRow)
      .map((p: FriendPoll) => ({ ts: new Date(p.timestamp).getTime(), who: p.personaname, game: p.gameextrainfo, self: false }));
    const all = [...mine, ...theirs].filter((x) => Number.isFinite(x.ts));
    all.sort((a, b) => b.ts - a.ts);
    const out: GameEvent[] = [];
    for (const item of all) {
      const dup = out.find((o) => o.who === item.who && o.game === item.game && o.ts - item.ts < 25 * 60_000);
      if (!dup) out.push(item);
    }
    return out;
  }, [selfPolls.data, friendPolls.data]);
  const loading = !selfPolls.data && !friendPolls.data;
  const error = (selfPolls.error || friendPolls.error) as string | null;
  return { events, loading, error };
}

/* ---------------- 首页 HOME — 动态实况总览（历史数据留在分页里） ---------------- */

export function HomeTab({ dash }: { dash: DashboardData | null }) {
  const friends = usePoll<FriendsResp>("/api/friends", 45000);
  const today = usePoll<PresenceTodayResp>("/api/presence-today", 120_000);
  const friendDay = usePoll<FriendDayResp>("/api/friend-day", 120_000);

  const rows = friends.data?.friends ?? [];
  const playing = rows.filter((f) => f.gameextrainfo).length;
  const online = rows.filter((f) => !f.gameextrainfo && f.personastate > 0).length;
  const todaySessions = friendDay.data?.sessions ?? [];

  return (
    <div className="tab-body">
      <Reveal>
        <Ticker />
      </Reveal>
      <Reveal delay={60}>
        <MeHero dash={dash} />
      </Reveal>
      <Reveal delay={120}>
        <SectionCard kicker="TODAY" title="今日概览" className="pcard-tone-mint pcard-accent" meta={<span className="pmeta">{friendDay.data?.date ?? ""}</span>}>
          <div className="stat-grid stat-grid-3">
            <Stat label="游戏中" value={friends.data ? <CountUp value={playing} /> : <Skeleton rows={1} />} tone="mint" />
            <Stat label="在线" value={friends.data ? <CountUp value={online} /> : <Skeleton rows={1} />} tone="ice" />
            <Stat
              label="今日在场"
              value={today.data ? (
                <>
                  <CountUp value={today.data.count} /> 人
                </>
              ) : (
                <Skeleton rows={1} />
              )}
            />
            <Stat label="今日会话" value={todaySessions.length ? <><CountUp value={todaySessions.length} /> 场</> : "—"} tone="amber" />
            <Stat
              label="今日最长"
              value={todaySessions.length ? fmtMinutes(Math.max(...todaySessions.map((s) => s.minutes))) : "—"}
              tone="violet"
            />
            <Stat label="快照" value={today.data ? fmtAgo(today.data.updated_at) : "—"} />
          </div>
          {(friends.error || today.error || friendDay.error) && (
            <ErrorNote error={[friends.error, today.error, friendDay.error].find(Boolean) as string} />
          )}
        </SectionCard>
      </Reveal>
      <Reveal delay={180}>
        <PlayingNow />
      </Reveal>
      <Reveal delay={240}>
        <PollFeed />
      </Reveal>
    </div>
  );
}

/** 实时游波动 — 我 + 好友的轮询流合并成一条动态 feed，只显示游戏事件。 */
export function PollFeed({ limit = 16 }: { limit?: number }) {
  const { events, loading, error } = useGameEvents();
  const feed = events.slice(0, limit);

  return (
    <SectionCard kicker="MONITOR" title="实时游波动" className="pcard-accent" meta={<span className="live-pill">30s 刷新</span>}>
      {feed.length === 0 && loading && <Skeleton rows={4} />}
      {feed.length === 0 && !loading && !error && <Empty>暂无游戏事件 · 轮询流等待中</Empty>}
      <div className="flist">
        {feed.map((item, i) => (
          <div className={`pf-row${item.self ? " is-self" : ""}`} key={`${item.who}-${item.ts}-${i}`}>
            <span className="pf-time">{fmtClock(item.ts)}</span>
            <span className="pf-who">{item.self ? "★ 我" : item.who}</span>
            <span className="pf-game">{item.game}</span>
          </div>
        ))}
      </div>
      {error && <ErrorNote error={error} />}
      <div className="pfoot-note">数据来自 60s 轮询流 · 显示最近游戏事件（含 25 分钟窗口去重）</div>
    </SectionCard>
  );
}

/** 无限跑马灯 — 双轨拼接 + hover 暂停（Codrops marquee pattern）。 */
export function Ticker() {
  const { events } = useGameEvents();
  const friends = usePoll<FriendsResp>("/api/friends", 45000);
  const playing = (friends.data?.friends ?? []).filter((f) => f.gameextrainfo);
  const items: { who: string; game: string }[] = [
    ...playing.map((f) => ({ who: f.personaname, game: f.gameextrainfo })),
    ...events.filter((e) => !playing.some((f) => f.personaname === e.who)).slice(0, 10).map((e) => ({ who: e.who, game: e.game })),
  ];
  const line = items.length > 0 ? items : [{ who: "MATRIX", game: "等待轮询流…" }];
  const strip = (key: string) => (
    <div className="ticker-half" key={key}>
      {line.map((x, i) => (
        <span className="tk" key={`${key}-${i}`}>
          <b>{x.who}</b>
          <span className="tk-sep">▸</span>
          <span className="g">{x.game}</span>
        </span>
      ))}
    </div>
  );
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        {strip("a")}
        {strip("b")}
      </div>
    </div>
  );
}
