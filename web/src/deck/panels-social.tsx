import { useMemo, useState } from "react";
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
  type MoverRow,
  type MoversResp,
  type PlatformResp,
  type RareAchievementsResp,
  type RecentResp,
  type SharedResp,
  type HotWeekResp,
} from "../app/api";
import { Panel, Donut, Stat, Skeleton, Empty, Err, Avatar, AsciiImg } from "./kit";
import { hours, daysAgo, showTip, hideTip, tipLines, barW, pctOf, heroNum, ROW_T, HAIR } from "./fmt";

/* ------------------------------------------------------------------ *
 * Group 3 — social comparison + library
 * ------------------------------------------------------------------ */

const ROW_P = { padding: "1px 0" } as const;
const TRACK_W = { width: 44, flex: "none" } as const;
const GENRE_COLORS = ["indigo", "violet", "ice", "mint", "amber", "coral", "txt-2", "txt-4"] as const;
/** upstream returns "App <id>" when the title isn't in owned_games; hide those */
const HIDDEN_APP = /^App \d+$/;

const PLAT_LEGEND = [
  ["win", "indigo", "Win"],
  ["mac", "ice", "Mac"],
  ["lin", "violet", "Lin"],
  ["deck", "amber", "Deck"],
] as const satisfies readonly (readonly [keyof PlatformResp["platform"], string, string])[];

export function LeaderboardPanel() {
  const b = usePoll<LeaderboardsResp>("/api/leaderboards", 90000, 8);
  const [mode, setMode] = useState<"total" | "2w">("2w");
  const rows = (mode === "total" ? b.data?.leaderboard_total : b.data?.leaderboard_2weeks) ?? [];
  const max = Math.max(...rows.map((r) => (mode === "total" ? r.hours : r.two_week_hours)), 1);
  const lbAll = b.data?.leaderboard_total ?? [];
  const maxT = Math.max(...lbAll.map((r) => r.hours), 1);
  const maxW = Math.max(...(b.data?.leaderboard_2weeks ?? lbAll).map((r) => r.two_week_hours), 1);
  const leader = rows[0];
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
      {leader && (
        <>
          {heroNum(hours(mode === "total" ? leader.hours : leader.two_week_hours), `no.1 · ${leader.is_self ? "me" : leader.name}`, "amber")}
          <div style={HAIR} />
        </>
      )}
      <table className="tbl">
        <tbody>
          {rows.map((r, i) => {
            const v = mode === "total" ? r.hours : r.two_week_hours;
            return (
              <tr
                key={r.name}
                className={r.is_self ? "me" : ""}
                onMouseEnter={(e) =>
                  showTip(
                    e,
                    <>
                      <div className="dt-hd">{r.is_self ? "★ ME" : r.name} <span>rank #{i + 1}</span></div>
                      <div className="dt-row"><span className="dt-game">total</span><i className="dt-bar" style={{ width: barW(r.hours, maxT) }} /><b>{hours(r.hours)}</b></div>
                      {r.two_week_hours > 0 && (
                        <div className="dt-row"><span className="dt-game">last 2 weeks</span><i className="dt-bar" style={{ width: barW(r.two_week_hours, maxW) }} /><b>{hours(r.two_week_hours)}</b></div>
                      )}
                    </>,
                    r.is_self ? "indigo" : i < 3 ? "amber" : "ice",
                  )
                }
                onMouseLeave={hideTip}
              >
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
  const [open, setOpen] = useState<number | null>(null);
  return (
    <Panel title="SHARED" sub="// common ground" accent="violet" meta={<span><b>{s.data?.count ?? "—"}</b> games</span>}>
      {s.error && <Err error={s.error} />}
      {!s.data && <Skeleton n={6} />}
      {s.data && rows.length === 0 && <Empty>no shared games yet</Empty>}
      {rows.map((g) => {
        const max = Math.max(g.my_hours, g.friend_hours_total, 1);
        const isOpen = open === g.appid;
        return (
          <div
            key={g.appid}
            className="hbar-row"
            style={{ cursor: "pointer" }}
            onClick={() => setOpen(isOpen ? null : g.appid)}
            onMouseEnter={(e) =>
              showTip(
                e,
                <>
                  <div className="dt-hd">{g.name} <span>{g.friend_count} friends share</span></div>
                  <div className="dt-row"><span className="dt-game">me</span><i className="dt-bar" style={{ width: barW(g.my_hours, max) }} /><b>{hours(g.my_hours)}</b></div>
                  <div className="dt-row"><span className="dt-game">friends</span><i className="dt-bar" style={{ width: barW(g.friend_hours_total, max) }} /><b>{hours(g.friend_hours_total)}</b></div>
                </>,
                "violet",
              )
            }
            onMouseLeave={hideTip}
          >
            <div className="lb"><span className="ellip" style={{ fontSize: 10.5 }}>{g.name}</span></div>
            <div className="val" style={{ fontSize: 10 }}><span className="indigo">{hours(g.my_hours)}</span> <span className="dim">vs</span> <span className="violet">{hours(g.friend_hours_total)}</span></div>
            <div className="dual">
              <i className="me" style={{ width: `${(g.my_hours / max) * 100}%` }} />
              <i className="fr" style={{ width: `${(g.friend_hours_total / max) * 100}%` }} />
            </div>
            <div className="dim" style={{ gridColumn: "1 / -1", fontSize: 9.5, marginTop: -2 }}>
              {isOpen ? "▾" : "▸"} {g.friend_count} friends · top {g.friends[0]?.name ?? "—"} {hours(g.friends[0]?.hours ?? 0)}
            </div>
            {isOpen &&
              g.friends.slice(0, 8).map((f, fi) => (
                <div
                  key={fi}
                  className="dim"
                  style={{ gridColumn: "1 / -1", fontSize: 9.5, display: "flex", justifyContent: "space-between", gap: 8, paddingLeft: 10 }}
                  onMouseEnter={(e) => showTip(e, tipLines(`${f.name}\n${hours(f.hours)} · ${g.name}`), "violet")}
                  onMouseLeave={hideTip}
                >
                  <span className="ellip" style={{ minWidth: 0 }}>{f.name}</span>
                  <span className="num" style={{ flex: "none" }}>{hours(f.hours)}</span>
                </div>
              ))}
          </div>
        );
      })}
    </Panel>
  );
}

export function AchievePanel() {
  const a = usePoll<AchieveCompareResp>("/api/achieve-compare", 600000);
  const rows = a.data?.ladder ?? [];
  // hero: my completion when ranked, else the ladder leader
  const focus = rows.find((l) => l.is_self) ?? rows[0];
  const focusPct = focus ? (focus.total ? (focus.achieved / focus.total) * 100 : 0) : 0;
  return (
    <Panel title="ACHIEVE" sub={`// ${a.data?.game ?? "…"}`} accent="amber" meta={<span><b>{rows[0]?.total ?? "—"}</b> total</span>}>
      {a.error && <Err error={a.error} />}
      {!a.data && <Skeleton n={5} />}
      {focus && (
        <>
          {heroNum(`${focusPct.toFixed(0)}%`, focus.is_self ? "my completion" : "top completion", "amber", `${focus.achieved}/${focus.total} achievements`)}
          <div style={HAIR} />
        </>
      )}
      {rows.slice(0, 6).map((l, i) => {
        const pct = l.total ? (l.achieved / l.total) * 100 : 0;
        return (
          <div
            key={l.name}
            className="row"
            style={ROW_P}
            onMouseEnter={(e) =>
              showTip(
                e,
                <>
                  <div className="dt-hd">{l.is_self ? "★ ME" : l.name} <span>{pct.toFixed(0)}%</span></div>
                  <div className="dt-row"><span className="dt-game">achievements</span><i className="dt-bar" style={{ width: barW(pct, 100) }} /><b>{l.achieved}/{l.total}</b></div>
                </>,
                l.is_self ? "indigo" : "amber",
              )
            }
            onMouseLeave={hideTip}
          >
            <span className="num dim" style={{ width: 12, color: i < 3 ? "var(--amber)" : undefined, fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</span>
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
      {rows[0] && (
        <>
          {heroNum(`${rows[0].pct}%`, "rarest unlock", "ice", rows[0].label)}
          <div style={HAIR} />
        </>
      )}
      {rows.map((x) => (
        <div
          key={`${x.game}-${x.apiname}`}
          className="row"
          style={ROW_P}
          onMouseEnter={(e) => showTip(e, tipLines(`${x.label}\n${x.game}\nglobal unlock ${x.pct}% · ${x.days_ago > 0 ? `${x.days_ago}d ago` : "today"}`), "amber")}
          onMouseLeave={hideTip}
        >
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.label}</b><span className="ellip">{x.game}</span></div>
          <span className="num amber" style={{ fontSize: 10, width: 34, textAlign: "right" }}>{x.pct}%</span>
          <span className="num dim" style={{ fontSize: 9.5, width: 36, textAlign: "right" }}>{x.days_ago}d</span>
        </div>
      ))}
    </Panel>
  );
}

/* One shared row shape for gainers/losers — only accent, edge stripe, label and
 * the sign of the delta differ. */
function MoverRowView({ x, kind, max2w }: { x: MoverRow; kind: "gain" | "lose"; max2w: number }) {
  const gain = kind === "gain";
  return (
    <div
      className="row"
      style={{ padding: "1px 0", boxShadow: `inset 2px 0 0 var(--${gain ? "mint" : "coral"})`, ...ROW_T }}
      onMouseEnter={(e) =>
        showTip(
          e,
          <>
            <div className="dt-hd">{x.name} <span>{gain ? "gainer" : "loser"}</span></div>
            <div className="dt-row"><span className="dt-game">2 weeks</span><i className="dt-bar" style={{ width: barW(x.now_2w, max2w) }} /><b>{hours(x.now_2w)}</b></div>
            <div className="dt-row dim"><span className="dt-game">prev 2w {hours(x.prev_2w)} · total {hours(x.prev_total)} → {hours(x.now_total)} ({x.d_total >= 0 ? "+" : ""}{hours(x.d_total)})</span></div>
          </>,
          gain ? "mint" : "coral",
        )
      }
      onMouseLeave={hideTip}
    >
      <span className="ellip" style={{ flex: 1, fontSize: 10.5 }}>{x.name}</span>
      <span className={`num ${gain ? "mint" : "coral"}`} style={{ fontSize: 10 }}>{gain ? "+" : ""}{hours(x.d_total)}</span>
      <span className="num dim" style={{ fontSize: 9.5, width: 40, textAlign: "right" }}>{hours(x.now_total)}</span>
    </div>
  );
}

export function MoversPanel() {
  const m = usePoll<MoversResp>("/api/movers", 600000);
  const g = m.data?.gainers.slice(0, 5) ?? [];
  const l = m.data?.losers.slice(0, 5) ?? [];
  const max2w = Math.max(...[...g, ...l].map((x) => x.now_2w), 1);
  return (
    <Panel title="MOVERS" sub="// 2w delta" accent="coral" meta={<span>{m.data?.prev?.slice(5)} → {m.data?.as_of?.slice(5)}</span>}>
      {m.error && <Err error={m.error} />}
      {!m.data && <Skeleton n={5} />}
      {m.data && g.length === 0 && l.length === 0 && <Empty>no change between snapshots</Empty>}
      {g[0] && (
        <>
          {heroNum(`+${hours(g[0].d_total)}`, `top gainer · ${g[0].name}`, "mint")}
          <div style={HAIR} />
        </>
      )}
      {g.map((x) => <MoverRowView key={`g${x.appid}`} x={x} kind="gain" max2w={max2w} />)}
      {l.map((x) => <MoverRowView key={`l${x.appid}`} x={x} kind="lose" max2w={max2w} />)}
    </Panel>
  );
}

export function GenresPanel() {
  const g = usePoll<GenresResp>("/api/genres", 600000);
  const mix = (g.data?.mix ?? []).slice(0, 8);
  const total = mix.reduce((a, x) => a + x.hours, 0) || 1;
  return (
    <Panel title="GENRES" sub="// hours-weighted" accent="violet">
      {g.error && <Err error={g.error} />}
      {!g.data && <Skeleton n={4} h={30} />}
      {g.data && (
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Donut size={68} thickness={7} center={`${mix.length ? pctOf(mix[0].hours, total) : 0}%`} label={mix[0]?.genre ?? "—"} slices={mix.map((x, i) => ({ value: x.hours, color: `var(--${GENRE_COLORS[i % GENRE_COLORS.length]})`, title: `${x.genre} ${x.hours}h` }))} />
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
            {mix.map((x, i) => (
              <div key={x.genre} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5 }}>
                <i style={{ width: 7, height: 7, borderRadius: 2, background: `var(--${GENRE_COLORS[i % GENRE_COLORS.length]})`, flex: "none" }} />
                <span className="ellip" style={{ flex: 1, color: "var(--txt-2)" }}>{x.genre}</span>
                <span className="num" style={{ fontSize: 10 }}>{pctOf(x.hours, total)}%</span>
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
              { value: pf.deck.hours, color: "var(--amber)", title: `Deck ${pf.deck.hours}h` },
            ]}
          />
          <div style={{ display: "flex", gap: 12, justifyContent: "center", fontSize: 10 }}>
            {PLAT_LEGEND.map(([k, c, n]) => (
              <span key={k} className="dim"><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: `var(--${c})`, marginRight: 4 }} />{n} <b className="num" style={{ color: "var(--txt)" }}>{pf[k].hours}h</b></span>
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
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {heroNum(`$${s.value_usd.toFixed(0)}`, "library value", "amber", <>of <s className="num" style={{ textDecorationColor: "var(--coral)" }}>${s.list_usd.toFixed(0)}</s></>)}
            <span className="tag amber" style={{ marginLeft: "auto" }}>saved ${s.saved_usd.toFixed(0)}</span>
          </div>
          <div className="stat-row">
            <Stat v={`$${s.usd_per_hour.toFixed(2)}`} l="per hour" tone="mint" />
            <Stat v={hours(s.hours)} l="hours" tone="ice" />
            <Stat v={`$${s.dormant_usd.toFixed(0)}`} l="dormant" tone="coral" />
            <Stat v={s.dormant_n} l="dust count" tone="coral" />
          </div>
          <div
            style={{ display: "flex", height: 6, borderRadius: 3, overflow: "hidden", background: "rgba(255,255,255,0.05)" }}
            onMouseEnter={(e) => showTip(e, tipLines(`hours distribution\n${s.hours_pct}% of hours in priced games`), "mint")}
            onMouseLeave={hideTip}
          >
            <i style={{ width: `${s.hours_pct}%`, background: "linear-gradient(90deg, var(--mint), var(--ice))" }} />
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
  const all = useMemo(() => g.data?.games ?? [], [g.data]);
  const [now] = useState(() => Date.now());
  const { never, dormant } = useMemo(() => ({
    never: all.filter((x) => x.hours < 1).length,
    dormant: all.filter((x) => x.hours >= 1 && x.rtime_last_played > 0 && now - x.rtime_last_played * 1000 > 180 * 86_400_000).length,
  }), [all, now]);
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
          <LibTile key={x.appid} g={x} rank={i < 3 ? i + 1 : undefined} now={now} maxH={all[0]?.hours ?? 1} top10={i < 10} />
        ))}
      </div>
    </Panel>
  );
}

function LibTile({ g, rank, now, maxH = 0, top10 = false }: { g: GameRow; rank?: number; now: number; maxH?: number; top10?: boolean }) {
  // case #058 (ASCII Logo, 2D take): decode the cover to ascii lazily —
  // only after the first hover, so 209 tiles never decode upfront
  const [wantAscii, setWantAscii] = useState(false);
  return (
    <a
      href={`https://store.steampowered.com/app/${g.appid}`}
      target="_blank"
      rel="noreferrer"
      style={{ borderRadius: "var(--radius-lg, 8px)", boxShadow: "var(--shadow-1, none)" }}
      onMouseEnter={(e) => {
        setWantAscii(true);
        showTip(
          e,
          <>
            <div className="dt-hd">{g.name} <span>{rank ? `#${rank}` : `app ${g.appid}`}</span></div>
            <div className="dt-row"><span className="dt-game">played</span><i className="dt-bar" style={{ width: barW(g.hours, maxH) }} /><b>{hours(g.hours)}</b></div>
            <div className="dt-row dim"><span className="dt-game">last played {daysAgo(g.rtime_last_played, now)}</span></div>
            {g.genres && g.genres.length > 0 && <div className="dt-sub">{g.genres.slice(0, 2).join(" · ")}</div>}
          </>,
          top10 ? "amber" : "ice",
        );
      }}
      onMouseLeave={hideTip}
    >
      <div className="cov">
        {g.header_image ? <img src={g.header_image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : g.img_icon_url ? <img className="ic" src={iconUrl(g.appid, g.img_icon_url)} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
        {wantAscii && g.header_image && <AsciiImg src={g.header_image} cols={30} rows={14} className="cov-ascii" />}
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
    <Panel title="MY 2 WEEKS" sub="// recent sessions" accent="mint" meta={<span><b>{rows.length}</b> games</span>}>
      {r.error && <Err error={r.error} />}
      {!r.data && <Skeleton n={5} />}
      {rows[0] && (
        <>
          {heroNum(`${rows.reduce((a, x) => a + x.hours_2w, 0).toFixed(1)}h`, "played · 2 weeks", "mint")}
          <div style={HAIR} />
        </>
      )}
      {rows.map((x) => (
        <div
          key={x.appid}
          className="row"
          style={ROW_P}
          onMouseEnter={(e) =>
            showTip(
              e,
              <>
                <div className="dt-hd">{x.name}</div>
                <div className="dt-row"><span className="dt-game">2 weeks</span><i className="dt-bar" style={{ width: barW(x.hours_2w, max) }} /><b>{x.hours_2w}h</b></div>
                <div className="dt-row dim"><span className="dt-game">all time {hours(x.hours_total)}</span></div>
              </>,
              "mint",
            )
          }
          onMouseLeave={hideTip}
        >
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b></div>
          <div className="track" style={TRACK_W}><i className="mint" style={{ width: `${(x.hours_2w / max) * 100}%` }} /></div>
          <span className="num mint" style={{ fontSize: 10, width: 40, textAlign: "right" }}>{x.hours_2w}h</span>
          <span className="num dim" style={{ fontSize: 9.5, width: 46, textAlign: "right" }}>{hours(x.hours_total)}</span>
        </div>
      ))}
    </Panel>
  );
}

export function ConcurrentPanel() {
  const c = usePoll<ConcurrentResp>("/api/concurrent", 600000);
  const rows = (c.data?.concurrent ?? []).filter((x) => !HIDDEN_APP.test(x.name));
  const totalPlayers = rows.reduce((a, x) => a + x.player_count, 0);
  return (
    <Panel title="CONCURRENT" sub="// players now" accent="ice" meta={<span><b>{rows.length}</b> tracked</span>}>
      {c.error && <Err error={c.error} />}
      {!c.data && <Skeleton n={5} />}
      {rows[0] && (
        <>
          {heroNum(totalPlayers.toLocaleString(), "players tracked", "ice")}
          <div style={HAIR} />
        </>
      )}
      {rows.map((x) => (
        <div
          key={x.appid}
          className="row"
          style={ROW_P}
          onMouseEnter={(e) =>
            showTip(
              e,
              <>
                <div className="dt-hd">{x.name} <span>{agoShort(x.ts)}</span></div>
                <div className="dt-row"><span className="dt-game">players now</span><b>{x.player_count.toLocaleString()}</b></div>
                <div className="dt-row dim"><span className="dt-game">app {x.appid}</span></div>
              </>,
              "ice",
            )
          }
          onMouseLeave={hideTip}
        >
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
  const rows = (h.data?.hot_games ?? []).filter((x) => !HIDDEN_APP.test(x.name));
  const max = Math.max(...rows.map((x) => x.week_hours), 1);
  return (
    <Panel title="HOT WEEK" sub="// friends 2w" accent="violet" meta={<span><b>{rows.length}</b> games</span>}>
      {h.error && <Err error={h.error} />}
      {!h.data && <Skeleton n={3} />}
      {rows.length === 0 && h.data && <Empty>no data</Empty>}
      {rows[0] && (
        <>
          {heroNum(`${rows[0].week_hours}h`, "hottest · 2 weeks", "violet", `${rows[0].players} players`)}
          <div style={HAIR} />
        </>
      )}
      {rows.map((x) => (
        <div
          key={x.appid}
          className="row"
          style={ROW_P}
          onMouseEnter={(e) =>
            showTip(
              e,
              <>
                <div className="dt-hd">{x.name} <span>{x.players} players</span></div>
                <div className="dt-row"><span className="dt-game">friends this week</span><i className="dt-bar" style={{ width: barW(x.week_hours, max) }} /><b>{x.week_hours}h</b></div>
                {x.my_hours > 0 && <div className="dt-row dim"><span className="dt-game">mine {hours(x.my_hours)}</span></div>}
              </>,
              "violet",
            )
          }
          onMouseLeave={hideTip}
        >
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b><span>{x.players} players · mine {x.my_hours}h</span></div>
          <div className="track" style={TRACK_W}><i className="violet" style={{ width: `${(x.week_hours / max) * 100}%` }} /></div>
          <span className="num violet" style={{ fontSize: 10 }}>{x.week_hours}h</span>
        </div>
      ))}
    </Panel>
  );
}
