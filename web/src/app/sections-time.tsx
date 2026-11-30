import { useMemo } from "react";
import {
  fmtClock,
  fmtMinutes,
  usePoll,
  WD_LABELS,
  type FriendDayResp,
  type FriendHeatResp,
  type HourlyResp,
  type NightOwlsResp,
  type PlayDailyResp,
  type PlayRhythmResp,
  type PresenceDailyResp,
  type PresenceTodayResp,
} from "./api";
import { BarRow, Empty, ErrorNote, SectionCard } from "./ui";
import { Presence } from "../components/nebula/Presence";
import type { DashboardData } from "../types";

/* ---------------- 时段 RHYTHM ---------------- */

export function RhythmTab({ dash }: { dash: DashboardData | null }) {
  const playDaily = usePoll<PlayDailyResp>("/api/play-daily", 300_000);
  const hourly = usePoll<HourlyResp>("/api/hourly", 300_000);
  const rhythm = usePoll<PlayRhythmResp>("/api/play-rhythm", 600_000);
  const friendDay = usePoll<FriendDayResp>("/api/friend-day", 120_000);

  return (
    <div className="tab-body">
      {dash?.social_presence && <Presence data={dash} />}

      <SectionCard
        kicker="PLAY DAILY"
        title="我的游玩历史 · 近 60 天"
        meta={<span className="pmeta">{playDaily.data ? `截至 ${playDaily.data.end}` : ""}</span>}
      >
        <DailyStrip daily={playDaily.data?.daily ?? []} />
        {playDaily.error && <ErrorNote error={playDaily.error} />}
      </SectionCard>

      <div className="duo">
        <SectionCard kicker="HOURLY" title="24 小时在线分布" meta={<span className="pmeta">分钟</span>}>
          <HourBars hourly={hourly.data?.hourly_minutes ?? {}} />
          {hourly.error && <ErrorNote error={hourly.error} />}
        </SectionCard>

        <SectionCard kicker="WEEKDAY" title="星期节奏" meta={<span className="pmeta">场均小时</span>}>
          {(rhythm.data?.weekday ?? []).map((r) => (
            <BarRow
              key={r.wd}
              label={`周${WD_LABELS[r.wd]}`}
              sub={undefined}
              value={r.avg_h}
              max={Math.max(...(rhythm.data?.weekday ?? [{ avg_h: 1 }]).map((x) => x.avg_h), 1)}
              right={`${r.avg_h}h`}
              tone="violet"
            />
          ))}
          {!rhythm.data && !rhythm.error && <Empty>加载中…</Empty>}
          {rhythm.error && <ErrorNote error={rhythm.error} />}
        </SectionCard>
      </div>

      <SectionCard kicker="TODAY" title="好友今日时段" meta={<span className="pmeta">{friendDay.data?.date ?? ""}</span>}>
        {(friendDay.data?.sessions ?? []).length === 0 && !friendDay.error && <Empty>今天还没有游戏记录</Empty>}
        <div className="flist">
          {(friendDay.data?.sessions ?? []).map((s, i) => (
            <div className="fd-row" key={`${s.name}-${i}`}>
              <div className="fd-who">
                <b>{s.name}</b>
                <span className="fd-game">{s.game}</span>
              </div>
              <div className="fd-span">
                {fmtClock(s.first_seen)} – {fmtClock(s.last_seen)}
              </div>
              <div className="fd-min">{fmtMinutes(s.minutes)}</div>
            </div>
          ))}
        </div>
        {friendDay.error && <ErrorNote error={friendDay.error} />}
      </SectionCard>
    </div>
  );
}

function DailyStrip({ daily }: { daily: PlayDailyResp["daily"] }) {
  const max = Math.max(...daily.map((d) => d.hours), 1);
  if (daily.length === 0) return <Empty>暂无数据</Empty>;
  return (
    <div className="dstrip">
      {daily.map((d) => (
        <div
          key={d.d}
          className="dstrip-bar"
          title={`${d.d} · ${d.hours.toFixed(1)}h · ${d.games} 款${d.top_game ? ` · ${d.top_game}` : ""}`}
        >
          <div className="dstrip-fill" style={{ height: `${Math.max(3, (d.hours / max) * 100)}%` }} data-empty={d.hours <= 0 || undefined} />
        </div>
      ))}
      <div className="dstrip-axis">
        <span>{daily[0]?.d.slice(5)}</span>
        <span>{daily[daily.length - 1]?.d.slice(5)}</span>
      </div>
    </div>
  );
}

function HourBars({ hourly }: { hourly: Record<string, number> }) {
  const vals = Object.values(hourly);
  if (vals.length === 0) return <Empty>暂无数据</Empty>;
  const max = Math.max(...vals, 1);
  return (
    <div className="hbars">
      {Array.from({ length: 24 }, (_, h) => {
        const v = hourly[String(h).padStart(2, "0")] ?? 0;
        return (
          <div key={h} className="hbar" title={`${String(h).padStart(2, "0")}:00 · ${fmtMinutes(v)}`}>
            <div className="hbar-fill" style={{ height: `${Math.max(3, (v / max) * 100)}%` }} data-hot={h >= 0 && h < 6 || undefined} />
            {h % 3 === 0 && <span className="hbar-lbl">{String(h).padStart(2, "0")}</span>}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- 热力 HEAT ---------------- */

export function HeatTab() {
  const heat = usePoll<FriendHeatResp>("/api/friend-heat", 120_000);
  const daily = usePoll<PresenceDailyResp>("/api/presence-daily", 300_000);
  const today = usePoll<PresenceTodayResp>("/api/presence-today", 120_000);
  const owls = usePoll<NightOwlsResp>("/api/night-owls", 600_000);

  return (
    <div className="tab-body">
      <SectionCard kicker="HEAT 7×24" title="好友活跃热力" meta={<span className="pmeta">120 天轮询</span>}>
        <HeatGrid grid={heat.data?.grid ?? []} />
        {heat.error && <ErrorNote error={heat.error} />}
      </SectionCard>

      <div className="duo">
        <SectionCard kicker="CURVE" title="24h 在玩人数">
          <CurveBars curve={heat.data?.curve ?? {}} />
        </SectionCard>

        <SectionCard kicker="WEEK TOP" title="近 7 天游戏时长">
          {(heat.data?.week ?? []).map((w, i) => (
            <BarRow
              key={w.name}
              label={w.name}
              value={w.poll_hours}
              max={Math.max(heat.data?.week?.[0]?.poll_hours ?? 1, 1)}
              right={`${w.poll_hours}h`}
              tone={i === 0 ? "mint" : "ice"}
            />
          ))}
          {!heat.data?.week?.length && !heat.error && <Empty>暂无数据</Empty>}
        </SectionCard>
      </div>

      <SectionCard kicker="TODAY" title="今日在场" meta={<span className="pmeta">{today.data ? `${today.data.count} 人` : ""}</span>}>
        <div className="flist">
          {(today.data?.today ?? []).map((t) => (
            <div className="fd-row" key={t.name}>
              <img className="frow-avatar" src={t.avatar} alt="" loading="lazy" />
              <div className="fd-who">
                <b>{t.name}</b>
                <span className="fd-game">{t.game || "在线未游戏"}</span>
              </div>
              <div className="fd-min">{fmtMinutes(t.minutes)}</div>
            </div>
          ))}
          {!today.data && !today.error && <Empty>加载中…</Empty>}
          {today.error && <ErrorNote error={today.error} />}
        </div>
      </SectionCard>

      <div className="duo">
        <SectionCard kicker="14D" title="好友在线时长">
          {(daily.data?.daily ?? []).slice(-14).map((d) => (
            <BarRow key={d.d} label={d.d.slice(5)} value={d.online_hours} max={Math.max(...(daily.data?.daily ?? [{ online_hours: 1 }]).map((x) => x.online_hours), 1)} right={`${d.online_hours}h · ${d.friends_active}人`} tone="amber" />
          ))}
          {!daily.data && !daily.error && <Empty>加载中…</Empty>}
          {daily.error && <ErrorNote error={daily.error} />}
        </SectionCard>

        <SectionCard kicker="NIGHT OWLS" title="夜猫子榜" meta={<span className="pmeta">00:00-06:00</span>}>
          {(owls.data?.night_owls ?? []).slice(0, 8).map((o, i) => (
            <BarRow key={o.name} label={o.name} value={o.night_hours} max={Math.max(owls.data?.night_owls?.[0]?.night_hours ?? 1, 1)} right={`${o.night_hours}h`} tone={i === 0 ? "coral" : "violet"} />
          ))}
          {!owls.data && !owls.error && <Empty>加载中…</Empty>}
          {owls.error && <ErrorNote error={owls.error} />}
        </SectionCard>
      </div>
    </div>
  );
}

function HeatGrid({ grid }: { grid: number[][] }) {
  const flat = useMemo(() => grid.flat(), [grid]);
  const max = Math.max(...flat, 1);
  if (grid.length === 0) return <Empty>暂无数据</Empty>;
  return (
    <div className="hgrid-wrap">
      <div className="hgrid" style={{ gridTemplateColumns: "20px repeat(24, minmax(0, 1fr))" }}>
        <div />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={`h${h}`} className="hgrid-hour">
            {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
          </div>
        ))}
        {grid.map((row, wd) => [
          <div key={`l${wd}`} className="hgrid-day">
            {WD_LABELS[wd]}
          </div>,
          ...row.map((v, h) => (
            <div
              key={`${wd}-${h}`}
              className="hgrid-cell"
              data-level={v <= 0 ? 0 : v < max * 0.25 ? 1 : v < max * 0.5 ? 2 : v < max * 0.75 ? 3 : 4}
              title={`周${WD_LABELS[wd]} ${String(h).padStart(2, "0")}:00 · ${v} 次`}
            />
          )),
        ])}
      </div>
      <div className="hgrid-legend">
        <span>少</span>
        <i data-level={1} />
        <i data-level={2} />
        <i data-level={3} />
        <i data-level={4} />
        <span>多</span>
      </div>
    </div>
  );
}

function CurveBars({ curve }: { curve: Record<string, number> }) {
  const vals = Array.from({ length: 24 }, (_, h) => curve[String(h).padStart(2, "0")] ?? 0);
  const max = Math.max(...vals, 1);
  if (!curve || Object.keys(curve).length === 0) return <Empty>暂无数据</Empty>;
  return (
    <div className="hbars">
      {vals.map((v, h) => (
        <div key={h} className="hbar" title={`${String(h).padStart(2, "0")}:00 · ${v} 人在玩`}>
          <div className="hbar-fill" style={{ height: `${Math.max(3, (v / max) * 100)}%` }} data-tone="ice" />
          {h % 3 === 0 && <span className="hbar-lbl">{String(h).padStart(2, "0")}</span>}
        </div>
      ))}
    </div>
  );
}
