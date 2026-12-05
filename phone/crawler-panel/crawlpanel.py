#!/data/data/com.termux/files/usr/bin/python3
# -*- coding: utf-8 -*-
r"""crawlpanel — M11P 全爬虫采集日志实时面板（Termux 终端内全屏）.

手机上所有爬虫（steam-notes / buff-tracker / stockbot）的采集日志汇聚成一个
分区面板，tail -F 语义实时滚动：轮转 / 截断 / 重建自动跟随。
Termux python 3.14 纯标准库（curses + os），无第三方依赖。

键位:  q 退出    r 重扫(重新 backfill)    a 切换开机自启(~/.crawlpanel-autostart)
模式:  无参数   curses 全屏面板
       --once   单帧纯文本输出（远程自检 / 无 tty 环境）
       --smoke  curses 冒烟（画一帧后自动退出，配 pty 测试用）

权威源码: E:\github\my-steam-notes\phone\crawler-panel\crawlpanel.py
部署:     phone\crawler-panel\deploy.ps1（bashrc 守卫块 + Termux:Boot 03 号脚本由
          install-inner.sh 一并落地；运行时文件全部在 Termux 私有目录，不碰 /sdcard）
"""
from __future__ import annotations

import argparse
import curses
import locale
import os
import re
import sys
import time
import unicodedata
from collections import deque
from datetime import datetime

ROOTFS = os.environ.get(
    "CRAWLPANEL_ROOTFS",
    "/data/data/com.termux/files/usr/var/lib/proot-distro/containers/debian/rootfs",
)
LOGS = os.path.join(ROOTFS, "root", "logs")
SB = os.path.join(ROOTFS, "root", "stockbot")
FLAG_FILE = os.path.join(os.path.expanduser("~"), ".crawlpanel-autostart")

POLL_SECONDS = 1.0
BACKFILL_BYTES = 48 * 1024      # 启动/重扫时每个文件回读的尾部字节
MAX_BURST = 512 * 1024          # 单次 poll 最多吞掉的增量字节
HISTORY = 400                   # 每分区内存里保留的行数

SECTIONS = [
    {"title": "STEAM · collector", "color": "magenta", "files": [
        (os.path.join(LOGS, "steam-collector.log"), "")]},
    {"title": "STEAM · build+daily", "color": "cyan", "files": [
        (os.path.join(LOGS, "steam-dashboard.log"), "build"),
        (os.path.join(LOGS, "steam-daily.log"), "daily")]},
    {"title": "BUFF · collector", "color": "yellow", "files": [
        (os.path.join(LOGS, "cron-collector.log"), "cron"),
        (os.path.join(LOGS, "bufftracker.log"), "trk", r'"GET /api/health HTTP')]},
        # ↑ bufftracker 的 uvicorn access log 每几分钟一条 PC health-check，纯噪音，过滤
    {"title": "STOCK · api+news", "color": "green", "files": [
        (os.path.join(SB, "data_api.log"), "api"),
        (os.path.join(SB, "data.log"), "news")]},
    {"title": "STOCK · screen", "color": "blue", "files": [
        (os.path.join(SB, "screen.log"), "")]},
    {"title": "STOCK · us", "color": "white", "files": [
        (os.path.join(SB, "us.log"), "")]},
]

BAD_RE = re.compile(
    r"error|fail|traceback|exception|refused|reset by peer|denied|崩溃|失败|错误",
    re.I,
)
WARN_RE = re.compile(r"warn|retry|retries|timeout|timed ?out|429|退避|重试", re.I)


# ---------------------------------------------------------------- text utils
def dwidth(s: str) -> int:
    """终端显示宽度（CJK/全角按 2 格算）。"""
    w = 0
    for ch in s:
        w += 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
    return w


def trunc(s: str, width: int) -> str:
    """按显示宽度截断，保证写入 curses 时不越过右边界。"""
    if width <= 0:
        return ""
    if dwidth(s) <= width:
        return s
    acc, w = [], 0
    for ch in s:
        cw = 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
        if w + cw > width - 1:
            return "".join(acc) + "…"
        acc.append(ch)
        w += cw
    return "".join(acc)


def classify(text: str) -> str:
    if BAD_RE.search(text):
        return "bad"
    if WARN_RE.search(text):
        return "warn"
    return "plain"


def fmt_age(seconds) -> str:
    if seconds is None:
        return "-"
    if seconds < 90:
        return f"{int(seconds)}s"
    if seconds < 5400:
        return f"{int(seconds // 60)}m"
    if seconds < 172800:
        return f"{int(seconds // 3600)}h"
    return f"{int(seconds // 86400)}d"


def fmt_bytes(n: float) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.1f}{unit}" if unit != "B" else f"{int(n)}B"
        n /= 1024.0
    return f"{n:.1f}GB"


# ---------------------------------------------------------------- tail engine
class Tail:
    """单文件 tail -F：跟随轮转（inode 变化）、截断、消失后重建。"""

    def __init__(self, path: str, tag: str, skip: "re.Pattern | None" = None):
        self.path = path
        self.tag = tag
        self.skip = skip           # 命中即丢的噪音行过滤（如 health-check access log）
        self.fd = None
        self.ident = None          # (st_dev, st_ino)
        self.off = 0
        self.partial = b""         # 未凑齐一行的残余字节
        self.exists = None         # None=未知 True/False
        self.size = 0
        self.mtime = 0.0
        self.rotated_note = None   # 轮转/截断等需要展示的合成事件

    def _dec(self, raw: bytes) -> str:
        return raw.decode("utf-8", "replace").rstrip("\r").rstrip()

    def _open_backfill(self):
        self.fd = open(self.path, "rb")
        st = os.fstat(self.fd.fileno())
        self.ident = (st.st_dev, st.st_ino)
        self.size, self.mtime = st.st_size, st.st_mtime
        start = max(0, self.size - BACKFILL_BYTES)
        self.fd.seek(start)
        data = self.fd.read()
        self.off = self.size
        lines = data.split(b"\n")
        if start > 0 and lines:
            lines = lines[1:]  # 丢弃被截断的首行
        return [self._dec(x) for x in lines if x.strip()]

    def close(self):
        if self.fd is not None:
            try:
                self.fd.close()
            except OSError:
                pass
        self.fd = None
        self.ident = None
        self.off = 0
        self.partial = b""

    def _keep(self, text: str) -> bool:
        return not (self.skip is not None and self.skip.search(text))

    def poll(self):
        """返回 [(kind, text), ...]，kind ∈ line/note。"""
        out = []
        try:
            st = os.stat(self.path)
        except FileNotFoundError:
            self.exists = False
            self.size, self.mtime = 0, 0.0
            if self.fd is not None:
                self.close()
                self.rotated_note = "-- 文件消失，等待重建 --"
            return out
        self.exists = True
        self.size, self.mtime = st.st_size, st.st_mtime
        ident = (st.st_dev, st.st_ino)

        if self.fd is None or ident != self.ident or st.st_size < self.off:
            if self.fd is not None:
                self.close()
                if st.st_size < self.off and ident == self.ident:
                    self.rotated_note = "-- 截断，重开 --"
                else:
                    self.rotated_note = "-- 轮转/重建，重开 --"
            self.partial = b""
            try:
                out.extend(("line", x) for x in self._open_backfill() if self._keep(x))
            except OSError:
                return out
            if self.rotated_note:
                out.insert(0, ("note", self.rotated_note))
                self.rotated_note = None
            return out

        if st.st_size > self.off:
            self.fd.seek(self.off)
            chunk = self.fd.read(min(st.st_size - self.off, MAX_BURST))
            self.off = self.fd.tell()
            blob = self.partial + chunk
            if b"\n" in blob:
                parts = blob.split(b"\n")
                self.partial = parts.pop()
                out.extend(("line", self._dec(p)) for p in parts
                           if p.strip() and self._keep(self._dec(p)))
            else:
                self.partial = blob[-65536:]
        return out


class Section:
    def __init__(self, spec: dict):
        self.title = spec["title"]
        self.color = spec["color"]
        self.tails = []
        for f in spec["files"]:
            path, tag = f[0], f[1]
            skip = re.compile(f[2]) if len(f) > 2 else None
            self.tails.append(Tail(path, tag, skip))
        self.lines: deque = deque(maxlen=HISTORY)  # (tag, kind, text)

    def poll(self):
        fresh = 0
        for t in self.tails:
            for kind, text in t.poll():
                self.lines.append((t.tag, kind, text))
                fresh += 1
        return fresh

    def rescan(self):
        self.lines.clear()
        for t in self.tails:
            t.rotated_note = "-- 重扫 --"
            t.close()

    def stats(self):
        """(最小 age 秒 or None, 总字节, 缺失文件数)"""
        ages, total, missing = [], 0, 0
        for t in self.tails:
            total += t.size
            if t.exists is False:
                missing += 1
            elif t.mtime > 0:
                ages.append(max(0.0, time.time() - t.mtime))
        return (min(ages) if ages else None), total, missing

    def head_right(self):
        """右侧状态串：每个文件 tag:age，缺失标 missing。"""
        bits = []
        for t in self.tails:
            label = t.tag or os.path.basename(t.path).replace(".log", "")
            if t.exists is False:
                bits.append(f"{label}:missing")
            else:
                bits.append(f"{label}:{fmt_age(max(0.0, time.time() - t.mtime)) if t.mtime else '-'}")
        return " ".join(bits)


def autostart_on() -> bool:
    return os.path.exists(FLAG_FILE)


def toggle_autostart() -> bool:
    try:
        if os.path.exists(FLAG_FILE):
            os.remove(FLAG_FILE)
            return False
        with open(FLAG_FILE, "w") as f:
            f.write("crawlpanel autostart\n")
        return True
    except OSError:
        return autostart_on()


# ---------------------------------------------------------------- curses UI
_PAIRS = {}  # name -> pair index


def setup_curses(stdscr):
    global _PAIRS
    curses.start_color()
    try:
        curses.use_default_colors()
    except curses.error:
        pass
    order = [("red", curses.COLOR_RED), ("green", curses.COLOR_GREEN),
             ("yellow", curses.COLOR_YELLOW), ("blue", curses.COLOR_BLUE),
             ("magenta", curses.COLOR_MAGENTA), ("cyan", curses.COLOR_CYAN),
             ("white", curses.COLOR_WHITE)]
    for i, (name, col) in enumerate(order, 1):
        curses.init_pair(i, col, -1)
        _PAIRS[name] = i
    curses.noecho()
    stdscr.keypad(True)
    stdscr.timeout(int(POLL_SECONDS * 1000))
    try:
        curses.curs_set(0)
    except curses.error:
        pass


def put(stdscr, y, x, text, attr=0):
    try:
        stdscr.addnstr(y, x, text, max(0, stdscr.getmaxyx()[1] - x - 1), attr)
    except curses.error:
        pass


def draw(stdscr, sections, show_autostart, rootfs_ok):
    stdscr.erase()
    rows, cols = stdscr.getmaxyx()
    now = datetime.now()

    # ---- header
    put(stdscr, 0, 1, "M11P · CRAWLER PANEL",
        curses.color_pair(_PAIRS["white"]) | curses.A_BOLD)
    clock = now.strftime("%m-%d %H:%M:%S") + f" · {POLL_SECONDS:.0f}s"
    put(stdscr, 0, max(1, cols - dwidth(clock) - 1), clock,
        curses.color_pair(_PAIRS["white"]) | curses.A_DIM)
    if not rootfs_ok:
        put(stdscr, 0, 22, "ROOTFS 不可达？", curses.color_pair(_PAIRS["red"]) | curses.A_BOLD)

    # ---- layout
    top, bottom = 1, rows - 2
    avail = bottom - top + 1
    n = len(sections)
    if avail < n * 3:
        put(stdscr, top, 1, "屏幕太小，拉高/横屏后按 r 重画", curses.color_pair(_PAIRS["red"]))
        stdscr.noutrefresh()
        curses.doupdate()
        return
    heights = [avail // n] * n
    for i in range(avail - (avail // n) * n):
        heights[i] += 1

    y = top
    for sec, h in zip(sections, heights):
        age, size, missing = sec.stats()
        pair = curses.color_pair(_PAIRS.get(sec.color, 0))
        put(stdscr, y, 1, "▌ " + sec.title, pair | curses.A_BOLD)
        if len(sec.tails) > 1:
            files_txt = f"{len(sec.tails)} files {fmt_bytes(size)}"
        else:
            files_txt = f"{os.path.basename(sec.tails[0].path)} {fmt_bytes(size)}"
        fx = 3 + dwidth(sec.title) + 2
        put(stdscr, y, fx, files_txt, curses.color_pair(_PAIRS["white"]) | curses.A_DIM)
        right = sec.head_right()
        if missing:
            right += " ⚠"
            rattr = curses.color_pair(_PAIRS["red"])
        elif age is None:
            rattr = curses.color_pair(_PAIRS["red"])
        elif age < 120:
            rattr = curses.color_pair(_PAIRS["green"])
        elif age < 600:
            rattr = curses.color_pair(_PAIRS["yellow"])
        else:
            rattr = curses.color_pair(_PAIRS["red"])
        put(stdscr, y, max(1, cols - dwidth(right) - 1), right, rattr)

        body = list(sec.lines)[-(h - 1):]
        ly = y + 1
        for tag, kind, text in body:
            prefix = f"[{tag}] " if tag else ""
            full = prefix + text
            line = trunc(full, cols - 3)
            if kind == "note":
                attr = curses.color_pair(_PAIRS["yellow"]) | curses.A_REVERSE
            elif classify(text) == "bad":
                attr = curses.color_pair(_PAIRS["red"]) | curses.A_BOLD
            elif classify(text) == "warn":
                attr = curses.color_pair(_PAIRS["yellow"])
            else:
                attr = curses.color_pair(_PAIRS["white"])
            put(stdscr, ly, 2, line, attr)
            ly += 1
            if ly > y + h - 1:
                break
        y += h

    # ---- footer
    foot = f"[q]退出 [r]重扫 [a]自启:{'ON' if show_autostart else 'OFF'}"
    put(stdscr, rows - 1, 1, foot,
        curses.color_pair(_PAIRS["green"] if show_autostart else _PAIRS["red"]))
    n_files = sum(len(s.tails) for s in sections)
    total = sum(s.stats()[1] for s in sections)
    info = f" poll {POLL_SECONDS:.0f}s · {n_files} tails {fmt_bytes(total)} · {len(sections)} 组"
    put(stdscr, rows - 1, dwidth(foot) + 2, info,
        curses.color_pair(_PAIRS["white"]) | curses.A_DIM)
    stdscr.noutrefresh()
    curses.doupdate()


def run_panel(stdscr, sections, rootfs_ok):
    setup_curses(stdscr)
    show_autostart = autostart_on()
    while True:
        for s in sections:
            s.poll()
        draw(stdscr, sections, show_autostart, rootfs_ok)
        key = stdscr.getch()
        if key in (ord("q"), ord("Q")):
            break
        elif key in (ord("r"), ord("R")):
            for s in sections:
                s.rescan()
        elif key in (ord("a"), ord("A")):
            show_autostart = toggle_autostart()
        # KEY_RESIZE / 超时(-1) → 下一轮重画即可


# ---------------------------------------------------------------- once/smoke
def run_once(sections, rootfs_ok):
    print(f"== crawlpanel once-frame {datetime.now().strftime('%F %T')} ==")
    print(f"rootfs: {'OK' if rootfs_ok else 'MISSING'}  autostart: "
          f"{'ON' if autostart_on() else 'OFF'}  flag: {FLAG_FILE}")
    for sec in sections:
        sec.poll()
        age, size, missing = sec.stats()
        head = f"--- {sec.title}  {sec.head_right()}  {fmt_bytes(size)}"
        if missing:
            head += f"  missing×{missing}"
        print(head)
        for tag, kind, text in list(sec.lines)[-5:]:
            prefix = f"[{tag}] " if tag else ""
            print(f"  {prefix}{text[:140]}")
        if not sec.lines:
            print("  (no lines)")
    return 0


def run_smoke(stdscr, sections, rootfs_ok):
    setup_curses(stdscr)
    for s in sections:
        s.poll()
    draw(stdscr, sections, autostart_on(), rootfs_ok)
    curses.napms(1200)
    return 0


def main():
    ap = argparse.ArgumentParser(description="M11P crawler log panel (Termux)")
    ap.add_argument("--once", action="store_true", help="单帧纯文本输出后退出")
    ap.add_argument("--smoke", action="store_true", help="curses 画一帧自动退出")
    args = ap.parse_args()

    try:
        locale.setlocale(locale.LC_ALL, "C.UTF-8")
    except locale.Error:
        try:
            locale.setlocale(locale.LC_ALL, "")
        except locale.Error:
            pass

    sections = [Section(spec) for spec in SECTIONS]
    rootfs_ok = os.path.isdir(LOGS)

    if args.once:
        sys.exit(run_once(sections, rootfs_ok))
    if args.smoke:
        rc = curses.wrapper(run_smoke, sections, rootfs_ok)
        sys.exit(rc)
    if not sys.stdout.isatty():
        print("crawlpanel: 需要 tty（面板模式）。远程自检请用 --once。", file=sys.stderr)
        sys.exit(2)
    curses.wrapper(run_panel, sections, rootfs_ok)


if __name__ == "__main__":
    main()
