import datetime as dt
import unittest

from setwright.recap import recap


def day(text):
    return dt.date.fromisoformat(text)


def entry(date, name, sets, weight=None, unit="reps", sides=1):
    return {"date": day(date), "start": "", "name": name, "weight": weight, "sets": sets, "unit": unit, "sides": sides}


def done(date, seconds=1800):
    return {"date": day(date), "plan": "A", "seconds": seconds}


LADDER = {"Planche": ["Tuck Planche", "Straddle Planche", "Full Planche"]}
TOTALS = {"Push-Ups": ["Push-Up"]}


class RecapTest(unittest.TestCase):
    def run_recap(self, entries=(), workouts=(), year=None, today="2026-12-31"):
        return recap(list(entries), list(workouts), LADDER, TOTALS, year, day(today))

    def test_only_the_year_counts(self):
        entries = [entry("2025-12-31", "Push-Up", [50]), entry("2026-01-01", "Push-Up", [10, 8]), entry("2026-12-31", "Lunge", [5], sides=2)]
        r = self.run_recap(entries, [done("2025-12-31"), done("2026-01-01"), done("2026-12-31", 600), done("2026-12-31", 900)])
        self.assertEqual((r["year"], r["years"], r["complete"]), (2026, [2026, 2025], True))
        self.assertEqual(r["sums"], {"workouts": 3, "seconds": 3300, "sets": 3, "reps": 28, "holds": 0})
        self.assertEqual(r["days"], {"2026-01-01": 1800, "2026-12-31": 1500})  # two workouts on one day
        self.assertEqual((r["months"][0], r["months"][11], sum(r["weekdays"])), (1, 2, 3))
        self.assertEqual(r["totals"], [{"name": "Push-Ups", "unit": "reps", "sum": 18}])

    def test_year(self):
        workouts = [done("2024-05-01"), done("2025-05-01"), done("2026-01-02")]
        self.assertEqual(self.run_recap(workouts=workouts, today="2026-01-05")["year"], 2025)
        self.assertEqual(self.run_recap(workouts=workouts[2:], today="2026-01-05")["year"], 2026)
        running = self.run_recap(workouts=workouts, year=2026, today="2026-01-05")
        self.assertEqual((running["complete"], running["until"]), (False, "2026-01-05"))
        for wrong, found in ((2023, workouts), (None, [])):
            with self.assertRaises(ValueError):
                self.run_recap(workouts=found, year=wrong)

    def test_streak(self):
        r = self.run_recap(workouts=[done(d) for d in ("2026-03-01", "2026-03-02", "2026-03-15", "2026-03-20", "2026-04-20")])
        self.assertEqual(r["streak"], 4)  # from Sunday to the Monday after it is a new week

    def test_progress(self):
        days = ["2026-0%d-01" % m for m in range(1, 7)]
        entries = [entry(d, "Push-Up", [10 + i, 9]) for i, d in enumerate(days)]
        entries += [entry(d, "Curl", [12 - i], 10 + 2 * (i > 2)) for i, d in enumerate(days)]
        entries += [entry(d, "Dip", [10 - i]) for i, d in enumerate(days)]
        entries += [entry(d, "Row", [1 + i]) for i, d in enumerate(days[:4])]
        found = {p["name"]: p for p in self.run_recap(entries, [done(days[0])])["progress"]}
        self.assertEqual(set(found), {"Push-Up", "Curl"})  # no progress, or not done often enough
        self.assertEqual((found["Push-Up"]["then"]["best"], found["Push-Up"]["now"]["best"]), (10, 15))
        self.assertEqual((found["Curl"]["then"], found["Curl"]["now"]), ({"weight": 10, "best": 12}, {"weight": 12, "best": 9}))

    def test_new_steps(self):
        entries = [entry("2025-05-01", "Tuck Planche", [9], unit="sec"), entry("2026-05-01", "Straddle Planche", [2], unit="sec")]
        steps = self.run_recap(entries, [done("2025-05-01"), done("2026-05-01")])["steps"]
        self.assertEqual([(s["then"], s["now"]) for s in steps], [("Tuck Planche", "Straddle Planche")])
        self.assertEqual(self.run_recap(entries[:1], [done("2026-05-01")])["steps"], [])
        self.assertEqual(self.run_recap(entries[1:], [done("2026-05-01")])["steps"], [])  # the start of a progression is no new step
