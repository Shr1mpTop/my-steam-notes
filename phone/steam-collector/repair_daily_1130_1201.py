"""One-off repair: recompute daily_playtime for 2026-11-30 / 2026-12-01 using a
per-appid lookback baseline (the same rule the collector now uses).

Bug: the collector took "all rows of the last snapshot day" as the baseline.
After a multi-day outage that day held only 2-6 games, so every game missing
from it got daily_playtime = playtime_forever (lifetime minutes) —
11-30: 807h, 12-01: 3285h.

Fix: for each row on those dates, baseline = that appid's latest snapshot
strictly BEFORE the row's date (earlier bad dates qualify: their
playtime_forever is correct, only daily_playtime was wrong), daily_playtime =
playtime_forever - baseline (>=0). For appids with no prior snapshot, fall back
to rtime_last_played: minutes count only if last played on/after that date
(else the minutes belong to an unobserved past -> 0).

Usage: python repair_daily_1130_1201.py [--apply]   (default: dry-run)
"""
import sqlite3
import sys
from datetime import datetime, timezone, timedelta

DB = "/root/steam-notes/data/steam.db"
BAD_DATES = ("2026-11-30", "2026-12-01")
TZ = timezone(timedelta(hours=8))
APPLY = "--apply" in sys.argv

conn = sqlite3.connect(DB, timeout=30)
conn.row_factory = sqlite3.Row
conn.execute("PRAGMA busy_timeout = 30000")


def baseline(appid, before):
    """Latest snapshot strictly before `before`. Earlier bad dates are fine as a
    baseline — their playtime_forever is correct, only daily_playtime was wrong —
    so process dates in order and each date builds on the previous one."""
    r = conn.execute(
        "SELECT playtime_forever FROM daily_snapshots "
        "WHERE appid=? AND date<? ORDER BY date DESC LIMIT 1",
        (appid, before),
    ).fetchone()
    return (r["playtime_forever"] or 0) if r else None


def day_start(date_str):
    return int(datetime.strptime(date_str, "%Y-%m-%d").replace(tzinfo=TZ).timestamp())


plan = []
for d in BAD_DATES:
    rows = conn.execute(
        "SELECT s.appid, s.name, s.playtime_forever, s.daily_playtime, o.rtime_last_played "
        "FROM daily_snapshots s LEFT JOIN owned_games o ON o.appid=s.appid WHERE s.date=?",
        (d,),
    ).fetchall()
    ds = day_start(d)
    for r in rows:
        base = baseline(r["appid"], d)
        pt = r["playtime_forever"] or 0
        if base is not None:
            new = max(0, pt - base)
            why = f"base={base}"
        else:
            last = r["rtime_last_played"] or 0
            new = pt if last >= ds else 0
            why = f"no-base,last_played={'today+' if last >= ds else datetime.fromtimestamp(last, TZ).strftime('%Y-%m-%d') if last else '?'}"
        if new != (r["daily_playtime"] or 0):
            plan.append((new, d, r["appid"], r["name"], r["daily_playtime"], pt, why))

print(f"mode: {'APPLY' if APPLY else 'DRY-RUN'} | rows to change: {len(plan)}")
for new, d, appid, name, old, pt, why in sorted(plan, key=lambda x: (x[1], -x[0])):
    if old and old > 600 or new > 60:
        print(f"  {d} {appid:>8} {name[:34]:<34} {old or 0:>6} -> {new:>5}  ({why}, pt={pt})")

if APPLY:
    with conn:
        conn.executemany(
            "UPDATE daily_snapshots SET daily_playtime=? WHERE date=? AND appid=?",
            [(new, d, appid) for new, d, appid, *_ in plan],
        )
    print("applied.")
    for d in BAD_DATES:
        n, tot = conn.execute(
            "SELECT COUNT(*), SUM(daily_playtime) FROM daily_snapshots WHERE date=?", (d,)
        ).fetchone()
        played = conn.execute(
            "SELECT COUNT(*) FROM daily_snapshots WHERE date=? AND daily_playtime>0", (d,)
        ).fetchone()[0]
        print(f"  {d}: rows={n} played={played} total={round((tot or 0)/60.0, 2)}h")
    conn.execute("PRAGMA wal_checkpoint(PASSIVE)")
conn.close()
