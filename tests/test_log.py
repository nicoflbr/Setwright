import datetime as dt
import tempfile
import unittest
from pathlib import Path

from setwright import exercises, stats, text
from setwright.store import SETS, WORKOUTS, Store, StoreError


def ms(*when):
    return dt.datetime(*when).timestamp() * 1000


def workout(when, sets, plan="A", total=1800, **more):
    return dict({"plan": plan, "start_ms": ms(*when), "total": total, "blocks": [{"name": "Main", "target": "", "seconds": total - 60}],
                 "sets": sets, "pain": 2, "where": "elbow", "notes": "line one\nline \"two\"; ü"}, **more)


def done(name, sets, weight="", target="3 × 8 to 12", unit="reps", per_side=False, block="Main"):
    return {"block": block, "name": name, "weight": weight, "target": target, "sets": sets, "unit": unit, "per_side": per_side}


class LogTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.store = Store(self.folder)

    def test_round_trip(self):
        data = workout((2026, 5, 4, 18, 30), [done("Push-Up", "12/10/8"), done("Dip", ""), done("Row", "8,5/8", "16", per_side=True)])
        self.assertFalse(self.store.add_workout(data)["repeated"])
        self.assertTrue(self.store.add_workout(data)["repeated"])
        found = self.store.last_workout()
        self.assertEqual((found["date"], found["start"], found["total"]), ("2026-05-04", "18:30", 1800))
        self.assertEqual([s["sets"] for s in found["sets"]], ["12/10/8", "8.5/8"])
        self.assertEqual(found["journal"]["notes"], "line one\nline \"two\"; ü")

    def test_update_and_delete(self):
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12"), done("Dip", "5")]))
        self.store.add_workout(workout((2026, 5, 6, 18, 30), [done("Push-Up", "13")]))
        self.store.update_workout("2026-05-04", "18:30", "A", ["14 / 12", ""], {"pain": 5, "notes": "fixed"})
        found = self.store.workout("2026-05-04", "18:30", "A")
        self.assertEqual([s["sets"] for s in found["sets"]], ["14/12"])
        self.assertEqual((found["journal"]["pain"], found["journal"]["notes"]), ("5", "fixed"))
        self.store.delete_workout("2026-05-04", "18:30", "A")
        self.assertEqual([w["date"] for w in self.store.list_workouts()], ["2026-05-06"])
        self.assertEqual(len(self.store.sets.read()), 1)

    def test_delete_and_bring_back(self):
        for day in (4, 5, 6):
            self.store.add_workout(workout((2026, 5, day, 18, 30), [done("Push-Up", str(day)), done("Dip", "5")]))
        tables = (self.store.sets, self.store.journal, self.store.workouts)
        before = [t.path.read_bytes() for t in tables]
        self.store.delete_workout("2026-05-05", "18:30", "A")
        with self.assertRaises(StoreError):
            self.store.restore_workout("2026-05-04", "18:30", "A")
        self.assertEqual(len(self.store.list_workouts()), 2)
        self.store.restore_workout("2026-05-05", "18:30", "A")
        self.assertEqual([t.path.read_bytes() for t in tables], before)
        with self.assertRaises(StoreError):
            self.store.restore_workout("2026-05-05", "18:30", "A")

    def test_bring_back_after_a_new_workout(self):
        for day in (4, 5):
            self.store.add_workout(workout((2026, 5, day, 18, 30), [done("Push-Up", str(day))]))
        self.store.delete_workout("2026-05-04", "18:30", "A")
        self.store.add_workout(workout((2026, 5, 6, 18, 30), [done("Push-Up", "6")]))
        self.store.restore_workout("2026-05-04", "18:30", "A")
        self.assertEqual([r["Sets"] for r in self.store.sets.read()], ["4", "5", "6"])
        self.assertEqual(len(self.store.list_workouts()), 3)

    def test_a_typing_mistake_removes_nothing(self):
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12"), done("Dip", "5")]))
        with self.assertRaises(StoreError) as caught:
            self.store.update_workout("2026-05-04", "18:30", "A", ["13", "zwölf"], {"pain": 5})
        self.assertIn("zwölf", str(caught.exception))
        found = self.store.last_workout()
        self.assertEqual(([s["sets"] for s in found["sets"]], found["journal"]["pain"]), (["12", "5"], "2"))

    def test_a_workout_added_later_does_not_ask_for_pain(self):
        now = dt.datetime(2026, 5, 5, 18, 30)
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")], late=True))
        self.assertEqual(self.store.last_workout()["journal"]["pain_24h"], "-")
        self.assertIsNone(self.store.journal_overview(now)["due"])

    def test_locked_file_waits(self):
        import ctypes
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")]))
        kernel = ctypes.windll.kernel32
        kernel.CreateFileW.restype = ctypes.c_void_p
        handle = kernel.CreateFileW(str(self.store.sets.path), 0x80000000, 1, None, 3, 0, None)
        try:
            self.store.add_workout(workout((2026, 5, 5, 18, 30), [done("Push-Up", "13")]))
            self.assertTrue(self.store.sets.waiting.exists())
            self.assertEqual(len(self.store.sets.read()), 2)
        finally:
            kernel.CloseHandle(ctypes.c_void_p(handle))
        self.store.add_workout(workout((2026, 5, 6, 18, 30), [done("Push-Up", "14")]))
        self.assertFalse(self.store.sets.waiting.exists())
        self.assertEqual([r["Sets"] for r in self.store.sets.read()], ["12", "13", "14"])

    def test_file_saved_by_german_excel(self):
        self.store.sets.path.write_bytes((";".join(SETS) + "\r\n04.05.2026;18:30;A;Main;Liegestütz;;3 × 8;10/8;reps;\r\n").encode("cp1252"))
        entries = exercises.read_entries(self.store.sets.read())
        self.assertEqual((entries[0]["date"], entries[0]["name"]), (dt.date(2026, 5, 4), "Liegestütz"))

    def test_pain_question(self):
        self.store.add_workout(workout((2026, 5, 4, 18, 30), []))
        self.assertIsNone(self.store.journal_overview(dt.datetime(2026, 5, 4, 20, 0))["due"])
        self.assertEqual(self.store.journal_overview(dt.datetime(2026, 5, 5, 18, 0))["due"]["plan"], "A")
        self.store.set_pain_24h("2026-05-04", "18:30", "A", None)
        self.assertIsNone(self.store.journal_overview(dt.datetime(2026, 5, 5, 18, 0))["due"])

    def test_time_stats(self):
        rows = [dict(zip(WORKOUTS, (d, "10:00", "A", "Total", "", "", s))) for d, s in
                (("2026-05-04", 1800), ("2026-04-28", 3600), ("2026-04-22", 60), ("2026-04-01", 60), ("2099-01-01", 60), ("oops", 60))]
        result = stats.time_stats(rows, dt.date(2026, 5, 12))
        self.assertEqual((result["total"]["count"], result["total"]["longest"]["seconds"], result["streak"]), (4, 3600, 3))
        self.assertEqual(result["months"][-1]["count"], 1)
        self.assertEqual(stats.time_stats([])["total"]["count"], 0)

    def test_analysis(self):
        for day, value in enumerate(("8/8", "9/8", "10/9", "12/10"), 1):
            self.store.add_workout(workout((2026, 5, day, 18, 0), [
                done("Push Ups" if day == 1 else "Push-Up", value), done("Row (DB)", value, "16", per_side=True),
                done("Plank", "40", unit="sec"), done("Wrist circles", "30", block="Warm-up")]))
        result = exercises.analyse(exercises.read_entries(self.store.sets.read()), {"Push": ["Knee Push-Up", "Push-Up"]},
                                   {"Push-Ups": ["Push-Up"], "Rows": ["Row"], "None": ["Curl"]})
        push = next(x for x in result["exercises"] if x["name"] == "Push-Up")
        self.assertEqual((push["count"], push["sum"], push["series"][0]["change"], push["step"]), (4, 74, 29, 1))
        self.assertEqual([(t["name"], t["sum"]) for t in result["totals"]], [("Push-Ups", 74), ("Rows", 148)])
        self.assertEqual(result["overall"], {"reps": 222, "seconds": 160, "sets": 20, "days": 4})
        self.assertEqual([s["count"] for s in result["families"][0]["steps"]], [0, 4])

    def test_goal_streak(self):
        step = {"type": "exercise", "name": "Push-Up", "target": "8 to 12", "sets": 3, "weight": "", "unit": "reps", "goal": None}
        step["goal"] = text.goal_of(step)
        for day, value in enumerate(("12/12/12", "12/12/11", "12/12/12", "13/12/12"), 1):
            self.store.add_workout(workout((2026, 5, day, 18, 0), [done("Push-Up", value)]))
        rows = self.store.sets.read()
        self.assertEqual(exercises.goal_streak(step, "A", rows, {}), 2)
        self.assertEqual(exercises.goal_streak(step, "A", rows, {("A", "Push-Up"): dt.datetime(2026, 5, 3, 20)}), 1)
        self.assertEqual(exercises.goal_streak(dict(step, weight="10"), "A", rows, {}), 0)
        self.assertEqual(exercises.goal_streak(step, "B", rows, {}), 0)

    def test_goal_streak_needs_all_sets_of_a_superset(self):
        steps = [{"type": "exercise", "name": "↳ Row (Set %d)" % n, "target": "8 to 12", "sets": 1, "weight": "", "unit": "reps", "goal": None}
                 for n in (1, 2)]
        for s in steps:
            s["goal"] = text.goal_of(s)

        def streaks(changed=None):
            rows = self.store.sets.read()
            return [exercises.goal_streak(s, "A", rows, changed or {}, steps) for s in steps]

        def train(day, *values):
            self.store.add_workout(workout((2026, 5, day, 18, 0), [dict(done(s["name"], v), target="8 to 12") for s, v in zip(steps, values)]))

        train(1, "12", "9")
        train(2, "12", "12")
        self.assertEqual(streaks(), [1, 1])
        train(3, "12", "12")
        self.assertEqual(streaks(), [2, 2])
        self.assertEqual(streaks({("A", steps[1]["name"]): dt.datetime(2026, 5, 2, 20)}), [1, 1])
        train(4, "12")  # the second set was left out
        self.assertEqual(streaks(), [0, 0])

    def test_which_changes_start_a_new_step(self):
        self.store.add_changes("A", [("Row", "notes", "", "Slower"), ("Row", "rest", 60, 90)])
        self.assertEqual(self.store.last_steps(), {})
        self.store.add_changes("A", [("Row", "notes", "", "Slower")], "Coach")
        self.assertEqual(list(self.store.last_steps()), [("A", "Row")])

    def test_rename_plan(self):
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")]))
        self.store.add_changes("A", [("Push-Up", "target", "8", "10")])
        self.store.rename_plan("A", "B")
        self.assertEqual(self.store.last_workout()["plan"], "B")
        self.assertIn(("B", "Push-Up"), self.store.last_steps())


class KeyTest(unittest.TestCase):
    def test_spellings(self):
        for names in (("Pushup", "Push-Up", "push ups", "Push-Ups (feet up)", "PU"), ("Pull-Up", "Pullups"), ("Row DB", "Rows KH"), ("Romanian Deadlifts", "RDL"), ("Sumo DL", "Sumo Deadlift")):
            self.assertEqual(len({exercises.key_of(n) for n in names}), 1, names)
        self.assertNotEqual(exercises.key_of("Archer Push-Up"), exercises.key_of("Push-Up"))
