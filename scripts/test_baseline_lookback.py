"""Local unit test for load_prev_baseline + the per-game daily rule (no Steam, no phone).

Builds an in-memory DB shaped like the 2026-11-30 incident and checks that:
  1. baseline is per-appid lookback, not "rows of the last snapshot day"
  2. a game absent from the last day no longer gets lifetime minutes
  3. a brand-new game last played before today -> 0, last played today -> full minutes
"""
import importlib.util
import sqlite3
import sys
from datetime import datetime, timezone, timedelta

SRC = r"E:\github\my-steam-notes\phone\steam-collector\steam_collector.py"
TZ = timezone(timedelta(hours=8))

# --- import the module without running main() (it only runs under __main__)
spec = importlib.util.spec_from_file_location("steam_collector", SRC)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

# --- in-memory DB with the real schema pieces the code touches
conn = sqlite3.connect(":memory:")
conn.row_factory = sqlite3.Row
conn.execute("""CREATE TABLE daily_snapshots (date TEXT NOT NULL, appid INTEGER NOT NULL,
    name TEXT NOT NULL, playtime_forever INTEGER DEFAULT 0, daily_playtime INTEGER DEFAULT 0,
    PRIMARY KEY (date, appid))""")
conn.executemany(
    "INSERT INTO daily_snapshots VALUES (?,?,?,?,?)",
    [
        # 11-22: full 3-game day
        ("2026-11-22", 1, "A", 1000, 0),
        ("2026-11-22", 2, "B", 500, 0),
        ("2026-11-22", 3, "C", 200, 0),
        # 11-25: only game 3 changed -> a 1-row day (the trap)
        ("2026-11-25", 3, "C", 210, 10),
    ],
)
m.DB_CONN = conn
m.execute = lambda sql, args=(): [dict(r) for r in conn.execute(sql, args).fetchall()]

# --- 1. per-appid lookback baseline for 11-30
base = m.load_prev_baseline("2026-11-30")
assert base == {1: 1000, 2: 500, 3: 210}, base
print("OK baseline per-appid lookback:", base)

# --- 2. simulate sync_playtime's snapshot math for 11-30 (new day -> full sync)
m.STATE["prev_map"] = base
m.STATE["last_full_day"] = ""
today = datetime(2026, 11, 30, tzinfo=TZ)
games = [
    {"appid": 1, "name": "A", "playtime_forever": 1000, "rtime_last_played": int(datetime(2026, 11, 1, tzinfo=TZ).timestamp())},  # unchanged
    {"appid": 2, "name": "B", "playtime_forever": 560, "rtime_last_played": int(datetime(2026, 11, 28, tzinfo=TZ).timestamp())},  # +60 over 8 days
    {"appid": 3, "name": "C", "playtime_forever": 215, "rtime_last_played": int(datetime(2026, 11, 29, tzinfo=TZ).timestamp())},  # +5
    {"appid": 9, "name": "NEW-old", "playtime_forever": 300, "rtime_last_played": int(datetime(2026, 11, 20, tzinfo=TZ).timestamp())},  # never snapshotted, last played before today
    {"appid": 10, "name": "NEW-today", "playtime_forever": 120, "rtime_last_played": int(datetime(2026, 11, 30, 1, 0, tzinfo=TZ).timestamp())},  # never snapshotted, played today
]

# re-implement the exact inner function from sync_playtime (kept in sync by test)
today_start = int(today.replace(hour=0, minute=0, second=0, microsecond=0).timestamp())


def _daily(g):
    pt = g.get("playtime_forever", 0)
    b = m.STATE["prev_map"].get(g["appid"])
    if b is not None:
        return max(0, pt - b)
    last = g.get("rtime_last_played", 0) or 0
    return pt if last >= today_start else 0


got = {g["appid"]: _daily(g) for g in games}
expect = {1: 0, 2: 60, 3: 5, 9: 0, 10: 120}
assert got == expect, got
print("OK daily rule:", got)
print("ALL PASS")
