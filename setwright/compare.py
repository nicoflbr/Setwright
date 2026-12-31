"""Two points in time side by side: what each exercise was like then and what it is like now.

The state of an exercise on a day is its latest training up to that day. Exercises that were started later are compared
with their own first training, so the first workout can be compared with today although the plan has changed since.
"""
import datetime as dt
from collections import defaultdict

from setwright.exercises import SECONDS_SUFFIX, key_of

CURRENT = 30  # days without training after which an exercise no longer counts as part of the training


def _state(day, entries):
    """All sets at the heaviest weight of that day."""
    heaviest = max(e["weight"] or 0 for e in entries)
    return {"date": day.isoformat(), "weight": heaviest or None, "sets": [v for e in entries if (e["weight"] or 0) == heaviest for v in e["sets"]]}


def _change(then, now):
    """Counts all sets: 8/8/8 is more than 9/7/7. With a different number of sets, only as many as both have, from the
    first one on, so a shorter plan is no step back. up and down only if weight and result agree: more weight for fewer
    reps is neither.
    """
    both = min(len(then["sets"]), len(now["sets"]))
    before = sum(then["sets"][:both])
    weight, best = (now["weight"] or 0) - (then["weight"] or 0), sum(now["sets"][:both]) - before
    trend = "same" if not weight and not best else "up" if weight >= 0 and best >= 0 else "down" if weight <= 0 and best <= 0 else "mixed"
    return {"trend": trend, "weight": round(weight, 2), "percent": round(best / before * 100) if not weight and before else None}


def sums(entries, workouts):
    return {"workouts": len(workouts), "seconds": sum(w["seconds"] for w in workouts), "sets": sum(len(e["sets"]) for e in entries),
            "reps": sum(sum(e["sets"]) * e["sides"] for e in entries if e["unit"] == "reps"),
            "holds": sum(sum(e["sets"]) * e["sides"] for e in entries if e["unit"] == "sec")}


def _day(day, entries, workouts):
    entries, workouts = [e for e in entries if e["date"] == day], [w for w in workouts if w["date"] == day]
    return dict(sums(entries, workouts), date=day.isoformat(), plans=list(dict.fromkeys(w["plan"] for w in workouts if w["plan"])))


def _ladders(progressions, days, then, now):
    """The furthest step of each progression that was trained up to each of the two days."""
    first, trained = {}, set()  # trained: on the second day itself
    for key, found in days.items():
        plain = key.replace(SECONDS_SUFFIX, "")
        first[plain] = min(first.get(plain, dt.date.max), min(found))
        if now in found:
            trained.add(plain)
    result = []
    for family, chain in progressions.items():
        def furthest(day):
            return max((i for i, name in enumerate(chain) if first.get(key_of(name), dt.date.max) <= day), default=None)
        if furthest(now) is not None:
            before = furthest(then)
            result.append({"name": family, "then": None if before is None else chain[before], "now": chain[furthest(now)], "up": before is None or furthest(now) > before,
                           "in_workout": any(key_of(name) in trained for name in chain)})
    return result


def best_steps(entries, progressions, then, now):
    """The furthest step of each progression up to two days, from all entries."""
    days = defaultdict(set)
    for e in entries:
        days[key_of(e["name"])].add(e["date"])
    return _ladders(progressions, days, then, now)


def compare(entries, workouts, progressions, start, end):
    """workouts: [{date, plan, seconds}]. start and end are days, start None is the very first one."""
    known = sorted({x["date"] for x in [*entries, *workouts]})
    if not known:
        raise ValueError("No workouts logged yet.")
    start = max(start or known[0], known[0])
    end = max(end, known[0])
    start, end = min(start, end), max(start, end)
    then, now = (max(d for d in known if d <= day) for day in (start, end))
    days, names = defaultdict(lambda: defaultdict(list)), {}
    for e in entries:
        if e["date"] <= now:
            key = key_of(e["name"]) + (SECONDS_SUFFIX if e["unit"] == "sec" else "")
            days[key][e["date"]].append(e)
            if e["date"] >= names.get(key, (e["date"],))[0]:
                names[key] = e["date"], e["name"]  # the latest spelling
    rows = []
    for key, found in days.items():
        order = sorted(found)
        last, before = order[-1], [d for d in order if d <= then]
        if last <= then:
            continue  # nothing happened in between
        base = before[-1] if before else order[0]
        old, new = _state(base, found[base]) if base != last else None, _state(last, found[last])
        rows.append({"key": key, "name": names[key][1], "unit": "sec" if key.endswith(SECONDS_SUFFIX) else "reps", "count": sum(d >= base for d in order),
                     "later": not before, "in_workout": last == now, "current": (end - last).days <= CURRENT, "then": old, "now": new, "change": _change(old, new) if old else None})
    rows.sort(key=lambda r: (-r["count"], r["name"]))
    between = [[x for x in xs if then <= x["date"] <= now] for xs in (entries, workouts)]
    return {"then": _day(then, entries, workouts), "now": _day(now, entries, workouts), "days": (now - then).days, "between": sums(*between),
            "ladders": _ladders(progressions, days, then, now), "exercises": rows}


def parse_day(value, today=None):
    """"2026-05-04", "first" (None) or "today"."""
    if value == "first":
        return None
    if value == "today":
        return today or dt.date.today()
    try:
        return dt.date.fromisoformat(value)
    except ValueError:
        raise ValueError("Please choose a valid date.")
