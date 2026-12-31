"""Year in review: one calendar year in numbers, for the story image. A running year counts up to today."""
import datetime as dt
from collections import Counter, defaultdict

from setwright import exercises
from setwright.compare import best_steps, sums

OFTEN = 5  # training days an exercise needs before its progress says anything


def _longest_streak(days):
    """The most weeks in a row with at least one workout."""
    weeks, best, run, before = sorted({d - dt.timedelta(days=d.weekday()) for d in days}), 0, 0, None
    for week in weeks:
        run = run + 1 if before and week - before == dt.timedelta(days=7) else 1
        best, before = max(best, run), week
    return best


def _progress(found):
    """Best set of the first training day of the year against the best one at the heaviest weight of the year.
    More weight counts as progress on its own, at the same weight the result has to be better."""
    result = []
    for x in found:
        points = [(p["date"], s["weight"] or 0, p["best"]) for s in x["series"] for p in s["points"]]
        if x["count"] < OFTEN:
            continue
        first = max((weight, best) for date, weight, best in points if date == x["first"])
        top = max((weight, best) for _, weight, best in points)
        if top > first:
            then, now = ({"weight": weight or None, "best": best} for weight, best in (first, top))
            result.append({"name": x["name"], "unit": x["unit"], "count": x["count"], "then": then, "now": now})
    return result  # the most trained ones first, like found


def recap(entries, workouts, progressions, totals, year=None, today=None):
    """entries as in exercises.read_entries, workouts: [{date, plan, seconds}] without future dates."""
    today = today or dt.date.today()
    years = sorted({w["date"].year for w in workouts}, reverse=True)
    if not years:
        raise ValueError("No workouts logged yet.")
    if year is None:  # from November on this year, before that the last one, if there is something in it
        wanted = today.year if today.month >= 11 else today.year - 1
        year = wanted if wanted in years else years[0]
    if year not in years:
        raise ValueError("No workouts in %s." % year)
    start, end = dt.date(year, 1, 1), min(today, dt.date(year, 12, 31))

    def within(items, a, b):
        return [x for x in items if a <= x["date"] <= b]

    done, sets = within(workouts, start, end), within(entries, start, end)
    days = defaultdict(int)
    for w in done:
        days[w["date"]] += w["seconds"]
    months, weekdays = Counter(w["date"].month for w in done), Counter(w["date"].weekday() for w in done)
    data = exercises.analyse(sets, progressions, totals)
    return {"year": year, "years": years, "complete": today >= dt.date(year, 12, 31), "until": end.isoformat(),
            "sums": sums(sets, done),
            "days": {d.isoformat(): s for d, s in sorted(days.items())}, "months": [months[m] for m in range(1, 13)],
            "weekdays": [weekdays[d] for d in range(7)], "streak": _longest_streak(days),
            "exercises": [{"name": x["name"], "unit": x["unit"], "count": x["count"], "sum": x["sum"]} for x in data["exercises"][:8]],
            "totals": [{"name": t["name"], "unit": t["unit"], "sum": t["sum"]} for t in data["totals"]],
            "progress": _progress(data["exercises"]),
            "steps": [s for s in best_steps(entries, progressions, start - dt.timedelta(days=1), end) if s["up"] and s["then"]]}
