#!/data/data/com.termux/files/usr/bin/bash
# crawlpanel — 一键打开爬虫采集日志面板（Termux:Widget 快捷方式）
# 权威副本：E:\github\my-steam-notes\phone\shortcuts\crawlpanel.sh
# 顺带自愈：supervisord 不在（Termux 曾被整树杀掉）时先后台拉起 server.sh
# （面板立即打开：日志分区红=旧、服务活了之后自动转绿；[s] 括号防 pkill/pgrep 自杀，坑 2）
if ! pgrep -f '[s]upervisord -n' >/dev/null 2>&1; then
  echo "[revive] supervisord 不在 → 后台拉起 server.sh（~15s 后面板转绿）"
  nohup bash ~/server.sh > ~/server-revive.log 2>&1 &
  sleep 1
fi
crawlpanel
exec bash
