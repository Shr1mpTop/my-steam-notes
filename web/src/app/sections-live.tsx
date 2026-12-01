import { useMemo, useState } from "react";
import { fmtAgo, fmtDate, fmtHours, usePoll, type FriendDetailResp, type FriendRow, type FriendsResp, type MeResp } from "./api";
import { Card, Empty, ErrorNote, SectionCard, Stat, StateDot } from "./ui";
import { CountUp } from "./motion";
import type { DashboardData } from "../types";

function stateOf(f: { personastate: number; gameextrainfo: string }): "playing" | "online" | "offline" {
  if (f.gameextrainfo) return "playing";
  return f.personastate > 0 ? "online" : "offline";
}

/* ---------------- 实况 LIVE（可复用件：首页克隆同一份轮询缓存） ---------------- */

/** 我的实况卡。 */
export function MeHero({ dash }: { dash: DashboardData | null }) {
  const me = usePoll<MeResp>("/api/me", 20000);
  const friends = usePoll<FriendsResp>("/api/friends", 45000);
  const pres = me.data?.latest_presence;
  const inGame = pres?.gameextrainfo || "";
  const player = dash?.player;
  const rows = friends.data?.friends ?? [];
  const activeCount = rows.filter((f) => stateOf(f) !== "offline").length;

  return (
    <Card className={`me-hero${inGame ? " me-hero--playing" : ""}`}>
      <div className="me-id">
        {player?.avatarfull ? <img className="me-avatar" src={player.avatarfull} alt="" /> : null}
        <div className="me-who">
          <div className="me-name">
            {player?.personaname || "—"}
            {player?.level ? <span className="me-lvl">LV {player.level}</span> : null}
          </div>
          <div className={`me-state${inGame ? " is-playing" : ""}`}>
            <StateDot state={inGame ? "playing" : pres && pres.personastate > 0 ? "online" : "offline"} />
            {inGame ? `正在玩 ${inGame}` : pres && pres.personastate > 0 ? "在线未游戏" : "离线"}
            {pres ? <span className="me-polltime"> · {fmtAgo(pres.timestamp)}</span> : null}
          </div>
        </div>
      </div>
      <div className="stat-grid">
        <Stat label="游戏库" value={me.data ? <CountUp value={me.data.library_games} /> : "—"} />
        <Stat label="总时长" value={me.data ? <CountUp value={me.data.total_hours} format={(n) => `${n.toFixed(1)}h`} /> : "—"} tone="mint" />
        <Stat label="两周" value={me.data ? <CountUp value={me.data.two_week_hours} format={(n) => `${n.toFixed(1)}h`} /> : "—"} tone="ice" />
        <Stat label="在场好友" value={friends.data ? `${activeCount}/${friends.data.count}` : "—"} />
      </div>
      {me.error && <ErrorNote error={me.error} />}
    </Card>
  );
}

/** 好友实况：正在游戏横滑卡 + 在线 chips。 */
export function PlayingNow({ title = "好友实况" }: { title?: string }) {
  const friends = usePoll<FriendsResp>("/api/friends", 45000);
  const rows = friends.data?.friends ?? [];
  const playing = rows.filter((f) => stateOf(f) === "playing");
  const online = rows.filter((f) => stateOf(f) === "online");

  return (
    <SectionCard kicker="LIVE" title={title} className="pcard-tone-ice pcard-accent" meta={<span className="live-pill">45s 刷新</span>}>
      {friends.error && <ErrorNote error={friends.error} />}
      {playing.length === 0 && !friends.error && <Empty>此刻好友群里一片安静</Empty>}
      <div className="now-scroller">
        {playing.map((f) => (
          <div className="now-card" key={f.steamid}>
            <img className="now-avatar" src={f.avatarfull} alt="" loading="lazy" />
            <div className="now-name">{f.personaname}</div>
            <div className="now-game">{f.gameextrainfo}</div>
          </div>
        ))}
      </div>
      {online.length > 0 && (
        <div className="online-chips">
          {online.map((f) => (
            <span className="ochip" key={f.steamid}>
              <StateDot state="online" />
              {f.personaname}
            </span>
          ))}
        </div>
      )}
      {(playing.length > 0 || online.length > 0) && (
        <div className="pfoot-note">
          游戏中 {playing.length} · 在线 {online.length} · 共 {friends.data?.count ?? "—"} 位好友
        </div>
      )}
    </SectionCard>
  );
}

export function LiveTab({ dash }: { dash: DashboardData | null }) {
  return (
    <div className="tab-body">
      <MeHero dash={dash} />
      <PlayingNow title="正在游戏" />
    </div>
  );
}

/* ---------------- 好友 FRIENDS ---------------- */

export function FriendsTab() {
  const friends = usePoll<FriendsResp>("/api/friends", 45000);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const list = [...(friends.data?.friends ?? [])];
    const rank = (f: FriendRow) => (stateOf(f) === "playing" ? 0 : stateOf(f) === "online" ? 1 : 2);
    list.sort((a, b) => rank(a) - rank(b) || a.personaname.localeCompare(b.personaname, "zh"));
    const q = query.trim().toLowerCase();
    return q ? list.filter((f) => f.personaname.toLowerCase().includes(q)) : list;
  }, [friends.data, query]);

  return (
    <div className="tab-body">
      <SectionCard
        kicker="ROSTER"
        title={`好友名册 · ${friends.data?.count ?? "…"}`}
        meta={<span className="pmeta">{fmtAgo(friends.data?.updated_at ?? "")}</span>}
      >
        <input
          className="psearch"
          placeholder="搜索好友…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
        />
        {friends.error && <ErrorNote error={friends.error} />}
        <div className="flist">
          {rows.map((f) => {
            const st = stateOf(f);
            return (
              <button className="frow" key={f.steamid} onClick={() => setOpenId(f.steamid)}>
                <img className="frow-avatar" src={f.avatarfull} alt="" loading="lazy" />
                <div className="frow-who">
                  <div className="frow-name">
                    <StateDot state={st} />
                    {f.personaname}
                  </div>
                  <div className={`frow-sub${st === "playing" ? " is-playing" : ""}`}>
                    {st === "playing" ? f.gameextrainfo : st === "online" ? "在线" : f.lastlogoff ? `最近在线 ${fmtDate(f.lastlogoff)}` : "离线"}
                  </div>
                </div>
                {f.game_count ? <span className="frow-lib">{f.game_count} 款</span> : null}
                <span className="frow-chevron">›</span>
              </button>
            );
          })}
          {rows.length === 0 && !friends.error && <Empty>没有匹配的好友</Empty>}
        </div>
      </SectionCard>
      {openId && <FriendSheet steamid={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function FriendSheet({ steamid, onClose }: { steamid: string; onClose: () => void }) {
  const detail = usePoll<FriendDetailResp>(`/api/friend/${steamid}`, 120000);
  const live = detail.data?.live;
  const games = useMemo(() => {
    const list = [...(detail.data?.games ?? [])];
    list.sort((a, b) => b.hours - a.hours);
    return list.slice(0, 8);
  }, [detail.data]);
  const sweep = detail.data?.sweep;

  return (
    <div className="sheet-mask" onClick={onClose} role="presentation">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grab" />
        {live ? (
          <div className="sheet-head">
            <img className="sheet-avatar" src={live.avatarfull} alt="" />
            <div>
              <div className="sheet-name">{live.personaname}</div>
              <div className="sheet-state">
                <StateDot state={stateOf(live)} />
                {live.gameextrainfo ? `正在玩 ${live.gameextrainfo}` : live.personastate > 0 ? "在线" : "离线"}
              </div>
            </div>
            <button className="sheet-close" onClick={onClose}>
              ×
            </button>
          </div>
        ) : (
          <Empty>{detail.error ? `加载失败 · ${detail.error}` : "加载中…"}</Empty>
        )}

        {detail.data && (
          <>
            <div className="stat-grid">
              <Stat label="等级" value={detail.data.level?.player_level ?? "—"} />
              <Stat label="徽章" value={detail.data.level?.badges_count ?? "—"} />
              <Stat label="库容量" value={sweep?.game_count ?? "—"} />
              <Stat label="总时长" value={sweep?.total_minutes ? fmtHours(sweep.total_minutes / 60) : "—"} tone="mint" />
            </div>
            {detail.data.shared_count != null && (
              <div className="sheet-shared">
                与我共同拥有 <b>{detail.data.shared_count}</b> 款游戏 · 扫描 {sweep?.status === "ok" ? "正常" : sweep?.status || "—"}
                {live?.profileurl && (
                  <>
                    {" · "}
                    <a href={live.profileurl} target="_blank" rel="noreferrer">
                      资料页
                    </a>
                  </>
                )}
              </div>
            )}
            {games.length > 0 && (
              <div className="sheet-games">
                <div className="pkicker">游戏时长 TOP</div>
                {games.map((g) => (
                  <div className="sg-row" key={g.appid}>
                    <span className="sg-name">{g.name}</span>
                    <span className="sg-mine">{g.my_hours != null && g.my_hours > 0 ? `我 ${fmtHours(g.my_hours)}` : ""}</span>
                    <span className="sg-hours">{fmtHours(g.hours)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <div className="sheet-foot">详情 {detail.data ? fmtAgo(detail.data.updated_at) : "…"} · 120s 自动刷新</div>
      </div>
    </div>
  );
}
