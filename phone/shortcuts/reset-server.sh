#!/data/data/com.termux/files/usr/bin/bash
# reset-server — 一键重置 M11P 服务器（Termux:Widget 快捷方式）
# 权威副本：E:\github\my-steam-notes\phone\shortcuts\reset-server.sh
# 部署位置：手机 Termux ~/.shortcuts/reset-server.sh（chmod 700）
# server.sh 幂等：自动清旧实例 → 拉起全家桶 → exec sleep infinity 锚定
# 本终端窗口保持打开 = 服务锚点；不要上滑杀掉 Termux
exec bash ~/server.sh
