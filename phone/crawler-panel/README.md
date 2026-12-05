# phone/crawler-panel — M11P 全爬虫采集日志实时面板（Termux 终端内）

> 📍 本手册归属：《手册总目录》（E:\github\手册总目录.md）｜ 总手册：《运维手册》（E:\github\运维手册.md，§13.152e）。**改动本手册后必须同步更新《手册总目录》对应条目。**

手机（M11P, 192.168.0.104）上**所有爬虫**——steam-notes 采集器 / buff-tracker 采集 / stockbot 行情爬虫——的采集日志，汇聚成 Termux 终端内的全屏分区面板，1s 轮询实时滚动。

## 面板形态

```
M11P · CRAWLER PANEL                12-05 17:27:35 · 1s
▌ STEAM · collector     steam-collector.log 1.1MB        steam-collector:20s
  2026-12-05T17:25:40 [playtime] ok: owned=204 changed=0 recent=8
▌ STEAM · build+daily   2 files 4.7MB            build:32s daily:missing ⚠
▌ BUFF · collector      2 files 283.9KB             cron:3h trk:3h
▌ STOCK · api+news      2 files 5.5MB              api:3h news:54s
▌ STOCK · screen        screen.log 2.8MB                  screen:18s
▌ STOCK · us            us.log 1.7MB                        us:51s
[q]退出 [r]重扫 [a]自启:ON  poll 1s · 9 tails 16.0MB · 6 组
```

- **tail -F 语义**：跟随 supervisord 5MB×3 轮转（inode 变化/截断/重建自动重开，屏上打 `-- 轮转/重建，重开 --` 提示行）。
- **新鲜度**：分区头右侧 age 绿<2min / 黄<10min / 红 更旧；缺失文件标 `missing ⚠`（如 steam-daily.log 要到 01:17 首跑才有）。
- **配色**：error/fail/失败/错误 行红，warn/retry/timeout 行黄；轮转提示黄底反白。
- **键位**：`q` 退出（落回普通 shell）；`r` 重扫（重新 backfill 尾部 48KB）；`a` 切换开机自启（`~/.crawlpanel-autostart`）。

## 覆盖的日志（9 tails · 6 组）

| 分区 | 日志（proot rootfs 真身路径，Termux 直读不经 proot） | tag |
|---|---|---|
| STEAM · collector | `$R/root/logs/steam-collector.log` | — |
| STEAM · build+daily | `$R/root/logs/steam-dashboard.log` + `steam-daily.log` | build / daily |
| BUFF · collector | `$R/root/logs/cron-collector.log` + `bufftracker.log`（过滤 health-check 噪音） | cron / trk |
| STOCK · api+news | `$R/root/stockbot/data_api.log` + `data.log` | api / news |
| STOCK · screen | `$R/root/stockbot/screen.log` | — |
| STOCK · us | `$R/root/stockbot/us.log` | — |

`$R = /data/data/com.termux/files/usr/var/lib/proot-distro/containers/debian/rootfs`（**containers 真身树**，坑 26；可用 env `CRAWLPANEL_ROOTFS` 覆盖）。

## 自启链路（手机开屏 = 面板，远程维护不受打扰）

1. **Termux:Boot** `~/.termux/boot/03-crawler-panel.sh`：开机 30s 后 `am start` 把 Termux 拉到前台（MIUI 可能拦，失败无害记 `~/boot-panel.log`）。
2. **Termux app 会话**（login shell）→ `~/.profile`（文件尾追加的 source 块）→ `~/.bashrc` 尾部**守卫块** → `crawlpanel`。
3. 守卫条件（缺一不进面板）：`~/.crawlpanel-autostart` 存在 + 本机会话（`-t 1`、`$PS1`、无 `$SSH_CONNECTION`、无 `$CRAWLPANEL_ACTIVE`）。**ssh 交互会话在 `.profile` 更早处已被 SSH_TTY 守卫 exec 进 Debian**，天然到不了这里。
4. 关闭/开启：面板里按 `a`，或 `rm ~/.crawlpanel-autostart`。

## 部署 / 回滚

```powershell
# PC 一键部署（幂等；暂存走 Termux $PREFIX/tmp，禁 /sdcard）
powershell -NoProfile -ExecutionPolicy Bypass -File phone\crawler-panel\deploy.ps1

# 远程自检（无 tty 安全）
python C:\Users\Gigg1ty\mi-ai\mssh.py "crawlpanel --once | head -30"
```

- 文件落位：`~/bin/crawlpanel.py`（本体）、`/data/data/com.termux/files/usr/bin/crawlpanel`（sh 包装）、boot 03 号脚本、`.bashrc`/`.profile` 各一段 managed 块。
- 回滚：`rm ~/.crawlpanel-autostart` 关自启；再删上面四个落位文件/块即彻底移除。
- 依赖：Termux python 3.14（自带 curses，纯标准库，无第三方包）。

## 设计边界

- 面板只**读**日志，绝不写任何采集器状态；单次 poll 增量上限 512KB（防爆内存），每分区内存保留 400 行。
- 1s 轮询 9 个文件只是 stat + 追加读，CPU 可忽略；手机本就插电常驻。
- 日志清单在 `crawlpanel.py` 顶部 `SECTIONS` 一处定义，加新爬虫 = 加一个文件条目再 `deploy.ps1`。

## 上线当天顺手修掉的两个面板暴露问题（2026-12-05）

1. `/etc/cron.d/steam-notes` 带 CRLF（11-18 部署带进去的）→ Debian cron 拒收，**01:17 daily 与 03:40 备份从那天起从未跑过**（news 冻结在 11-16）——已 `sed -i 's/\r$//'` 修复并手动触发一次 daily 验证。
2. steam-dashboard 每 60s FAILED：直连抖动 → 进"代理 30min 窗口"，而 PC Clash 未开（192.168.0.103:7897 不可达）→ 卡窗口。属内置自愈逻辑（§13.146 兜底链），Clash 开了或窗口过期即恢复，未改代码。

---

> ✅ 上线核验：2026-12-05（--once 全 6 组出数 / pty 冒烟 rc=0 / 三路守卫不误触 / CRLF 修复后 daily 实跑正常）
