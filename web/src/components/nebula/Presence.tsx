import { useMemo, useState } from "react";
import type { DashboardData, PresenceSegment, SocialPresenceMember } from "../../types";
import { useLocale } from "../../useLocale";
import { GlowCard } from "./GlowCard";

const VIEW_TZ = "Asia/Singapore";
const HOUR = 3600_000;
/** Polls land every ~30min with 15-min capped segments; merge same-game runs
 *  whose gap is small enough to be one sitting, not a new session. */
const MERGE_GAP_MS = 20 * 60_000;

const PRESETS = [
  { key: "24h", zh: "24 小时", en: "24h", ms: 24 * HOUR },
  { key: "72h", zh: "72 小时", en: "72h", ms: 72 * HOUR },
  { key: "7d", zh: "7 天", en: "7d", ms: 7 * 24 * HOUR },
] as const;

type PresetKey = (typeof PRESETS)[number]["key"];

const ts = (v: string) => new Date(v).getTime();

function hashHue(value: string) {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return h % 360;
}

function gameKey(seg: PresenceSegment) {
  return seg.gameid || seg.game.trim().toLowerCase() || "playing";
}

function segColor(seg: PresenceSegment) {
  // muted saturation so segments stay calm on both the light PULSE theme and the dark nebula
  return `hsl(${hashHue(gameKey(seg))} 55% 62%)`;
}

function mergeSegments(segments: PresenceSegment[]): PresenceSegment[] {
  const ordered = [...segments].sort((a, b) => ts(a.start) - ts(b.start));
  const merged: PresenceSegment[] = [];
  for (const seg of ordered) {
    const last = merged[merged.length - 1];
    if (last && gameKey(last) === gameKey(seg) && ts(seg.start) - ts(last.end) <= MERGE_GAP_MS) {
      if (ts(seg.end) > ts(last.end)) last.end = seg.end;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

function fmtStamp(v: string) {
  const d = new Date(v);
  return isNaN(d.getTime())
    ? ""
    : d.toLocaleString([], { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: VIEW_TZ });
}

function minutesIn(seg: PresenceSegment, viewStart: number, viewEnd: number) {
  const s = ts(seg.start);
  const e = ts(seg.end);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 0;
  return (Math.max(0, Math.min(e, viewEnd) - Math.max(s, viewStart))) / 60000;
}

function fmtDur(minutes: number) {
  if (minutes <= 0) return "—";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m ? `${h}h${m}m` : `${h}h`;
}

function cutName(s: string, max: number) {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

interface Row {
  member: SocialPresenceMember;
  segments: PresenceSegment[];
  minutes: number;
}

export function Presence({ data }: { data: DashboardData }) {
  const { t, locale } = useLocale();
  const [presetKey, setPresetKey] = useState<PresetKey>("24h");
  const [activeOnly, setActiveOnly] = useState(true);

  const presence = data.social_presence;

  const view = useMemo(() => {
    if (!presence) return null;
    // eslint-disable-next-line react-hooks/purity -- anchor the live window to wall-clock
    const end = Math.max(ts(presence.window_end) || 0, Date.now());
    const ws = ts(presence.window_start);
    const preset = PRESETS.find((p) => p.key === presetKey) ?? PRESETS[0];
    const fullStart = Number.isFinite(ws) ? ws : end - 7 * 24 * HOUR;
    const start = Math.max(fullStart, end - preset.ms);
    return { start, end, preset };
  }, [presence, presetKey]);

  const rows = useMemo<Row[]>(() => {
    if (!presence || !view) return [];
    const enriched: Row[] = presence.members.map((member) => {
      const segments = mergeSegments(
        member.segments.filter((s) => {
          const s0 = ts(s.start);
          const s1 = ts(s.end);
          return Number.isFinite(s0) && Number.isFinite(s1) && s1 > view.start && s0 < view.end;
        }),
      );
      const minutes = segments.reduce((acc, s) => acc + minutesIn(s, view.start, view.end), 0);
      return { member, segments, minutes };
    });
    const keep = activeOnly ? enriched.filter((x) => x.minutes > 0 || x.member.current.playing) : enriched;
    const playing = keep.filter((x) => x.member.current.playing).sort((a, b) => b.minutes - a.minutes);
    const rest = keep.filter((x) => !x.member.current.playing).sort((a, b) => b.minutes - a.minutes);
    const self = [...playing, ...rest].find((x) => x.member.is_self);
    const others = [...playing, ...rest].filter((x) => !x.member.is_self);
    return self ? [self, ...others] : [...playing, ...rest];
  }, [presence, view, activeOnly]);

  const ticks = useMemo(() => {
    if (!view) return [];
    const span = view.end - view.start;
    const step = span <= 24 * HOUR ? 2 * HOUR : span <= 72 * HOUR ? 6 * HOUR : 24 * HOUR;
    const out: { pct: number; label: string }[] = [];
    const first = Math.ceil(view.start / step) * step;
    for (let time = first; time <= view.end; time += step) {
      out.push({
        pct: ((time - view.start) / span) * 100,
        label: new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: VIEW_TZ }),
      });
    }
    return out;
  }, [view]);

  if (!presence) return null;

  // eslint-disable-next-line react-hooks/purity -- "now" marker needs wall-clock time
  const nowPct = ((Date.now() - view!.start) / (view!.end - view!.start)) * 100;
  // eslint-disable-next-line react-hooks/purity -- "now" marker needs wall-clock time
  const showNow = Date.now() >= view!.start && Date.now() <= view!.end;
  const totalMinutes = rows.reduce((acc, r) => acc + r.minutes, 0);
  const gameCount = new Set(rows.flatMap((r) => r.segments.filter((s) => minutesIn(s, view!.start, view!.end) > 0).map((s) => s.game || s.gameid))).size;

  return (
    <GlowCard>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div className="card-head" style={{ marginBottom: 0 }}>
          <span className="t">{t("socialPresence")}</span>
          <span className="s">{t("socialPresenceSubtitle")}</span>
        </div>
        <div className="presence-controls">
          {PRESETS.map((p) => (
            <button key={p.key} className={presetKey === p.key ? "is-active" : ""} onClick={() => setPresetKey(p.key)}>
              {locale === "zh" ? p.zh : p.en}
            </button>
          ))}
          <button className={activeOnly ? "" : "is-active"} onClick={() => setActiveOnly((v) => !v)}>
            {activeOnly ? (locale === "zh" ? "近期活跃" : "Active only") : locale === "zh" ? "全部成员" : "All members"}
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div style={{ padding: "18px 0 6px", color: "var(--text-dim)", fontSize: 12.5 }}>{t("noDataInRange")}</div>
      ) : (
        <div className="presence-timeline">
          <div className="presence-axis">
            <span className="presence-person-spacer" />
            <div className="presence-axis-track">
              {ticks.map((tick) => (
                <span key={tick.label} className="presence-axis-tick" style={{ left: `${tick.pct}%` }}>
                  {tick.label}
                </span>
              ))}
            </div>
            <span className="presence-total presence-total-head">
              {t("total")} {fmtDur(totalMinutes)} · {gameCount} {locale === "zh" ? "款游戏" : "games"}
            </span>
          </div>

          {rows.map(({ member, segments, minutes }) => {
            const label = member.is_self ? t("me") : member.name;
            return (
              <div key={member.id} className={`presence-row${member.is_self ? " is-me" : ""}${member.current.playing ? " is-playing" : ""}`}>
                <div className="presence-person" title={member.profileurl || undefined}>
                  {member.avatarfull ? <img src={member.avatarfull} alt="" loading="lazy" /> : <span className="presence-avatar-fallback">{label.slice(0, 1)}</span>}
                  <div className="presence-who">
                    <strong>{cutName(label, 12)}</strong>
                    <span>
                      {member.current.playing
                        ? `▶ ${cutName(member.current.game || `App ${member.current.gameid}`, 14)}`
                        : member.current.online
                          ? t("onlineNotPlaying")
                          : fmtDur(minutes)}
                    </span>
                  </div>
                </div>
                <div className="presence-track">
                  {ticks.map((tick) => (
                    <span key={`g${tick.label}`} className="presence-gridline" style={{ left: `${tick.pct}%` }} />
                  ))}
                  {showNow && nowPct >= 0 && nowPct <= 100 && <span className="presence-now" style={{ left: `${nowPct}%` }} title={t("now")} />}
                  {segments.map((seg, index) => {
                    const left = ((Math.max(ts(seg.start), view!.start) - view!.start) / (view!.end - view!.start)) * 100;
                    const right = ((Math.min(ts(seg.end), view!.end) - view!.start) / (view!.end - view!.start)) * 100;
                    const width = Math.max(0.4, right - left);
                    const mins = minutesIn(seg, view!.start, view!.end);
                    return (
                      <span
                        key={`${member.id}-${seg.start}-${index}`}
                        className="presence-seg"
                        style={{ left: `${left}%`, width: `${width}%`, background: segColor(seg) }}
                        title={`${seg.game || `App ${seg.gameid}`} · ${fmtStamp(seg.start)} – ${fmtStamp(seg.end)} · ${fmtDur(mins)}`}
                      >
                        {mins >= 50 && width > 10 ? <em>{cutName(seg.game, 12)}</em> : null}
                      </span>
                    );
                  })}
                </div>
                <span className="presence-total">{fmtDur(minutes)}</span>
              </div>
            );
          })}
        </div>
      )}
    </GlowCard>
  );
}
