# phone/shortcuts — Termux:Widget 一键快捷方式

## reset-server（2026-12-06 上线）

**用途**：手机 Termux 进程树被 HyperOS 杀掉后（症状：ssh 8022 / 全部端口 closed，但 ping 通——如 12-06 00:51 steam.zhili-he.top 全线 502 事件），在桌面**点一下 reset-server 小工具**即可拉起全家桶，不需要再手动开 Termux 敲 `bash ~/server.sh`。

**原理链**：桌面 Widget → Termux:Widget → RUN_COMMAND 起一个 Termux 终端会话跑本脚本 → `exec bash ~/server.sh`（幂等总控：清旧实例 → supervisord/sshd/serveo 全家桶 → `exec sleep infinity` 锚定，终端窗口保持打开即锚点）。

### 已部署组件

| 件 | 位置 | 说明 |
|---|---|---|
| 脚本 | 手机 `~/.shortcuts/reset-server.sh`（700），权威副本=本目录 `reset-server.sh` | CRLF 必须 `sed -i 's/\r$//'` |
| 脚本 | 手机 `~/.shortcuts/crawlpanel.sh`（700），权威副本=本目录 `crawlpanel.sh`（12-06 第二个） | 开爬虫采集面板；**自愈**：`pgrep -f '[s]upervisord -n'` 不在时先后台 `nohup bash ~/server.sh` 再开面板（红=旧、~15s 转绿） |
| Termux:Widget 0.15.0 | 手机 com.termux.widget，2026-12-06 adb 安装 | **必须 GitHub 版**（见下） |
| 桌面入口 | MIUI 桌面小工具 → Termux:Widget → 脚本列表（reset-server / crawlpanel） | 长按桌面空白处添加；新脚本要**打开一次 Termux:Widget 应用**才进列表 |

### 两个小工具的分工（12-06 定稿）

- **reset-server** = 只负责重置：`exec bash ~/server.sh`（幂等总控，横幅=成功，终端留开=锚点）
- **crawlpanel** = 日常查看+自愈：先查 supervisord，死了后台拉起再开面板；q 退出落回 shell
- 脚本由 Widget 直接 exec 不走 .bashrc，不会被 crawlpanel 自启守卫劫走（开 Termux app 仍是面板自启，两者互不干扰）

### Termux:Widget 安装坑（硬知识）

- 手机上的 Termux 是 **GitHub release 版**（v2 证书 sha256 `B6DA0148…8EE5E1`，subject=`O=Earth, OU=Earth, CN=APK Signer`，SHA-1 `517955EA…85F2`）。F-Droid 版证书是 `CN=FDroid, O=fdroid.org` ——**两版签名不配对，混装 Widget 拿不到 RUN_COMMAND 权限**。装 Widget 前先比证书指纹（APK Signing Block 解析脚本思路：EOCD→cd_offset 往前找 `APK Sig Block 42` 魔数→ID `0x7109871a`→首证书）。
- GitHub 版下载直链：`https://github.com/termux/termux-widget/releases/download/v0.15.0/termux-widget-app_v0.15.0+github.debug.apk`（11,074,094 bytes，versionCode 1001；CN 直连时好时坏，挂了走 Clash 7897 或 ghfast 等镜像）。
- MIUI adb 安装首次会被 `INSTALL_FAILED_USER_RESTRICTED` 拦：**盯着手机屏幕点允许**（重试同一命令即可），不必开"USB 安装"。
- 装完拉起 `com.termux.widget/.activities.TermuxWidgetLauncherActivity`（0.15.0；`TermuxWidgetActivity` 这个类名已不存在）只出说明页，**真正的入口是桌面小工具**——长按桌面→小工具→Termux:Widget，添加后它才扫描 `~/.shortcuts` 并注册动态快捷方式（之后也可长按 Termux:Widget 应用图标把单个脚本拖成独立图标）。

### 运维注意

- `~/.shortcuts/` 脚本由 Termux:Widget 直接 exec，**不走 .bashrc**，所以不会被 crawlpanel 自启守卫劫走。
- Widget 一键重置=正常重启用法（server.sh 幂等）；点完等 ~15s 出横幅。
- 无线调试 adb 端口每次开/重启都变（如 42333），`adb connect 192.168.0.104:<端口>` 后手机保持解锁状态即可被 PC 注入 `input text/keyevent` 远程敲命令（crawlpanel TUI 里 `input keyevent 45`=q 可退出）。
