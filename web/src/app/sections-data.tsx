import { useState } from "react";
import {
  fmtAgo,
  fmtDate,
  fmtHours,
  iconUrl,
  usePoll,
  type AchieveCompareResp,
  type CoplayResp,
  type GamesResp,
  type GenresResp,
  type LeaderboardsResp,
  type LibraryValueResp,
  type MoversResp,
  type NewsPulseResp,
  type NewsResp,
  type PlatformResp,
  type RareAchievementsResp,
  type RecordsResp,
  type SharedResp,
} from "./api";
import { BarRow, Empty, ErrorNote, SectionCard, Stat } from "./ui";

/* ---------------- 榜单 RANKS ---------------- */

export function RanksTab() {
  const boards = usePoll<LeaderboardsResp>("/api/leaderboards", 90_000);
  const records = usePoll<RecordsResp>("/api/records", 600_000);
  const movers = usePoll<MoversResp>("/api/movers", 600_000);
  const [mode, setMode] = useState<"total" | "2w">("total");

  const rows = (mode === "total" ? boards.data?.leaderboard_total : boards.data?.leaderboard_2weeks) ?? [];
  const max = Math.max(...rows.map((r) => (mode === "total" ? r.hours : r.two_week_hours)), 1);

  return (
    <div className="tab-body">
      <SectionCard
        kicker="LEADERBOARD"
        title="时长排行榜"
        meta={
          <div className="seg">
            <button className={mode === "total" ? "is-active" : ""} onClick={() => setMode("total")}>
              总时长
            </button>
            <button className={mode === "2w" ? "is-active" : ""} onClick={() => setMode("2w")}>
              两周
            </button>
          </div>
        }
      >
        {boards.error && <ErrorNote error={boards.error} />}
        <div className="lb-list">
          {rows.map((r, i) => (
            <div className={`lb-row${r.is_self ? " is-me" : ""}`} key={`${r.name}-${i}`}>
              <span className={`lb-rank r${i + 1}`}>{i + 1}</span>
              {r.avatar ? <img className="lb-avatar" src={r.avatar} alt="" loading="lazy" /> : <span className="lb-avatar" />}
              <div className="lb-who">
                <div className="lb-name">{r.is_self ? "★ 我" : r.name}</div>
                <div className="lb-track">
                  <div className="lb-fill" style={{ width: `${Math.max(2, ((mode === "total" ? r.hours : r.two_week_hours) / max) * 100)}%` }} />
                </div>
              </div>
              <span className="lb-hrs">{fmtHours(mode === "total" ? r.hours : r.two_week_hours)}</span>
            </div>
          ))}
          {rows.length === 0 && !boards.error && <Empty>加载中…</Empty>}
        </div>
      </SectionCard>

      <SectionCard kicker="RECORDS" title="趣味记录">
        <div className="stat-grid stat-grid-3">
          <Stat label="时长之王" value={records.data?.most_hours ? `${records.data.most_hours.name}` : "—"} tone="mint" />
          <Stat label="最大库" value={records.data?.biggest_library ? records.data.biggest_library.name : "—"} />
          <Stat label="元老好友" value={records.data?.oldest_friendship ? `${records.data.oldest_friendship.days} 天` : "—"} tone="amber" />
          <Stat label="夜猫子" value={records.data?.top_night_owl ? records.data.top_night_owl.name : "—"} tone="violet" />
          <Stat
            label="本周热门"
            value={records.data?.hot_game_this_week ? (records.data.hot_game_this_week.name || "—") : "—"}
          />
          <Stat label="等级最高" value={records.data?.highest_level ? records.data.highest_level.name : "—"} tone="ice" />
        </div>
        {records.error && <ErrorNote error={records.error} />}
      </SectionCard>

      <SectionCard
        kicker="MOVERS"
        title="两周变动"
        meta={<span className="pmeta">{movers.data?.as_of ? `${movers.data.prev} → ${movers.data.as_of}` : ""}</span>}
      >
        {movers.data && movers.data.gainers.length === 0 && movers.data.losers.length === 0 && <Empty>近两轮快照无时长变动</Empty>}
        {movers.data?.gainers.slice(0, 6).map((m) => (
          <div className="mv-row" key={`g${m.appid}`}>
            <span className="mv-name">{m.name}</span>
            <span className="mv-delta c-mint">+{fmtHours(m.d_total)}</span>
            <span className="mv-now">{fmtHours(m.now_total)}</span>
          </div>
        ))}
        {movers.data?.losers.slice(0, 6).map((m) => (
          <div className="mv-row" key={`l${m.appid}`}>
            <span className="mv-name">{m.name}</span>
            <span className="mv-delta c-coral">{fmtHours(m.d_total)}</span>
            <span className="mv-now">{fmtHours(m.now_total)}</span>
          </div>
        ))}
        {movers.error && <ErrorNote error={movers.error} />}
      </SectionCard>
    </div>
  );
}

/* ---------------- 共玩 SHARED ---------------- */

export function SharedTab() {
  const shared = usePoll<SharedResp>("/api/shared", 300_000);
  const coplay = usePoll<CoplayResp>("/api/coplay", 600_000);
  const achieve = usePoll<AchieveCompareResp>("/api/achieve-compare", 600_000);

  const games = (shared.data?.shared_games ?? []).slice(0, 12);
  const achMax = Math.max(...(achieve.data?.ladder ?? []).map((l) => l.total), 1);

  return (
    <div className="tab-body">
      <SectionCard kicker="COMMON GROUND" title="共同游戏" meta={<span className="pmeta">{shared.data ? `${shared.data.count} 款` : ""}</span>}>
        {games.length === 0 && !shared.error && <Empty>加载中…</Empty>}
        {games.map((g) => {
          const max = Math.max(g.my_hours, g.friend_hours_total, 1);
          return (
            <div className="sh-row" key={g.appid}>
              <div className="sh-top">
                <b>{g.name}</b>
                <span className="sh-count">{g.friend_count} 位好友</span>
              </div>
              <div className="sh-track">
                <div className="sh-me" style={{ width: `${(g.my_hours / max) * 100}%` }} />
                <div className="sh-fr" style={{ width: `${(g.friend_hours_total / max) * 100}%` }} />
              </div>
              <div className="sh-sub">
                <span>
                  我 {fmtHours(g.my_hours)} · 好友合计 {fmtHours(g.friend_hours_total)}
                </span>
                <span>{g.friends[0] ? `最肝 ${g.friends[0].name} ${fmtHours(g.friends[0].hours)}` : ""}</span>
              </div>
            </div>
          );
        })}
        {shared.error && <ErrorNote error={shared.error} />}
      </SectionCard>

      <SectionCard kicker="CO-PLAY" title="同玩时刻 · 30 天" meta={<span className="pmeta">{coplay.data ? `${coplay.data.total_30d} 次` : ""}</span>}>
        {(coplay.data?.moments ?? []).length === 0 && !coplay.error && <Empty>近 30 天没有同场游戏记录</Empty>}
        <div className="flist">
          {(coplay.data?.moments ?? []).slice(0, 12).map((m, i) => (
            <div className="fd-row" key={`${m.d}-${m.h}-${i}`}>
              <div className="fd-who">
                <b>{m.name}</b>
                <span className="fd-game">
                  {m.d} {m.h}:00 · {m.friends} 位好友同场
                </span>
              </div>
            </div>
          ))}
        </div>
        {coplay.error && <ErrorNote error={coplay.error} />}
      </SectionCard>

      <SectionCard kicker="ACHIEVE LADDER" title={`成就对比 · ${achieve.data?.game ?? "…"}`}>
        {(achieve.data?.ladder ?? []).map((l, i) => (
          <BarRow
            key={`${l.name}-${i}`}
            label={l.is_self ? "★ 我" : l.name}
            value={l.achieved}
            max={achMax}
            right={`${l.achieved}/${l.total}`}
            tone={l.is_self ? "mint" : "ice"}
          />
        ))}
        {!achieve.data && !achieve.error && <Empty>加载中…</Empty>}
        {achieve.error && <ErrorNote error={achieve.error} />}
      </SectionCard>
    </div>
  );
}

/* ---------------- 游戏库 LIBRARY ---------------- */

export function LibraryTab() {
  const games = usePoll<GamesResp>("/api/games", 300_000);
  const genres = usePoll<GenresResp>("/api/genres", 600_000);
  const platform = usePoll<PlatformResp>("/api/platform", 600_000);
  const libValue = usePoll<LibraryValueResp>("/api/library-value", 600_000);

  const list = (games.data?.games ?? []).slice(0, 15);
  const genreMax = Math.max(...(genres.data?.mix ?? []).map((g) => g.hours), 1);
  const pf = platform.data?.platform;

  return (
    <div className="tab-body">
      <SectionCard kicker="LIBRARY" title={`游戏库 · ${games.data ? `${games.data.count} 款` : "…"}`}>
        <div className="flist">
          {list.map((g) => (
            <div className="gm-row" key={g.appid}>
              {g.img_icon_url ? (
                <img className="gm-icon" src={iconUrl(g.appid, g.img_icon_url)} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
              ) : (
                <span className="gm-icon" />
              )}
              <div className="gm-who">
                <b>{g.name}</b>
                <span className="gm-last">最近 {g.rtime_last_played ? fmtDate(g.rtime_last_played) : "从未"}</span>
              </div>
              <span className="gm-hrs">{fmtHours(g.hours)}</span>
            </div>
          ))}
          {!games.data && !games.error && <Empty>加载中…</Empty>}
          {games.error && <ErrorNote error={games.error} />}
        </div>
      </SectionCard>

      <div className="duo">
        <SectionCard kicker="GENRES" title="类型构成">
          {(genres.data?.mix ?? []).slice(0, 9).map((g) => (
            <BarRow key={g.genre} label={g.genre} value={g.hours} max={genreMax} right={fmtHours(g.hours)} tone="violet" />
          ))}
          {!genres.data && !genres.error && <Empty>加载中…</Empty>}
          {genres.error && <ErrorNote error={genres.error} />}
        </SectionCard>

        <SectionCard kicker="PLATFORM" title="平台分布" meta={<span className="pmeta">{platform.data ? `${platform.data.owned} 款` : ""}</span>}>
          {pf && (
            <div className="plat">
              <div className="plat-stack">
                <i style={{ width: `${pf.win.pct}%` }} data-k="win" title={`Windows ${pf.win.pct}%`} />
                <i style={{ width: `${pf.mac.pct}%` }} data-k="mac" title={`macOS ${pf.mac.pct}%`} />
                <i style={{ width: `${pf.lin.pct}%` }} data-k="lin" title={`Linux ${pf.lin.pct}%`} />
              </div>
              <div className="plat-legend">
                <span>
                  <i data-k="win" /> Win {fmtHours(pf.win.hours)}
                </span>
                <span>
                  <i data-k="mac" /> Mac {fmtHours(pf.mac.hours)}
                </span>
                <span>
                  <i data-k="lin" /> Linux {fmtHours(pf.lin.hours)}
                </span>
              </div>
              {platform.data?.top_mac && platform.data.top_mac.length > 0 && (
                <div className="plat-top">
                  Mac 最爱：{platform.data.top_mac.map((t) => `${t.name} (${t.hours}h)`).join(" · ")}
                </div>
              )}
            </div>
          )}
          {!platform.data && !platform.error && <Empty>加载中…</Empty>}
          {platform.error && <ErrorNote error={platform.error} />}
        </SectionCard>
      </div>

      <SectionCard kicker="VALUE" title="库价值">
        {libValue.data && (
          <>
            <div className="stat-grid stat-grid-3">
              <Stat label="估值" value={`$${libValue.data.summary.value_usd.toFixed(0)}`} tone="mint" />
              <Stat label="原价" value={`$${libValue.data.summary.list_usd.toFixed(0)}`} />
              <Stat label="每小时成本" value={`$${libValue.data.summary.usd_per_hour.toFixed(2)}`} tone="ice" />
              <Stat label="已打折省" value={`$${libValue.data.summary.saved_usd.toFixed(0)}`} tone="amber" />
              <Stat label="吃灰价值" value={`$${libValue.data.summary.dormant_usd.toFixed(0)}`} tone="coral" />
              <Stat label="定价覆盖" value={`${libValue.data.summary.priced}/${libValue.data.summary.owned}`} />
            </div>
            <div className="sheet-games">
              {libValue.data.top_value.slice(0, 6).map((t) => (
                <div className="sg-row" key={t.name}>
                  <span className="sg-name">{t.name}</span>
                  <span className="sg-mine">{t.fmt}</span>
                  <span className="sg-hours">${t.usd_per_hour.toFixed(2)}/h</span>
                </div>
              ))}
            </div>
          </>
        )}
        {!libValue.data && !libValue.error && <Empty>加载中…</Empty>}
        {libValue.error && <ErrorNote error={libValue.error} />}
      </SectionCard>
    </div>
  );
}

/* ---------------- 动态 NEWS ---------------- */

export function NewsTab() {
  const news = usePoll<NewsResp>("/api/news?limit=30", 600_000);
  const rare = usePoll<RareAchievementsResp>("/api/rare-achievements", 600_000);
  const pulse = usePoll<NewsPulseResp>("/api/news-pulse", 600_000);

  const srcMax = Math.max(...(pulse.data?.sources ?? []).map((s) => s.n), 1);

  return (
    <div className="tab-body">
      <SectionCard kicker="FEED" title="游戏更新速递" meta={<span className="pmeta">{news.data ? `${news.data.count} 条` : ""}</span>}>
        {news.error && <ErrorNote error={news.error} />}
        <div className="flist">
          {(news.data?.news ?? []).map((n, i) => (
            <a className="nw-row" key={`${n.appid}-${n.date}-${i}`} href={n.url} target="_blank" rel="noreferrer">
              <div className="nw-who">
                <b>{n.title}</b>
                <span className="nw-sub">
                  {n.game_name} · {n.update_type || "Update"}
                </span>
              </div>
              <span className="nw-date">{fmtDate(n.date)}</span>
            </a>
          ))}
          {!news.data && !news.error && <Empty>加载中…</Empty>}
        </div>
      </SectionCard>

      <SectionCard kicker="RARE" title="稀有成就" meta={<span className="pmeta">全球解锁率</span>}>
        {(rare.data?.rare ?? []).slice(0, 10).map((r) => (
          <div className="mv-row" key={`${r.game}-${r.apiname}`}>
            <div className="mv-name">
              <b>{r.label}</b>
              <span className="mv-game">{r.game}</span>
            </div>
            <span className="mv-delta c-amber">{r.pct}%</span>
            <span className="mv-now">{r.days_ago}d 前</span>
          </div>
        ))}
        {!rare.data && !rare.error && <Empty>加载中…</Empty>}
        {rare.error && <ErrorNote error={rare.error} />}
      </SectionCard>

      <SectionCard kicker="SOURCES" title="资讯来源">
        {(pulse.data?.sources ?? []).map((s) => (
          <BarRow key={s.src} label={s.src} value={s.n} max={srcMax} right={`${s.n}`} tone="ice" />
        ))}
        {!pulse.data && !pulse.error && <Empty>加载中…</Empty>}
        {pulse.error && <ErrorNote error={pulse.error} />}
        {pulse.data && <div className="pfoot-note">快照 {fmtAgo(pulse.data.updated_at)}</div>}
      </SectionCard>
    </div>
  );
}
