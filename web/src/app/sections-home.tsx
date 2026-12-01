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
import { Empty, ErrorNote, SectionCard, Stat } from "./ui";
import { MeHero, PlayingNow } from "./sections-live";
import type { DashboardData } from "../types";

function isPlayingRow(r: { gameextrainfo: string }): boolean {
  return !!r.gameextrainfo;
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
      <MeHero dash={dash} />

      <SectionCard kicker="TODAY" title="今日概览" meta={<span className="pmeta">{friendDay.data?.date ?? ""}</span>}>
        <div className="stat-grid stat-grid-3">
          <Stat label="游戏中" value={friends.data ? playing : "—"} tone="mint" />
          <Stat label="在线" value={friends.data ? online : "—"} tone="ice" />
          <Stat label="今日在场" value={today.data ? `${today.data.count} 人` : "—"} />
          <Stat label="今日会话" value={todaySessions.length ? `${todaySessions.length} 场` : "—"} tone="amber" />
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

      <PlayingNow />

      <PollFeed />
    </div>
  );
}

/** 实时游波动 — 我 + 好友的轮询流合并成一条动态 feed，只显示游戏事件。 */
export function PollFeed({ limit = 16 }: { limit?: number }) {
  const selfPolls = usePoll<PollsResp>("/api/polls?limit=40", 30000);
  const friendPolls = usePoll<FriendPollsResp>("/api/friend-polls?limit=90", 30000);

  const feed = useMemo(() => {
    type Item = { ts: number; who: string; game: string; self: boolean };
    const mine: Item[] = (selfPolls.data?.polls ?? [])
      .filter(isPlayingRow)
      .map((p: SelfPoll) => ({ ts: new Date(p.timestamp).getTime(), who: "我", game: p.gameextrainfo, self: true }));
    const theirs: Item[] = (friendPolls.data?.friend_polls ?? [])
      .filter(isPlayingRow)
      .map((p: FriendPoll) => ({ ts: new Date(p.timestamp).getTime(), who: p.personaname, game: p.gameextrainfo, self: false }));
    const all = [...mine, ...theirs].filter((x) => Number.isFinite(x.ts));
    all.sort((a, b) => b.ts - a.ts);
    // 去重：同一人同一游戏连续轮询只保留最早一条（会话开始）
    const out: Item[] = [];
    for (const item of all) {
      const dup = out.find((o) => o.who === item.who && o.game === item.game && o.ts - item.ts < 25 * 60_000);
      if (!dup) out.push(item);
      if (out.length >= limit) break;
    }
    return out;
  }, [selfPolls.data, friendPolls.data, limit]);

  return (
    <SectionCard
      kicker="MONITOR"
      title="实时游波动"
      meta={<span className="live-pill">30s 刷新</span>}
    >
      {feed.length === 0 && !selfPolls.error && !friendPolls.error && <Empty>暂无游戏事件 · 轮询流等待中</Empty>}
      <div className="flist">
        {feed.map((item, i) => (
          <div className={`pf-row${item.self ? " is-self" : ""}`} key={`${item.who}-${item.ts}-${i}`}>
            <span className="pf-time">{fmtClock(item.ts)}</span>
            <span className="pf-who">{item.self ? "★ 我" : item.who}</span>
            <span className="pf-game">{item.game}</span>
          </div>
        ))}
      </div>
      {(selfPolls.error || friendPolls.error) && (
        <ErrorNote error={(selfPolls.error || friendPolls.error) as string} />
      )}
      <div className="pfoot-note">数据来自 60s 轮询流 · 显示最近游戏事件（含 25 分钟窗口去重）</div>
    </SectionCard>
  );
}
