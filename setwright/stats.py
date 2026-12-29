"""Time statistics: how often, how long, which plans, how long each block takes."""
import datetime as dt
from collections import defaultdict

from setwright.store import TOTAL, _seconds, parse_date

MAX_SECONDS = 12 * 3600  # longer entries are a forgotten timer
MONTHS = 24


def _group(entries):
    total = sum(e["seconds"] for e in entries)
    return {"count": len(entries), "seconds": total, "average": round(total / len(entries)) if entries else 0}


def _week(day):
    return day - dt.timedelta(days=day.weekday())


def _streak(days, today):
    """Weeks in a row with at least one workout. The running week only counts once it has one."""
    weeks = {_week(d) for d in days}
    week = _week(today)
    if week not in weeks:
        week -= dt.timedelta(days=7)
    count = 0
    while week in weeks:
        count += 1
        week -= dt.timedelta(days=7)
    return count


def list_totals(rows, today=None):
    """Every workout as {date, plan, seconds}, without future dates and forgotten timers."""
    today = today or dt.date.today()
    found = ({"date": parse_date(r["Date"]), "plan": r["Plan"], "seconds": _seconds(r)} for r in rows if r["Block"] == TOTAL)
    return [w for w in found if w["date"] and w["date"] <= today and 0 < w["seconds"] <= MAX_SECONDS]


def time_stats(rows, today=None):
    today = today or dt.date.today()
    workouts, blocks = [], defaultdict(list)
    for r in rows:
        day, seconds = parse_date(r["Date"]), _seconds(r)
        if not day or day > today or not 0 < seconds <= MAX_SECONDS:
            continue
        entry = {"date": day, "plan": r["Plan"], "seconds": seconds}
        if r["Block"] == TOTAL:
            workouts.append(entry)
        else:
            blocks[(r["Plan"], r["Block"])].append(dict(entry, target=r["Target"]))
    workouts.sort(key=lambda e: e["date"])
    years, months, weekdays, plans = (defaultdict(list) for _ in range(4))
    for e in workouts:
        years[e["date"].year].append(e)
        months[(e["date"].year, e["date"].month)].append(e)
        weekdays[e["date"].weekday()].append(e)
        plans[e["plan"]].append(e)
    result = {"total": _group(workouts), "streak": _streak([e["date"] for e in workouts], today)}
    if workouts:
        longest = max(workouts, key=lambda e: e["seconds"])
        result["total"].update(first=workouts[0]["date"].isoformat(), last=workouts[-1]["date"].isoformat(),
                               longest=dict(longest, date=longest["date"].isoformat()))
    result["this_year"] = _group(years[today.year])
    result["days_30"] = _group([e for e in workouts if (today - e["date"]).days < 30])
    result["days_7"] = _group([e for e in workouts if (today - e["date"]).days < 7])
    first_year = workouts[0]["date"].year if workouts else today.year
    result["years"] = [dict(_group(years[y]), year=y) for y in range(first_year, today.year + 1)] if workouts else []
    series, year, month = [], today.year, today.month
    for _ in range(MONTHS):
        series.append(dict(_group(months[(year, month)]), year=year, month=month))
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    result["months"] = series[::-1]
    result["weekdays"] = [dict(_group(weekdays[d]), day=d) for d in range(7)]
    result["plans"] = sorted((dict(_group(es), name=name, last=es[-1]["date"].isoformat()) for name, es in plans.items()),
                             key=lambda p: -p["count"])
    result["blocks"] = []
    for (plan, block), es in blocks.items():
        es.sort(key=lambda e: e["date"])
        result["blocks"].append(dict(_group(es), plan=plan, block=block, target=es[-1]["target"], last_seconds=es[-1]["seconds"],
                                     last=es[-1]["date"].isoformat()))
    result["blocks"].sort(key=lambda b: b["last"], reverse=True)
    return result
