"""Fills a new, empty folder with invented workouts: python tools/demo_data.py FOLDER, then start Setwright with --data FOLDER.

Used for the screenshots and for trying things out. Nothing in here comes from a real person.
"""
import datetime as dt
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from setwright import exercises, plans, text  # noqa: E402
from setwright.store import JOURNAL, SETS, TOTAL, WORKOUTS, Store, clock  # noqa: E402

DAYS = {0: "Full Body A", 2: "Skills", 4: "Full Body B"}
WEEKS = 120


def main(folder, today=None):
    folder, today, pick = Path(folder), today or dt.date.today(), random.Random(7)
    if folder.exists() and any(folder.iterdir()):
        raise SystemExit("The folder is not empty: %s" % folder)
    folder.mkdir(parents=True, exist_ok=True)
    plans.create_starter(folder / "Plans.xlsx")
    found = {p["name"]: p for p in plans.load(folder / "Plans.xlsx")}
    workouts, sets, journal = [], [], []
    first = today - dt.timedelta(days=today.weekday() + 7 * WEEKS)
    for n in range((today - first).days):
        day = first + dt.timedelta(days=n)
        plan = found.get(DAYS.get(day.weekday()))
        if not plan or pick.random() < 0.14:
            continue
        form = 0.62 + 0.42 * n / (7 * WEEKS) + pick.uniform(-0.05, 0.05)
        base = {"Date": day.isoformat(), "Start": "%02d:%02d" % (pick.choice((17, 18, 19)), pick.randrange(60)), "Plan": plan["name"]}
        total = 0
        for i, block in enumerate(plan["blocks"]):
            steps = [s for s in plan["steps"] if s["block"] == i]
            seconds = int(sum(s["sets"] * (45 + s["rest"]) for s in steps) * pick.uniform(0.9, 1.15))
            total += seconds
            workouts.append(dict(base, Block=block["name"], Target=block["target"], Duration=clock(seconds), Seconds=seconds))
            for s in steps:
                if s["type"] != "exercise" or not s["value"]:
                    continue
                top = s["goal"]["value"] if s["goal"] else s["value"]
                done = [max(1, round(top * form - k * 0.4 + pick.uniform(-0.6, 0.6))) for k in range(s["sets"])]
                weight = s["weight"]
                if text.is_number(weight) and n < 7 * WEEKS * 0.55:
                    weight = text.format_number(text.to_float(weight) - 4)
                sets.append(dict(base, Block=block["name"], Exercise=s["name"], Weight=weight, Target=exercises.planned(s),
                                 Sets="/".join(map(str, done)), Unit=s["unit"], PerSide="1" if s["per_side"] else ""))
        workouts.append(dict(base, Block=TOTAL, Target="", Duration=clock(total), Seconds=total))
        journal.append(dict(zip(JOURNAL, list(base.values()) + [pick.choice("0001"), "0", "", ""])))
    store = Store(folder)
    store.workouts.write(workouts)
    store.sets.write(sets)
    store.journal.write(journal)
    print("%d workouts in %s" % (len(journal), folder))


if __name__ == "__main__":
    main(*sys.argv[1:2] or [sys.exit(__doc__)])
