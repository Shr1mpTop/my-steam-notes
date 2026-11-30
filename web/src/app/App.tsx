import { useEffect, useState } from "react";
import { LocaleProvider } from "../i18n";
import { dashboardPath, fmtAgo, fmtUptime, refreshAll, usePoll, type StatusResp } from "./api";
import type { DashboardData } from "../types";
import { LiveTab } from "./sections-live";
import { FriendsTab } from "./sections-live";
import { RhythmTab } from "./sections-time";
import { HeatTab } from "./sections-time";
import { RanksTab, SharedTab, LibraryTab, NewsTab } from "./sections-data";

const TABS = [
  { key: "live", label: "实况" },
  { key: "friends", label: "好友" },
  { key: "rhythm", label: "时段" },
  { key: "heat", label: "热力" },
  { key: "ranks", label: "榜单" },
  { key: "shared", label: "共玩" },
  { key: "library", label: "游戏库" },
  { key: "news", label: "动态" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function readTab(): TabKey {
  try {
    const saved = localStorage.getItem("pulse-tab") as TabKey | null;
    if (saved && TABS.some((t) => t.key === saved)) return saved;
  } catch {
    /* private mode */
  }
  return "live";
}

export function PulseApp() {
  const [tab, setTab] = useState<TabKey>(readTab);
  const status = usePoll<StatusResp>("/api/status", 20000);
  const dash = usePoll<DashboardData>(dashboardPath(), 60_000);

  useEffect(() => {
    try {
      localStorage.setItem("pulse-tab", tab);
    } catch {
      /* ignore */
    }
  }, [tab]);

  const col = status.data?.collector;
  const alive = !!status.data && !status.error;

  return (
    <LocaleProvider>
      <div className="pulse">
        <div className="aurora" aria-hidden="true" />
        <header className="phead">
          <div className="phead-row">
            <div className="brand">
              <span className="brand-main">STEAM·PULSE</span>
              <span className="brand-sub">steam.zhili-he.top 数据面板</span>
            </div>
            <button className={`refresh${status.fetching ? " spinning" : ""}`} onClick={() => refreshAll()} title="刷新全部">
              ⟳
            </button>
          </div>
          <div className={`pstat${alive ? "" : " down"}`}>
            <span className={`sdot ${alive ? "playing" : "offline"}`} />
            {status.data && col ? (
              <>
                <span>
                  采集心跳 <b>{fmtAgo(col.updated_at)}</b>
                </span>
                <span>
                  连续运行 <b>{fmtUptime(col.uptime_seconds)}</b>
                </span>
                <span>
                  轮询 <b>{col.ticks}</b> · 错误 <b className={col.errors ? "c-coral" : ""}>{col.errors}</b>
                </span>
                <span>
                  API <b>{col.steam_calls_total.toLocaleString()}</b>
                </span>
              </>
            ) : status.error ? (
              <span>实时通道不可用 · {status.error} · 自动重试</span>
            ) : (
              <span>连接手机数据源…</span>
            )}
          </div>
        </header>

        <nav className="ptabs" aria-label="数据区块">
          {TABS.map((t) => (
            <button key={t.key} className={`ptab${tab === t.key ? " is-active" : ""}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </nav>

        <main className="pmain">
          {tab === "live" && <LiveTab dash={dash.data} />}
          {tab === "friends" && <FriendsTab />}
          {tab === "rhythm" && <RhythmTab dash={dash.data} />}
          {tab === "heat" && <HeatTab />}
          {tab === "ranks" && <RanksTab />}
          {tab === "shared" && <SharedTab />}
          {tab === "library" && <LibraryTab />}
          {tab === "news" && <NewsTab />}
        </main>

        <footer className="pfoot">
          <span>数据源 · 手机 steam.db 每 60s 轮询</span>
          <a href="/" target="_blank" rel="noreferrer">
            MATRIX 终端
          </a>
          <a href="https://shr1mptop.github.io/my-steam-notes/" target="_blank" rel="noreferrer">
            NEBULA
          </a>
        </footer>
      </div>
    </LocaleProvider>
  );
}
