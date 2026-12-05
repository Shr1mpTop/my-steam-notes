import { useMemo, type ReactNode } from "react";
import {
  usePoll,
  fmtDate,
  type BansResp,
  type CoplayResp,
  type CountriesResp,
  type LevelsResp,
  type NewsPulseResp,
  type NewsResp,
  type RecordsResp,
  type SweepsResp,
  type StatusResp,
} from "../app/api";
import { Panel, HBars, Donut, Skeleton, Empty, Err, Avatar } from "./kit";
import { hours, minutes, ago, showTip, hideTip, tipLines, tipBar, pctOf, heroNum, ROW_T, HAIR, SECT, type Tone } from "./fmt";
import type { SweepRow } from "../app/api";

/* ------------------------------------------------------------------ *
 * Group 4 — world + feed
 * ------------------------------------------------------------------ */

const CC_FLAG: Record<string, string> = { CN: "🇨🇳", US: "🇺🇸", FR: "🇫🇷", DZ: "🇩🇿", CA: "🇨🇦", GB: "🇬🇧", DE: "🇩🇪", JP: "🇯🇵", KR: "🇰🇷", SG: "🇸🇬", AU: "🇦🇺", RU: "🇷🇺", HK: "🇭🇰", TW: "🇹🇼", "??": "UNKNOWN" };
const flag = (cc: string): string => CC_FLAG[cc] ?? cc;
const CC_DONUT = ["txt-4", "coral", "ice", "mint", "amber", "violet"] as const;
const ROW_P = { padding: "1px 0" } as const;

/** hours on record — sweep may carry either unit */
const sweepHours = (x: SweepRow): number => x.total_hours ?? x.total_minutes / 60;

/* Attaches the global DataTip to kit components that don't forward mouse
 * events (Stat / Donut). display:grid keeps the child stretched exactly as
 * it was as a direct grid/flex item, so layout is untouched. */
function TipWrap({ tip, accent, children }: { tip: ReactNode; accent?: string; children: ReactNode }) {
  return (
    <div style={{ display: "grid" }} onMouseEnter={(e) => showTip(e, tip, accent)} onMouseLeave={hideTip}>
      {children}
    </div>
  );
}

export function NewsPanel({ limit = 18 }: { limit?: number }) {
  const n = usePoll<NewsResp>(`/api/news?limit=${limit}`, 600000, -1);
  const p = usePoll<NewsPulseResp>("/api/news-pulse", 600000);
  const rows = useMemo(() => [...(n.data?.news ?? [])].sort((a, b) => b.date - a.date).slice(0, limit), [n.data, limit]);
  const srcMax = Math.max(...(p.data?.sources ?? []).map((s) => s.n), 1);
  return (
    <Panel title="NEWS" sub="// updates feed" accent="ice" scroll meta={<span><b>{n.data?.count ?? "—"}</b> items</span>}>
      {n.error && <Err error={n.error} />}
      {!n.data && <Skeleton n={8} />}
      <div className="news">
        {rows.map((x, i) => (
          <a key={`${x.appid}-${x.date}-${i}`} href={x.url} target="_blank" rel="noreferrer"
            onMouseEnter={(e) => showTip(e, (
              <>
                <div className="dt-hd">{x.title}</div>
                <div className="dt-row"><span className="dt-game">{x.game_name}</span><b>{new Date(x.date * 1000).toLocaleDateString("zh-CN")}</b></div>
                <div className="dt-row dim"><span className="dt-game">{x.update_type || "Update"}</span></div>
                <div className="dt-sub">appid {x.appid} · click opens the post</div>
              </>
            ), "ice")}
            onMouseLeave={hideTip}>
            <span className="bd">{(x.game_name || "?").charAt(0)}</span>
            <div style={{ minWidth: 0 }}>
              <div className="tt">{x.title}</div>
              <div className="sub">{x.game_name} · {x.update_type || "Update"}</div>
            </div>
            <span className="dt">{fmtDate(x.date)}</span>
          </a>
        ))}
      </div>
      {p.data && (
        <>
          <div style={{ ...HAIR, margin: "2px 0 0" }} />
          <div style={{ ...SECT, marginTop: 4 }}>sources</div>
          <HBars rows={p.data.sources.slice(0, 4).map((s) => ({ key: s.src, label: s.src, value: s.n, right: s.n, color: "ice" }))} max={srcMax} />
        </>
      )}
    </Panel>
  );
}

export function RecordsPanel() {
  const r = usePoll<RecordsResp>("/api/records", 600000);
  const d = r.data;
  // per superlative: category + holder + exact value, plus a DataTip with the
  // full name / exact figures (never fabricated — "—" when the record is absent)
  const recs: { tone?: Tone; cat: string; name: ReactNode; val: ReactNode; tip: ReactNode }[] = d ? [
    {
      tone: "mint",
      cat: "most hours",
      name: d.most_hours?.name ?? "—",
      val: hours(d.most_hours?.hours ?? 0),
      tip: (<>
        <div className="dt-hd">most hours · lifetime</div>
        <div className="dt-row"><span className="dt-game">{d.most_hours?.name ?? "—"}</span><b>{d.most_hours ? hours(d.most_hours.hours) : "—"}</b></div>
      </>),
    },
    {
      tone: "violet",
      cat: "biggest library",
      name: d.biggest_library?.name ?? "—",
      val: `${d.biggest_library?.game_count ?? 0} games`,
      tip: (<>
        <div className="dt-hd">biggest library</div>
        <div className="dt-row"><span className="dt-game">{d.biggest_library?.name ?? "—"}</span><b>{d.biggest_library ? `${d.biggest_library.game_count} games` : "—"}</b></div>
      </>),
    },
    {
      tone: "amber",
      cat: "night owl",
      name: d.top_night_owl?.name ?? "—",
      val: `${d.top_night_owl?.night_hours ?? 0}h`,
      tip: (<>
        <div className="dt-hd">night owl</div>
        <div className="dt-row"><span className="dt-game">{d.top_night_owl?.name ?? "—"}</span><b>{d.top_night_owl ? `${d.top_night_owl.night_hours}h` : "—"}</b></div>
      </>),
    },
    {
      tone: "ice",
      cat: "highest level",
      name: d.highest_level?.name ?? "—",
      val: `${d.highest_level?.player_level ?? 0}`,
      tip: (<>
        <div className="dt-hd">highest level</div>
        <div className="dt-row"><span className="dt-game">{d.highest_level?.name ?? "—"}</span><b>{d.highest_level?.player_level != null ? `lvl ${d.highest_level.player_level}` : "—"}</b></div>
      </>),
    },
    {
      cat: "oldest friend",
      name: d.oldest_friendship?.name ?? "—",
      val: `${d.oldest_friendship?.days ?? 0}d`,
      tip: (<>
        <div className="dt-hd">oldest friendship</div>
        <div className="dt-row"><span className="dt-game">{d.oldest_friendship?.name ?? "—"}</span><b>{d.oldest_friendship ? `${d.oldest_friendship.days}d` : "—"}</b></div>
        {d.oldest_friendship?.friend_since ? <div className="dt-row dim"><span className="dt-game">friend since {new Date(d.oldest_friendship.friend_since * 1000).getFullYear()}</span></div> : null}
      </>),
    },
    {
      tone: "coral",
      cat: "hot this week",
      name: d.hot_game_this_week?.name ?? "—",
      val: `${d.hot_game_this_week?.week_hours ?? 0}h`,
      tip: (<>
        <div className="dt-hd">hot this week</div>
        <div className="dt-row"><span className="dt-game">{d.hot_game_this_week?.name ?? "—"}</span><b>{d.hot_game_this_week?.week_hours != null ? `${d.hot_game_this_week.week_hours}h` : "—"}</b></div>
        <div className="dt-row dim"><span className="dt-game">{d.hot_game_this_week?.players != null ? `${d.hot_game_this_week.players} players` : "—"}</span></div>
      </>),
    },
  ] : [];
  return (
    <Panel title="RECORDS" sub="// superlatives" accent="amber">
      {r.error && <Err error={r.error} />}
      {!d && <Skeleton n={4} h={30} />}
      {d && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          {recs.map((x, i) => (
            <TipWrap key={i} accent={x.tone ?? "indigo"} tip={x.tip}>
              <div
                style={{
                  minWidth: 0,
                  background: "var(--glass, rgba(255,255,255,0.03))",
                  border: "1px solid var(--line)",
                  borderLeft: x.tone ? `2px solid var(--${x.tone})` : undefined,
                  borderRadius: "var(--radius-lg, 8px)",
                  padding: "5px 8px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 1,
                  overflow: "hidden",
                }}
              >
                <span style={{ ...SECT, color: x.tone ? `var(--${x.tone})` : undefined }}>{x.cat}</span>
                <span className="ellip" style={{ fontSize: 12, fontWeight: 700, color: "var(--txt-hi, #fff)" }}>{x.name}</span>
                <span className="num dim" style={{ fontSize: 9.5 }}>{x.val}</span>
              </div>
            </TipWrap>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function LevelsPanel() {
  const l = usePoll<LevelsResp>("/api/levels", 600000);
  const rows = (l.data?.levels ?? []).slice(0, 10);
  const max = Math.max(...rows.map((x) => x.player_level), 1);
  return (
    <Panel title="LEVELS" sub="// ladder" accent="amber" meta={<span><b>{l.data?.count ?? "—"}</b> ranked</span>}>
      {l.error && <Err error={l.error} />}
      {!l.data && <Skeleton n={6} />}
      {l.data && (
        <>
          {heroNum(l.data.my_level != null ? String(l.data.my_level) : "—", "my steam level", "amber")}
          <div style={HAIR} />
        </>
      )}
      {rows.map((x, i) => (
        <div key={x.steamid} className="row" style={ROW_P}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{x.name} <span>#{i + 1}</span></div>
              <div className="dt-row"><span className="dt-game">level {x.player_level} · {x.badges_count} badges</span><i className="dt-bar" style={{ width: tipBar(x.player_xp, Math.max(1, x.player_xp + x.xp_to_level_up)) }} /><b>{x.player_xp.toLocaleString()} xp</b></div>
              <div className="dt-row dim"><span className="dt-game">to next level</span><b>{x.xp_to_level_up.toLocaleString()} xp</b></div>
            </>
          ), i < 3 ? "amber" : "ice")}
          onMouseLeave={hideTip}>
          <span className="num dim" style={{ width: 12, color: i < 3 ? "var(--amber)" : undefined, fontWeight: i < 3 ? 700 : 400 }}>{i + 1}</span>
          {Avatar(x.avatar, x.name)}
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b><span>{x.badges_count} badges · {x.player_xp.toLocaleString()} xp</span></div>
          <div className="track" style={{ width: 36, flex: "none" }}><i className="amber" style={{ width: `${(x.player_level / max) * 100}%` }} /></div>
          <span className="num amber" style={{ fontSize: 10.5, width: 24, textAlign: "right" }}>{x.player_level}</span>
        </div>
      ))}
    </Panel>
  );
}

export function CountriesPanel() {
  const c = usePoll<CountriesResp>("/api/countries", 600000);
  const rows = c.data?.countries ?? [];
  const total = rows.reduce((a, x) => a + x.friends, 0) || 1;
  const ccMax = Math.max(...rows.map((x) => x.friends), 1);
  return (
    <Panel title="COUNTRIES" sub="// friends" accent="ice">
      {c.error && <Err error={c.error} />}
      {!c.data && <Skeleton n={3} h={30} />}
      {c.data && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <TipWrap accent="violet" tip={tipLines(`cc share · ${total} friends\n${rows.slice(0, 4).map((x) => `${flag(x.cc)} ${x.cc} · ${x.friends} · ${pctOf(x.friends, total)}%`).join("\n")}`)}>
            <Donut size={56} thickness={6} center={`${rows[0] ? pctOf(rows[0].friends, total) : 0}%`} label={rows[0]?.cc} slices={rows.map((x, i) => ({ value: x.friends, color: `var(--${CC_DONUT[i % CC_DONUT.length]})` }))} />
          </TipWrap>
          <div style={{ flex: 1, display: "grid", gap: 1 }}>
            {rows.slice(0, 5).map((x) => (
              <div key={x.cc} style={{ display: "flex", fontSize: 10.5, gap: 6 }}
                onMouseEnter={(e) => showTip(e, (
                  <>
                    <div className="dt-hd">{flag(x.cc)} {x.cc} <span>{pctOf(x.friends, total)}%</span></div>
                    <div className="dt-row"><span className="dt-game">friends</span><i className="dt-bar" style={{ width: tipBar(x.friends, ccMax) }} /><b>{x.friends}</b></div>
                    <div className="dt-sub">of {total} friends total</div>
                  </>
                ), "violet")}
                onMouseLeave={hideTip}>
                <span style={{ width: 22 }}>{flag(x.cc)}</span><span className="dim">{x.cc}</span><span className="num" style={{ marginLeft: "auto" }}>{x.friends}</span><span className="num dim" style={{ width: 30, textAlign: "right" }}>{pctOf(x.friends, total)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

export function BansPanel() {
  const b = usePoll<BansResp>("/api/bans", 600000);
  const f = b.data?.flagged_friends ?? [];
  return (
    <Panel title="BANS" sub="// registry" accent="coral" meta={<span><b>{b.data?.checked ?? "—"}</b> checked</span>}>
      {b.error && <Err error={b.error} />}
      {!b.data && <Skeleton n={2} />}
      {b.data && (
        <>
          {heroNum(String(b.data.flagged), "flagged accounts", b.data.flagged ? "coral" : "mint")}
          <div style={HAIR} />
        </>
      )}
      {b.data && f.length === 0 && <Empty>clean · no flags</Empty>}
      {f.map((x) => (
        <div key={x.steamid} className="row" style={{ padding: "1px 0", boxShadow: "inset 2px 0 0 var(--coral)", ...ROW_T }}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{x.name} <span>{x.days_since_last_ban}d ago</span></div>
              <div className="dt-row"><span className="dt-game">VAC bans</span><b>×{x.num_vac_bans}</b></div>
              <div className="dt-row"><span className="dt-game">game bans</span><b>×{x.num_game_bans}</b></div>
              <div className={`dt-row${x.community_banned ? "" : " dim"}`}><span className="dt-game">{x.community_banned ? "community banned" : "community clean"}</span></div>
              <div className={`dt-row${x.economy_ban ? "" : " dim"}`}><span className="dt-game">economy · {x.economy_ban || "—"}</span></div>
              <div className="dt-sub">{x.steamid}</div>
            </>
          ), "coral")}
          onMouseLeave={hideTip}>
          {Avatar(x.avatar, x.name)}
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b><span>{x.vac_banned ? "VAC" : x.num_game_bans ? "game ban" : x.community_banned ? "community" : "economy"} · {x.days_since_last_ban}d ago</span></div>
          <span className="tag coral">{x.vac_banned ? `VAC ×${x.num_vac_bans}` : x.num_game_bans ? `GB ×${x.num_game_bans}` : "flag"}</span>
        </div>
      ))}
    </Panel>
  );
}

export function SweepsPanel() {
  const s = usePoll<SweepsResp>("/api/sweeps", 120000);
  const rows = [...(s.data?.sweeps ?? [])].sort((a, b) => sweepHours(b) - sweepHours(a)).slice(0, 8);
  const ok = (s.data?.sweeps ?? []).filter((x) => x.status === "ok").length;
  const gMax = Math.max(...rows.map((x) => x.game_count), 1);
  return (
    <Panel title="LIBRARY SCANS" sub="// friends' games" accent="violet" meta={<span><b>{s.data?.count ?? "—"}</b> known</span>}>
      {s.error && <Err error={s.error} />}
      {!s.data && <Skeleton n={6} />}
      {s.data && (
        <>
          {heroNum(`${ok}/${s.data.count}`, "sweeps ok", ok === s.data.count ? "mint" : "violet")}
          <div style={HAIR} />
        </>
      )}
      {rows.map((x) => (
        <div key={x.steamid} className="row" style={{ padding: "1px 0", boxShadow: x.status === "ok" ? undefined : "inset 2px 0 0 var(--violet)", ...ROW_T }}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{x.name} <span>{x.status}</span></div>
              <div className="dt-row"><span className="dt-game">{x.game_count} games</span><i className="dt-bar" style={{ width: tipBar(x.game_count, gMax) }} /><b>{minutes(x.total_minutes)}</b></div>
              <div className="dt-row dim"><span className="dt-game">last sweep</span><b>{ago(x.last_sweep)}</b></div>
              <div className="dt-sub">{x.steamid}</div>
            </>
          ), x.status === "ok" ? "mint" : "violet")}
          onMouseLeave={hideTip}>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b><span>{x.game_count} games</span></div>
          <span className="num" style={{ fontSize: 10, width: 56, textAlign: "right" }}>{hours(sweepHours(x))}</span>
          <span className={`live-dot${x.status === "ok" ? "" : " off"}`} />
        </div>
      ))}
    </Panel>
  );
}

export function CoplayPanel() {
  const c = usePoll<CoplayResp>("/api/coplay", 600000);
  const rows = c.data?.moments ?? [];
  const fMax = Math.max(...rows.map((m) => m.friends), 1);
  return (
    <Panel title="CO-PLAY" sub="// 30d together" accent="mint" meta={<span><b>{c.data?.total_30d ?? "—"}</b> moments</span>}>
      {c.error && <Err error={c.error} />}
      {!c.data && <Skeleton n={3} />}
      {c.data && rows.length === 0 && <Empty>no co-play in 30d</Empty>}
      {rows.slice(0, 6).map((m) => (
        <div key={`${m.d}-${m.h}-${m.name}`} className="row" style={ROW_P}
          onMouseEnter={(e) => showTip(e, (
            <>
              <div className="dt-hd">{m.d} · {m.h}:00 <span>{m.friends} friends</span></div>
              <div className="dt-row"><span className="dt-game">{m.name}</span><i className="dt-bar" style={{ width: tipBar(m.friends, fMax) }} /><b>{m.friends}</b></div>
              <div className="dt-row dim"><span className="dt-game">my polls ×{m.my_polls}</span></div>
            </>
          ), "violet")}
          onMouseLeave={hideTip}>
          <span className="num dim" style={{ fontSize: 9.5, width: 60 }}>{m.d.slice(5)} {m.h}:00</span>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{m.name}</b></div>
          <span className="tag mint">{m.friends} friends</span>
        </div>
      ))}
    </Panel>
  );
}

export function TableStatsPanel() {
  const st = usePoll<StatusResp>("/api/status", 30000, -1);
  const counts = st.data?.counts;
  const rows = counts ? Object.entries(counts).sort((a, b) => b[1] - a[1]) : [];
  const max = Math.max(...rows.map((x) => x[1]), 1);
  const totalRows = rows.reduce((a, x) => a + x[1], 0);
  return (
    <Panel title="TABLE STATS" sub="// rows" accent="indigo" meta={<span>{st.data?.db?.split("/").pop()}</span>}>
      {st.error && <Err error={st.error} />}
      {!rows.length && <Skeleton n={5} />}
      {rows.length > 0 && (
        <>
          {heroNum(totalRows.toLocaleString(), "rows · all tables", "indigo")}
          <div style={HAIR} />
        </>
      )}
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 10, alignItems: "center" }}>
          <span className="ellip" style={{ fontFamily: "var(--mono)", color: "var(--txt-2)" }}>{k}</span>
          <span className="num" style={{ fontSize: 10 }}>{v.toLocaleString()}</span>
          <div className="track" style={{ gridColumn: "1 / -1" }}><i style={{ width: `${Math.max(1, (Math.log(v + 1) / Math.log(max + 1)) * 100)}%` }} /></div>
        </div>
      ))}
    </Panel>
  );
}
