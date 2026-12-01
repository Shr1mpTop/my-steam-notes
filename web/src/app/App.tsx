import { useEffect, useRef, useState } from "react";
import { LocaleProvider } from "../i18n";
import { dashboardPath, fmtAgo, fmtUptime, refreshAll, usePoll, type StatusResp } from "./api";
import type { DashboardData } from "../types";
import { HomeTab } from "./sections-home";
import { LiveTab, FriendsTab } from "./sections-live";
import { RhythmTab } from "./sections-time";
import { HeatTab } from "./sections-time";
import { RanksTab, SharedTab, LibraryTab, NewsTab } from "./sections-data";

const TABS = [
  { key: "home", label: "首页" },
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

export function PulseApp() {
  // 首页永远是着陆页：动态实况克隆到这里展示，历史数据留在后面的分页里
  const [tab, setTab] = useState<TabKey>("home");
  const status = usePoll<StatusResp>("/api/status", 20000);
  const dash = usePoll<DashboardData>(dashboardPath(), 60_000);

  // sliding tab indicator (measure active pill, spring to it on change)
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  const [ind, setInd] = useState<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const update = () => {
      const el = tabRefs.current[tab];
      if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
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
          <span className={`tab-ind${ind ? " ready" : ""}`} style={ind ? { transform: `translateX(${ind.left}px)`, width: ind.width } : undefined} />
          {TABS.map((t) => (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[t.key] = el;
              }}
              className={`ptab${tab === t.key ? " is-active" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <main className="pmain">
          {tab === "home" && <HomeTab dash={dash.data} />}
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
