"""Exercise history: bests, trends, totals and progressions, computed from sets.csv.

Every weight is a series of its own, so a trend never compares different loads.
Exercises done per side count twice in the totals.
"""
import datetime as dt
import functools
import re
from collections import Counter, defaultdict

from setwright import text
from setwright.store import parse_date

SECONDS_SUFFIX = "#sec"


@functools.lru_cache(8192)
def key_of(name):
    """One key for all spellings: Pushup, Push-Up, push ups and Push-Ups (feet up) are the same exercise."""
    s = str(name).lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        s = s.replace(a, b)
    s = re.sub(r"push[\s-]*ups?\b|\bpu\b", "pushup", s)
    s = re.sub(r"(pull|chin|sit|step)[\s-]*ups?\b", r"\1up", s)
    s = re.sub(r"\brdl\b", "romanian deadlift", re.sub(r"\bdl\b|\bdeadlifts\b", "deadlift", s))
    s = re.sub(r"\bdb\b|\bkh\b", "dumbbell", s).replace("adv.", "advanced").replace("tucked", "tuck")
    s = re.sub(r"\([^)]*\)", " ", s)
    words = re.findall(r"[a-z0-9]+", s)
    return "".join(w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w for w in words)


def read_entries(rows):
    entries = []
    for r in rows:
        day, sets, name = parse_date(r["Date"]), text.parse_sets(r["Sets"]), text.exercise_name(r["Exercise"])
        if not day or not sets or not name or text.is_side_block(r["Block"]):
            continue
        entries.append({"date": day, "start": r["Start"], "name": name, "weight": text.parse_weight(r["Weight"]), "sets": sets,
                        "unit": "sec" if r["Unit"] == "sec" else "reps", "sides": 2 if r["PerSide"] == "1" else 1})
    return entries


def _mean(values):
    return round(sum(values) / len(values), 1)


def _series(weight, days):
    """days: {date: [entries]} for one weight of one exercise."""
    points = []
    for day in sorted(days):
        sets = [v for e in days[day] for v in e["sets"]]
        points.append({"date": day.isoformat(), "best": max(sets), "sum": sum(sum(e["sets"]) * e["sides"] for e in days[day]), "sets": sets})
    bests = [p["best"] for p in points]
    k = max(1, min(3, len(bests) // 2))
    start, recent = _mean(bests[:k]), _mean(bests[-k:])
    top = max(points, key=lambda p: p["best"])
    return {"weight": weight, "count": len(points), "start": start, "recent": recent,
            "change": round((recent - start) / start * 100) if start and len(bests) >= 4 else None,
            "best": top["best"], "best_date": top["date"], "points": points}


def analyse(entries, progressions, totals):
    grouped = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    names, sided = defaultdict(Counter), set()
    for e in entries:
        key = key_of(e["name"]) + (SECONDS_SUFFIX if e["unit"] == "sec" else "")
        grouped[key][e["weight"]][e["date"]].append(e)
        names[key][e["name"]] += 1
        if e["sides"] == 2:
            sided.add(key)
    steps = {key_of(step): (family, i) for family, chain in progressions.items() for i, step in enumerate(chain)}
    exercises = []
    for key, weights in grouped.items():
        series = sorted((_series(w, days) for w, days in weights.items()), key=lambda s: (-s["count"], -(s["weight"] or 0)))
        dates = sorted({p["date"] for s in series for p in s["points"]})
        years = Counter()
        for s in series:
            for p in s["points"]:
                years[int(p["date"][:4])] += p["sum"]
        plain = key.replace(SECONDS_SUFFIX, "")
        family = steps.get(plain)
        weights_used = [s["weight"] or 0 for s in series]
        exercises.append({"key": key, "name": names[key].most_common(1)[0][0], "unit": "sec" if key != plain else "reps",
                          "count": len(dates), "first": dates[0], "last": dates[-1], "per_side": key in sided,
                          "sum": sum(years.values()), "sets": sum(len(p["sets"]) for s in series for p in s["points"]),
                          "years": dict(years), "max_weight": max(weights_used), "family": family[0] if family else None,
                          "step": family[1] if family else None, "series": series})
    exercises.sort(key=lambda x: (-x["count"], x["name"]))
    return {"exercises": exercises, "families": _families(exercises, progressions), "totals": _totals(exercises, totals),
            "overall": {"reps": sum(x["sum"] for x in exercises if x["unit"] == "reps"),
                        "seconds": sum(x["sum"] for x in exercises if x["unit"] == "sec"),
                        "sets": sum(x["sets"] for x in exercises), "days": len({e["date"] for e in entries})}}


def _families(exercises, progressions):
    families = []
    for family, chain in progressions.items():
        steps = []
        for i, name in enumerate(chain):
            found = [x for x in exercises if (x["family"], x["step"]) == (family, i)]
            if found:
                steps.append({"name": name, "count": sum(x["count"] for x in found), "first": min(x["first"] for x in found),
                              "last": max(x["last"] for x in found), "best": max(s["best"] for x in found for s in x["series"]),
                              "unit": found[0]["unit"], "max_weight": max(x["max_weight"] for x in found), "key": found[0]["key"]})
            else:
                steps.append({"name": name, "count": 0})
        if any(s["count"] for s in steps):
            families.append({"name": family, "steps": steps})
    return families


def _totals(exercises, groups):
    """Sums per movement: every exercise whose name contains one of the words. A word starting with ! excludes."""
    result = []
    for name, words in groups.items():
        wanted = [key_of(w) for w in words if not w.startswith("!")]
        unwanted = [key_of(w[1:]) for w in words if w.startswith("!")]
        parts = [x for x in exercises if any(w and w in x["key"] for w in wanted) and not any(w and w in x["key"] for w in unwanted)]
        if not parts:
            continue
        units = Counter()
        for x in parts:
            units[x["unit"]] += x["count"]
        unit = units.most_common(1)[0][0]
        parts = [x for x in parts if x["unit"] == unit]
        years = Counter()
        for x in parts:
            years.update(x["years"])
        result.append({"name": name, "unit": unit, "sum": sum(x["sum"] for x in parts), "first": min(x["first"] for x in parts),
                       "years": [{"year": y, "sum": years[y]} for y in sorted(years)],
                       "parts": sorted(({"key": x["key"], "name": x["name"], "sum": x["sum"], "count": x["count"], "per_side": x["per_side"]}
                                        for x in parts), key=lambda p: -p["sum"])})
    return result


# ---------- comparison while training ----------

def planned(step):
    """The target as it is written to the log: "3 × 8 to 12"."""
    return "%d × %s" % (step["sets"], step["target"]) if step["sets"] > 1 else step["target"]


def history_for(data, step):
    """Best and latest values of a plan step at exactly this weight, or None."""
    key = key_of(text.exercise_name(step["name"])) + (SECONDS_SUFFIX if step["unit"] == "sec" else "")
    exercise = next((x for x in data["exercises"] if x["key"] == key), None)
    weight = text.parse_weight(step["weight"])
    series = next((s for s in exercise["series"] if s["weight"] == weight), None) if exercise else None
    if not series:
        return None
    latest = series["points"][-1]
    return {"best": series["best"], "last_best": latest["best"], "last_date": latest["date"], "last_sets": latest["sets"],
            "recent": [[p["date"], p["sets"]] for p in series["points"][-5:]]}


def goal_streak(step, plan, rows, changed, steps=()):
    """How many workouts in a row reached the goal, counted on the current step only: same plan, exercise, weight and
    target, and after the last change of this exercise.

    In supersets every set is a plan row of its own ("Row (Set 1)", "Row (Set 2)"). Such rows count together: a workout
    reached the goal only if all of them did. The same goes for an exercise that is in the plan twice. Its warm-up sets do
    not count. steps are all steps of the plan.
    """
    if not step.get("goal"):
        return 0
    name = text.exercise_name(step["name"])
    main = step.get("main", True)
    parts = {(s["name"], planned(s)): s for s in [*steps, step] if s.get("goal") and s["type"] == "exercise"
             and s.get("main", True) == main and text.exercise_name(s["name"]) == name}
    names = {row for row, _ in parts}
    workouts = defaultdict(dict)  # start: {plan row: goal reached}
    for r in rows:
        if r["Plan"] != plan or r["Exercise"] not in names or text.is_side_block(r["Block"]) == main:
            continue
        key = (r["Exercise"], r["Target"])
        part = parts.get(key)  # None: done with another target than the plan has now
        day, sets = parse_date(r["Date"]), text.parse_sets(r["Sets"])
        if not day or not sets:
            continue
        try:
            start = dt.datetime.combine(day, dt.datetime.strptime(r["Start"], "%H:%M").time())
        except ValueError:
            continue
        since = changed.get((plan, r["Exercise"]))
        if since is None or start > since:
            same = part and text.parse_weight(r["Weight"]) == text.parse_weight(part["weight"])
            reached = bool(same) and text.goal_reached(part["goal"], sets)
            workouts[start][key] = reached and workouts[start].get(key, True)
    streak = 0
    for start in sorted(workouts, reverse=True):
        if len(workouts[start]) < len(parts) or not all(workouts[start].values()):
            break
        streak += 1
    return streak


def add_history(plans, data, rows, changed):
    for plan in plans:
        for step in plan["steps"]:
            if step["type"] == "exercise":
                step["history"] = history_for(data, step)
                step["streak"] = goal_streak(step, plan["name"], rows, changed, plan["steps"])
    return plans
