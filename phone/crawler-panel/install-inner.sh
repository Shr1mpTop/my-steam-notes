#!/data/data/com.termux/files/usr/bin/bash
# install-inner.sh — crawler-panel 落地（Termux 层执行，由 PC 侧 deploy.ps1 推送后调用）
# 干的事：~/bin/crawlpanel.py + $USRBIN/crawlpanel 命令 + bashrc 守卫块
#         + .profile 补 source（让 Termux app 的 login shell 也能读 .bashrc）
#         + Termux:Boot 03 号开机拉起脚本 + 默认开自启 flag
# 幂等：可重复执行；不碰 /sdcard（坑26 铁律）。
set -eu

USRBIN=/data/data/com.termux/files/usr/bin
TMP=/data/data/com.termux/files/usr/tmp/crawler-panel
HOME_BIN="$HOME/bin"

echo "== 1) panel 本体 =="
mkdir -p "$HOME_BIN"
cp "$TMP/crawlpanel.py" "$HOME_BIN/crawlpanel.py"
chmod 644 "$HOME_BIN/crawlpanel.py"

echo "== 2) crawlpanel 命令 =="
cat > "$USRBIN/crawlpanel" <<'WEOF'
#!/data/data/com.termux/files/usr/bin/bash
# crawlpanel — M11P 全爬虫采集日志实时面板（生成自 crawler-panel/install-inner.sh）
exec /data/data/com.termux/files/usr/bin/python "$HOME/bin/crawlpanel.py" "$@"
WEOF
chmod 755 "$USRBIN/crawlpanel"

echo "== 3) 自启 flag（默认开；rm 掉即关） =="
[ -e "$HOME/.crawlpanel-autostart" ] || : > "$HOME/.crawlpanel-autostart"

echo "== 4) Termux:Boot 03 号开机拉起脚本 =="
cat > "$HOME/.termux/boot/03-crawler-panel.sh" <<'BEOF'
#!/data/data/com.termux/files/usr/bin/sh
# 03-crawler-panel.sh — 开机尝试把 Termux 界面拉到前台（2026-12-05 crawler-panel 产物）
# 原理：app 到前台 → login shell 读 .profile → source .bashrc → 守卫块进入面板。
# MIUI 可能拦后台拉起 Activity（同 02-camera 的坑，失败无害，记 boot-panel.log）。
# 关闭：rm ~/.crawlpanel-autostart（或面板里按 a）。
[ -r "$HOME/.crawlpanel-autostart" ] || exit 0
sleep 30
LOG="$HOME/boot-panel.log"
echo "[$(date '+%F %T')] am start TermuxActivity (crawler-panel)" >> "$LOG"
am start -n com.termux/.app.TermuxActivity >> "$LOG" 2>&1 \
  || echo "[$(date '+%F %T')] am start failed" >> "$LOG"
BEOF
chmod 755 "$HOME/.termux/boot/03-crawler-panel.sh"

echo "== 5) .bashrc 守卫块（幂等追加） =="
if ! grep -q 'crawlpanel autostart' "$HOME/.bashrc" 2>/dev/null; then
cat >> "$HOME/.bashrc" <<'BEOF2'

# >>> crawlpanel autostart (managed block; 面板里按 a 可切换自启) >>>
# 手机上打开 Termux = 直接进入全屏爬虫采集日志面板；q 退出落回普通 shell。
# ssh 远程会话不会触发：.profile 的 SSH_TTY 守卫先 exec 进 Debian；
# 本块再加 tty/PS1/SSH_CONNECTION 三重保险。永久关闭: rm ~/.crawlpanel-autostart
if [ -r "$HOME/.crawlpanel-autostart" ] \
   && [ -x /data/data/com.termux/files/usr/bin/crawlpanel ] \
   && [ -t 1 ] && [ -n "$PS1" ] \
   && [ -z "$SSH_CONNECTION" ] && [ -z "$CRAWLPANEL_ACTIVE" ]; then
    CRAWLPANEL_ACTIVE=1 /data/data/com.termux/files/usr/bin/crawlpanel
fi
# <<< crawlpanel autostart <<<
BEOF2
else
  echo "   bashrc 块已存在，跳过"
fi

echo "== 6) .profile 补 source .bashrc（放 SSH exec 块之后，幂等追加） =="
if ! grep -q 'crawlpanel: source bashrc' "$HOME/.profile" 2>/dev/null; then
cat >> "$HOME/.profile" <<'PEOF'

# crawlpanel: source bashrc (2026-12-05) — 让 Termux app 的 login shell 读 ~/.bashrc
# （ssh 交互会话已在上方 exec 进 Debian，永远走不到这里）
if [ -n "$BASH_VERSION" ] && [ -z "$SSH_TTY" ] && [ -r "$HOME/.bashrc" ]; then
  . "$HOME/.bashrc"
fi
PEOF
else
  echo "   profile source 已存在，跳过"
fi

echo "== 7) 语法自检 =="
"$USRBIN/python" -m py_compile "$HOME_BIN/crawlpanel.py" && echo "   py_compile OK"
bash -n "$HOME/.termux/boot/03-crawler-panel.sh" && echo "   boot script syntax OK"

echo "== 8) --once 实测 =="
"$USRBIN/crawlpanel" --once || echo "   (once 退出码 $? — 供人工检查)"
echo "== install done =="
