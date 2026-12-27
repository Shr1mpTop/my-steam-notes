import { useEffect, useState } from "react";
import type { FriendRow } from "./api";
import { normGame } from "./sketchy";

/* ── the ten sections: one source for the nav, the catalog and the footer ── */
export const SECTIONS = [
  { no: "01", id: "s01", label: "好友时段" },
  { no: "02", id: "s02", label: "动态与在线" },
  { no: "03", id: "s03", label: "双周排行" },
  { no: "04", id: "s04", label: "我的时间" },
  { no: "05", id: "s05", label: "游戏库" },
  { no: "06", id: "s06", label: "更新与成就" },
  { no: "07", id: "s07", label: "共玩趋势" },
  { no: "08", id: "s08", label: "游戏架" },
  { no: "09", id: "s09", label: "共同游戏" },
  { no: "10", id: "s10", label: "场景漫游" },
] as const;

export type SectionDef = (typeof SECTIONS)[number];

/* the words that stay in the top bar; the catalog carries all ten */
export const COMMON: ReadonlySet<string> = new Set(["01", "02", "03", "05", "08", "10"]);

/* ── data age, re-ticked every 30s — freshness class + HH:MM stamp.
   Callers compose their own label (the dt already says 同步, the dd must
   not repeat it) and decide cached-vs-failed from the poll state. ── */
export function useAge(updatedAt: number): { stamp: string; mins: number | null; cls: string } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, []);
  if (!updatedAt) return { stamp: "", mins: null, cls: "" };
  const stamp = new Date(updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Singapore" });
  const mins = Math.max(0, Math.floor((now - updatedAt) / 60000));
  const cls = mins < 2 ? "fresh-ok" : mins < 15 ? "fresh-warm" : "fresh-stale";
  return { stamp, mins, cls };
}

/* ── friends → per-game playing groups (same normalisation as the shelf
   LIVE match: normGame equality, first raw name kept, stable sort).
   null = no data yet (loading/failed); [] = loaded and truly idle. ── */
export interface PlayingGroup { name: string; count: number }
export function summarizePlaying(list: FriendRow[] | null | undefined): PlayingGroup[] | null {
  if (!list) return null;
  const groups = new Map<string, PlayingGroup>();
  for (const f of list) {
    const raw = f.gameextrainfo?.trim();
    if (!raw) continue;
    const k = normGame(raw);
    const g = groups.get(k);
    if (g) g.count += 1;
    else groups.set(k, { name: raw, count: 1 });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
