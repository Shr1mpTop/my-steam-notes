import { useState } from "react";
import {
  usePoll,
  iconUrl,
  type AchieveCompareResp,
  type ConcurrentResp,
  type GameRow,
  type GamesResp,
  type GenresResp,
  type LeaderboardsResp,
  type LibraryValueResp,
  type MoversResp,
  type PlatformResp,
  type RareAchievementsResp,
  type RecentResp,
  type SharedResp,
  type HotWeekResp,
} from "../app/api";
import { Panel, Donut, Stat, Skeleton, Empty, Err , Avatar } from "./kit";
import { hours, daysAgo } from "./fmt";

/* ------------------------------------------------------------------ *
 * Group 3 — social comparison + library
 * ------------------------------------------------------------------ */

export function LeaderboardPanel() {
  const b = usePoll<LeaderboardsResp>("/api/leaderboards", 90000, 8);
  const [mode, setMode] = useState<"total" | "2w">("2w");
  const rows = (mode === "total" ? b.data?.leaderboard_total : b.data?.leaderboard_2weeks) ?? [];
  const max = Math.max(...rows.map((r) => (mode === "total" ? r.hours : r.two_week_hours)), 1);
  return (
    <Panel
      title="LEADERBOARD"
      sub={`// ${mode === "total" ? "total hours" : "2 weeks"}`}
      accent="amber"
      scroll
     
      meta={
        <span className="seg">
          <button className={mode === "total" ? "on" : ""} onClick={() => setMode("total")}>total</button>
          <button className={mode === "2w" ? "on" : ""} onClick={() => setMode("2w")}>2w</button>
        </span>
      }
    >
      {b.error && <Err error={b.error} />}
      {!b.data && <Skeleton n={10} />}
      {b.data && rows.length === 0 && <Empty>no one played in the last 2 weeks</Empty>}
      <table className="tbl">
        <tbody>
          {rows.map((r, i) => {
            const v = mode === "total" ? r.hours : r.two_week_hours;
            return (
              <tr key={r.name} className={r.is_self ? "me" : ""}>
                <td className={`rk${i < 3 ? " top" : ""}`}>{i < 3 ? ["①", "②", "③"][i] : i + 1}</td>
                <td style={{ paddingRight: 0 }}>{Avatar(r.avatar, r.name)}</td>
                <td className="ellip" style={{ maxWidth: 90, fontWeight: r.is_self ? 700 : 500, color: r.is_self ? "var(--indigo)" : undefined }}>{r.is_self ? "★ ME" : r.name}</td>
                <td style={{ padding: "0 4px", width: 70 }}>
                  <div className="track" style={{ height: 4 }}><i className={r.is_self ? "" : "amber"} style={{ width: `${(v / max) * 100}%` }} /></div>
                </td>
                <td className="r num" style={{ fontSize: 10.5 }}>{hours(v)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

export function SharedPanel() {
  const s = usePoll<SharedResp>("/api/shared", 300000);
  const rows = (s.data?.shared_games ?? []).slice(0, 12);
  return (
    <Panel title="SHARED" sub="// common ground" accent="violet" meta={<span><b>{s.data?.count ?? "—"}</b> games</span>}>
      {s.error && <Err error={s.error} />}
      {!s.data && <Skeleton n={6} />}
      {rows.map((g) => {
        const max = Math.max(g.my_hours, g.friend_hours_total, 1);
        return (
          <div key={g.appid} className="hbar-row">
            <div className="lb"><span className="ellip" style={{ fontSize: 10.5 }}>{g.name}</span></div>
            <div className="val" style={{ fontSize: 10 }}><span className="indigo">{hours(g.my_hours)}</span> <span className="dim">vs</span> <span className="violet">{hours(g.friend_hours_total)}</span></div>
            <div className="dual">
              <i className="me" style={{ width: `${(g.my_hours / max) * 100}%` }} />
              <i className="fr" style={{ width: `${(g.friend_hours_total / max) * 100}%` }} />
            </div>
            <div className="dim" style={{ gridColumn: "1 / -1", fontSize: 9.5, marginTop: -2 }}>{g.friend_count} friends · top {g.friends[0]?.name} {hours(g.friends[0]?.hours ?? 0)}</div>
          </div>
        );
      })}
    </Panel>
  );
}

export function AchievePanel() {
  const a = usePoll<AchieveCompareResp>("/api/achieve-compare", 600000);
  const rows = a.data?.ladder ?? [];
  return (
    <Panel title="ACHIEVE" sub={`// ${a.data?.game ?? "…"}`} accent="amber" meta={<span><b>{rows[0]?.total ?? "—"}</b> total</span>}>
      {a.error && <Err error={a.error} />}
      {!a.data && <Skeleton n={5} />}
      {rows.slice(0, 6).map((l, i) => {
        const pct = l.total ? (l.achieved / l.total) * 100 : 0;
        return (
          <div key={l.name} className="row" style={{ padding: "1px 0" }}>
            <span className="num dim" style={{ width: 12 }}>{i + 1}</span>
            {Avatar(l.avatar, l.name)}
            <div className="who"><b className={`ellip${l.is_self ? " indigo" : ""}`}>{l.is_self ? "★ ME" : l.name}</b></div>
            <div className="track" style={{ width: 60, flex: "none" }}><i className="amber" style={{ width: `${pct}%` }} /></div>
            <span className="num" style={{ fontSize: 10, width: 36, textAlign: "right" }}>{l.achieved}/{l.total}</span>
          </div>
        );
      })}
    </Panel>
  );
}

export function RarePanel() {
  const r = usePoll<RareAchievementsResp>("/api/rare-achievements", 600000);
  const rows = (r.data?.rare ?? []).slice(0, 8);
  return (
    <Panel title="RARE ACHV" sub="// global unlock %" accent="ice" meta={<span><b>{r.data?.rare.length ?? "—"}</b> unlocked</span>}>
      {r.error && <Err error={r.error} />}
      {!r.data && <Skeleton n={6} />}
      {rows.map((x) => (
        <div key={`${x.game}-${x.apiname}`} className="row" style={{ padding: "1px 0" }}>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.label}</b><span className="ellip">{x.game}</span></div>
          <span className="num amber" style={{ fontSize: 10, width: 34, textAlign: "right" }}>{x.pct}%</span>
          <span className="num dim" style={{ fontSize: 9.5, width: 36, textAlign: "right" }}>{x.days_ago}d</span>
        </div>
      ))}
    </Panel>
  );
}

export function MoversPanel() {
  const m = usePoll<MoversResp>("/api/movers", 600000);
  const g = m.data?.gainers.slice(0, 5) ?? [];
  const l = m.data?.losers.slice(0, 5) ?? [];
  return (
    <Panel title="MOVERS" sub="// 2w delta" accent="coral" meta={<span>{m.data?.prev?.slice(5)} → {m.data?.as_of?.slice(5)}</span>}>
      {m.error && <Err error={m.error} />}
      {!m.data && <Skeleton n={5} />}
      {m.data && g.length === 0 && l.length === 0 && <Empty>no change between snapshots</Empty>}
      {g.map((x) => (
        <div key={`g${x.appid}`} className="row" style={{ padding: "1px 0" }}>
          <span className="ellip" style={{ flex: 1, fontSize: 10.5 }}>{x.name}</span>
          <span className="num mint" style={{ fontSize: 10 }}>+{hours(x.d_total)}</span>
          <span className="num dim" style={{ fontSize: 9.5, width: 40, textAlign: "right" }}>{hours(x.now_total)}</span>
        </div>
      ))}
      {l.map((x) => (
        <div key={`l${x.appid}`} className="row" style={{ padding: "1px 0" }}>
          <span className="ellip" style={{ flex: 1, fontSize: 10.5 }}>{x.name}</span>
          <span className="num coral" style={{ fontSize: 10 }}>{hours(x.d_total)}</span>
          <span className="num dim" style={{ fontSize: 9.5, width: 40, textAlign: "right" }}>{hours(x.now_total)}</span>
        </div>
      ))}
    </Panel>
  );
}

export function GenresPanel() {
  const g = usePoll<GenresResp>("/api/genres", 600000);
  const mix = (g.data?.mix ?? []).slice(0, 8);
  const total = mix.reduce((a, x) => a + x.hours, 0) || 1;
  const COLORS = ["indigo", "violet", "ice", "mint", "amber", "coral", "txt-2", "txt-4"];
  return (
    <Panel title="GENRES" sub="// hours-weighted" accent="violet">
      {g.error && <Err error={g.error} />}
      {!g.data && <Skeleton n={4} h={30} />}
      {g.data && (
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Donut size={68} thickness={7} center={`${mix.length ? Math.round((mix[0].hours / total) * 100) : 0}%`} label={mix[0]?.genre ?? "—"} slices={mix.map((x, i) => ({ value: x.hours, color: `var(--${COLORS[i % COLORS.length]})`, title: `${x.genre} ${x.hours}h` }))} />
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
            {mix.map((x, i) => (
              <div key={x.genre} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5 }}>
                <i style={{ width: 7, height: 7, borderRadius: 2, background: `var(--${COLORS[i % COLORS.length]})`, flex: "none" }} />
                <span className="ellip" style={{ flex: 1, color: "var(--txt-2)" }}>{x.genre}</span>
                <span className="num" style={{ fontSize: 10 }}>{Math.round((x.hours / total) * 100)}%</span>
                <span className="num dim" style={{ fontSize: 9.5, width: 34, textAlign: "right" }}>{x.games}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

export function PlatformPanel() {
  const p = usePoll<PlatformResp>("/api/platform", 600000);
  const pf = p.data?.platform;
  return (
    <Panel title="PLATFORM" sub="// hours split" accent="ice" meta={<span><b>{p.data?.owned ?? "—"}</b> owned</span>}>
      {p.error && <Err error={p.error} />}
      {!p.data && <Skeleton n={3} h={30} />}
      {pf && (
        <>
          <Donut
            size={68}
            thickness={7}
            center={`${pf.win.pct.toFixed(0)}%`}
            label="windows"
            slices={[
              { value: pf.win.hours, color: "var(--indigo)", title: `Windows ${pf.win.hours}h` },
              { value: pf.mac.hours, color: "var(--ice)", title: `macOS ${pf.mac.hours}h` },
              { value: pf.lin.hours, color: "var(--violet)", title: `Linux ${pf.lin.hours}h` },
              { value: pf.deck.hours, color: "var(--amber)", title: "Deck ${pf.deck.hours}h" },
            ]}
          />
          <div style={{ display: "flex", gap: 12, justifyContent: "center", fontSize: 10 }}>
            {[["win", "indigo", "Win"], ["mac", "ice", "Mac"], ["lin", "violet", "Lin"], ["deck", "amber", "Deck"]].map(([k, c, n]) => (
              <span key={k} className="dim"><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: `var(--${c})`, marginRight: 4 }} />{n} <b className="num" style={{ color: "var(--txt)" }}>{pf[k as "win"].hours}h</b></span>
            ))}
          </div>
          {p.data?.top_mac && p.data.top_mac.length > 0 && (
            <div className="dim" style={{ fontSize: 9.5 }}>mac top: {p.data.top_mac.slice(0, 3).map((t) => `${t.name} ${t.hours}h`).join(" · ")}</div>
          )}
        </>
      )}
    </Panel>
  );
}

export function ValuePanel() {
  const v = usePoll<LibraryValueResp>("/api/library-value", 600000);
  const s = v.data?.summary;
  return (
    <Panel title="LIBRARY VALUE" sub="// priced" accent="amber" className="hi" meta={<span><b>{s?.priced ?? "—"}/{s?.owned ?? "—"}</b> priced</span>}>
      {v.error && <Err error={v.error} />}
      {!v.data && <Skeleton n={4} h={30} />}
      {s && (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span className="big num amber">${s.value_usd.toFixed(0)}</span>
            <span className="dim" style={{ fontSize: 10 }}>of <s className="num">${s.list_usd.toFixed(0)}</s></span>
            <span className="tag amber" style={{ marginLeft: "auto" }}>saved ${s.saved_usd.toFixed(0)}</span>
          </div>
          <div className="stat-row">
            <Stat v={`$${s.usd_per_hour.toFixed(2)}`} l="per hour" tone="mint" />
            <Stat v={hours(s.hours)} l="hours" tone="ice" />
            <Stat v={`$${s.dormant_usd.toFixed(0)}`} l="dormant" tone="coral" />
            <Stat v={s.dormant_n} l="dust count" tone="coral" />
          </div>
          <div style={{ display: "flex", height: 5, borderRadius: 3, overflow: "hidden", background: "rgba(255,255,255,0.05)" }} title={`${s.hours_pct}% of hours in priced games`}>
            <i style={{ width: `${s.hours_pct}%`, background: "var(--mint)" }} />
          </div>
          <div className="dim" style={{ fontSize: 9.5 }}>hours played · {s.hours_pct}% in priced titles</div>
        </>
      )}
    </Panel>
  );
}

export function LibraryPanel() {
  const g = usePoll<GamesResp>("/api/games", 300000, -2);
  const [n, setN] = useState(24);
  const all = g.data?.games ?? [];
  const [now] = useState(() => Date.now());
  const never = all.filter((x) => x.hours < 1).length;
  const dormant = all.filter((x) => x.hours >= 1 && x.rtime_last_played > 0 && now - x.rtime_last_played * 1000 > 180 * 86_400_000).length;
  const shown = all.slice(0, n);
  return (
    <Panel
      title="LIBRARY"
      sub="// by hours"
     meta={
        <span>
          <span><b className="num">{g.data?.owned ?? "—"}</b> owned</span>
          <span><b className="mint num">{all.length - never}</b> played</span>
          <span><b className="amber num">{dormant}</b> dormant</span>
          <span><b className="dim num">{never}</b> never</span>
          {n < all.length && <button className="tag ice" style={{ cursor: "pointer" }} onClick={() => setN(all.length)}>show all {all.length} ▾</button>}
          {n >= all.length && all.length > 24 && <button className="tag gray" style={{ cursor: "pointer" }} onClick={() => setN(24)}>collapse ▴</button>}
        </span>
      }
      body="flush"
    >
      {!g.data && <div style={{ padding: 8 }}><Skeleton n={3} h={60} /></div>}
      {g.error && <div style={{ padding: 8 }}><Err error={g.error} /></div>}
      <div className="lib" style={{ padding: 6 }}>
        {shown.map((x, i) => (
          <LibTile key={x.appid} g={x} rank={i < 3 ? i + 1 : undefined} now={now} />
        ))}
      </div>
    </Panel>
  );
}

export function LibTile({ g, rank, now }: { g: GameRow; rank?: number; now: number }) {
  return (
    <a href={`https://store.steampowered.com/app/${g.appid}`} target="_blank" rel="noreferrer">
      <div className="cov">
        {g.header_image ? <img src={g.header_image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : g.img_icon_url ? <img className="ic" src={iconUrl(g.appid, g.img_icon_url)} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
        {rank && <span className={`rk r${rank}`}>{rank}</span>}
        {g.hours < 1 && <span className="nv">never</span>}
      </div>
      <div className="meta">
        <b>{g.name}</b>
        <span>
          <em className={g.hours < 1 ? "never" : g.rtime_last_played && now - g.rtime_last_played * 1000 > 180 * 86_400_000 ? "dorm" : ""}>{hours(g.hours)}</em>
          <span className="dim">{daysAgo(g.rtime_last_played, now)}</span>
        </span>
        {g.genres && g.genres.length > 0 && <span className="dim" style={{ fontSize: 8.5, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", display: "block" }}>{g.genres.join(" · ")}</span>}
      </div>
    </a>
  );
}

export function RecentPanel() {
  const r = usePoll<RecentResp>("/api/recent-2week", 300000);
  const rows = r.data?.recent ?? [];
  const max = Math.max(...rows.map((x) => x.hours_2w), 1);
  return (
    <Panel title="MY 2 WEEKS" sub="// recent sessions" accent="mint" meta={<span><b>{rows.reduce((a, x) => a + x.hours_2w, 0).toFixed(1)}h</b> total</span>}>
      {r.error && <Err error={r.error} />}
      {!r.data && <Skeleton n={5} />}
      {rows.map((x) => (
        <div key={x.appid} className="row" style={{ padding: "1px 0" }}>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b></div>
          <div className="track" style={{ width: 44, flex: "none" }}><i className="mint" style={{ width: `${(x.hours_2w / max) * 100}%` }} /></div>
          <span className="num mint" style={{ fontSize: 10, width: 40, textAlign: "right" }}>{x.hours_2w}h</span>
          <span className="num dim" style={{ fontSize: 9.5, width: 46, textAlign: "right" }}>{hours(x.hours_total)}</span>
        </div>
      ))}
    </Panel>
  );
}

export function ConcurrentPanel() {
  const c = usePoll<ConcurrentResp>("/api/concurrent", 600000);
  const rows = (c.data?.concurrent ?? []).filter((x) => !/^App \d+$/.test(x.name));
  return (
    <Panel title="CONCURRENT" sub="// players now" accent="ice" meta={<span><b>{rows.length}</b> tracked</span>}>
      {c.error && <Err error={c.error} />}
      {!c.data && <Skeleton n={5} />}
      {rows.map((x) => (
        <div key={x.appid} className="row" style={{ padding: "1px 0" }}>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b></div>
          <span className="num ice" style={{ fontSize: 10.5 }}>{x.player_count.toLocaleString()}</span>
          <span className="num dim" style={{ fontSize: 9, width: 30, textAlign: "right" }}>{agoShort(x.ts)}</span>
        </div>
      ))}
    </Panel>
  );
}

function agoShort(ts: number): string {
  const h = Math.round((Date.now() / 1000 - ts) / 3600);
  return h < 1 ? "now" : h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

export function HotWeekPanel() {
  const h = usePoll<HotWeekResp>("/api/hot-week", 600000);
  // upstream returns "App <id>" when the title isn't in owned_games; hide those
  const rows = (h.data?.hot_games ?? []).filter((x) => !/^App \d+$/.test(x.name));
  const max = Math.max(...rows.map((x) => x.week_hours), 1);
  return (
    <Panel title="HOT WEEK" sub="// friends 2w" accent="violet" meta={<span><b>{rows.length}</b> games</span>}>
      {h.error && <Err error={h.error} />}
      {!h.data && <Skeleton n={3} />}
      {rows.length === 0 && h.data && <Empty>no data</Empty>}
      {rows.map((x) => (
        <div key={x.appid} className="row" style={{ padding: "1px 0" }}>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b><span>{x.players} players · mine {x.my_hours}h</span></div>
          <div className="track" style={{ width: 44, flex: "none" }}><i className="violet" style={{ width: `${(x.week_hours / max) * 100}%` }} /></div>
          <span className="num violet" style={{ fontSize: 10 }}>{x.week_hours}h</span>
        </div>
      ))}
    </Panel>
  );
}
