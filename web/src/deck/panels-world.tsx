import { useMemo } from "react";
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
import { Panel, HBars, Donut, Stat, Skeleton, Empty, Err, Avatar } from "./kit";
import { hours } from "./fmt";

/* ------------------------------------------------------------------ *
 * Group 4 — world + feed
 * ------------------------------------------------------------------ */

const CC_FLAG: Record<string, string> = { CN: "🇨🇳", US: "🇺🇸", FR: "🇫🇷", DZ: "🇩🇿", CA: "🇨🇦", GB: "🇬🇧", DE: "🇩🇪", JP: "🇯🇵", KR: "🇰🇷", SG: "🇸🇬", AU: "🇦🇺", RU: "🇷🇺", HK: "🇭🇰", TW: "🇹🇼", "??": "UNKNOWN" };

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
          <a key={`${x.appid}-${x.date}-${i}`} href={x.url} target="_blank" rel="noreferrer">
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
          <div className="dim" style={{ fontSize: 9, textTransform: "uppercase", letterSpacing: "0.1em", marginTop: 4 }}>sources</div>
          <HBars rows={p.data.sources.slice(0, 4).map((s) => ({ key: s.src, label: s.src, value: s.n, right: s.n, color: "ice" }))} max={srcMax} />
        </>
      )}
    </Panel>
  );
}

export function RecordsPanel() {
  const r = usePoll<RecordsResp>("/api/records", 600000);
  const d = r.data;
  return (
    <Panel title="RECORDS" sub="// superlatives" accent="amber">
      {r.error && <Err error={r.error} />}
      {!d && <Skeleton n={4} h={30} />}
      {d && (
        <div className="stat-row" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <Stat v={<span style={{ fontSize: 11 }}>{d.most_hours?.name ?? "—"}</span>} l={`most hours · ${hours(d.most_hours?.hours ?? 0)}`} tone="mint" />
          <Stat v={<span style={{ fontSize: 11 }}>{d.biggest_library?.name ?? "—"}</span>} l={`biggest library · ${d.biggest_library?.game_count ?? 0}`} tone="violet" />
          <Stat v={<span style={{ fontSize: 11 }}>{d.top_night_owl?.name ?? "—"}</span>} l={`night owl · ${d.top_night_owl?.night_hours ?? 0}h`} tone="amber" />
          <Stat v={<span style={{ fontSize: 11 }}>{d.highest_level?.name ?? "—"}</span>} l={`highest level · ${d.highest_level?.player_level ?? 0}`} tone="ice" />
          <Stat v={`${d.oldest_friendship?.days ?? 0}d`} l={`oldest friend · ${d.oldest_friendship?.name ?? "—"}`} />
          <Stat v={<span style={{ fontSize: 11 }}>{d.hot_game_this_week?.name ?? "—"}</span>} l={`hot this week · ${d.hot_game_this_week?.week_hours ?? 0}h`} tone="coral" />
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
    <Panel title="LEVELS" sub="// ladder" accent="amber" meta={<span>me <b className="amber">{l.data?.my_level ?? "—"}</b></span>}>
      {l.error && <Err error={l.error} />}
      {!l.data && <Skeleton n={6} />}
      {rows.map((x, i) => (
        <div key={x.steamid} className="row" style={{ padding: "1px 0" }}>
          <span className="num dim" style={{ width: 12 }}>{i + 1}</span>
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
  return (
    <Panel title="COUNTRIES" sub="// friends" accent="ice">
      {c.error && <Err error={c.error} />}
      {!c.data && <Skeleton n={3} h={30} />}
      {c.data && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Donut size={56} thickness={6} center={`${rows[0] ? Math.round((rows[0].friends / total) * 100) : 0}%`} label={rows[0]?.cc} slices={rows.map((x, i) => ({ value: x.friends, color: `var(--${["txt-4", "coral", "ice", "mint", "amber", "violet"][i % 6]})`, title: `${x.cc} ${x.friends}` }))} />
          <div style={{ flex: 1, display: "grid", gap: 1 }}>
            {rows.slice(0, 5).map((x) => (
              <div key={x.cc} style={{ display: "flex", fontSize: 10.5, gap: 6 }}><span style={{ width: 22 }}>{CC_FLAG[x.cc] ?? x.cc}</span><span className="dim">{x.cc}</span><span className="num" style={{ marginLeft: "auto" }}>{x.friends}</span><span className="num dim" style={{ width: 30, textAlign: "right" }}>{Math.round((x.friends / total) * 100)}%</span></div>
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
      {b.data && f.length === 0 && <Empty>clean · no flags</Empty>}
      {f.map((x) => (
        <div key={x.steamid} className="row" style={{ padding: "1px 0" }}>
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
  const rows = [...(s.data?.sweeps ?? [])].sort((a, b) => (b.total_hours ?? b.total_minutes / 60) - (a.total_hours ?? a.total_minutes / 60)).slice(0, 8);
  const ok = (s.data?.sweeps ?? []).filter((x) => x.status === "ok").length;
  return (
    <Panel title="LIBRARY SCANS" sub="// friends' games" accent="violet" meta={<span><b className="mint">{ok}</b>/<b>{s.data?.count ?? "—"}</b> ok</span>}>
      {s.error && <Err error={s.error} />}
      {!s.data && <Skeleton n={6} />}
      {rows.map((x) => (
        <div key={x.steamid} className="row" style={{ padding: "1px 0" }}>
          <div className="who"><b className="ellip" style={{ fontSize: 10.5 }}>{x.name}</b><span>{x.game_count} games</span></div>
          <span className="num" style={{ fontSize: 10, width: 56, textAlign: "right" }}>{hours(x.total_hours ?? x.total_minutes / 60)}</span>
          <span className={`live-dot${x.status === "ok" ? "" : " off"}`} />
        </div>
      ))}
    </Panel>
  );
}

export function CoplayPanel() {
  const c = usePoll<CoplayResp>("/api/coplay", 600000);
  const rows = c.data?.moments ?? [];
  return (
    <Panel title="CO-PLAY" sub="// 30d together" accent="mint" meta={<span><b>{c.data?.total_30d ?? "—"}</b> moments</span>}>
      {c.error && <Err error={c.error} />}
      {!c.data && <Skeleton n={3} />}
      {c.data && rows.length === 0 && <Empty>no co-play in 30d</Empty>}
      {rows.slice(0, 6).map((m, i) => (
        <div key={i} className="row" style={{ padding: "1px 0" }}>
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
  return (
    <Panel title="TABLE STATS" sub="// rows" accent="indigo" meta={<span>{st.data?.db?.split("/").pop()}</span>}>
      {st.error && <Err error={st.error} />}
      {!rows.length && <Skeleton n={5} />}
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
