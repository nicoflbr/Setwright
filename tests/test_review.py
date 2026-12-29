"""Cases where a workout, the log or a plan could get lost or wrong without anyone noticing."""
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from setwright import exercises, phone, plans, server, text, xlsx
from setwright.store import SETS, Store, StoreError
from tests.test_log import done, workout


class LogSafetyTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.store = Store(self.folder)

    def test_separators_between_sets(self):
        for typed, stored in {"12 10 8": "12/10/8", "12, 10, 8": "12/10/8", "12,10,8": "12/10/8", "12;10": "12/10", "8,5/8": "8.5/8",
                              " 14 / 12 ": "14/12", "10/-/8": "10/-/8", "7,5": "7.5", "": "", "10/": "10"}.items():
            self.assertEqual(text.clean_sets(typed), stored, typed)
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12 10 8")]))
        self.assertEqual(self.store.last_workout()["sets"][0]["sets"], "12/10/8")
        self.store.update_workout("2026-05-04", "18:30", "A", ["9 8"], None)
        self.assertEqual(self.store.last_workout()["sets"][0]["sets"], "9/8")

    def test_retry_after_a_failure_does_not_double_the_sets(self):
        data = workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")])
        with mock.patch.object(self.store.workouts, "add", side_effect=OSError("disk full")), self.assertRaises(OSError):
            self.store.add_workout(data)
        self.store.add_workout(data)
        self.assertEqual((len(self.store.sets.read()), len(self.store.journal.read()), len(self.store.list_workouts())), (1, 1, 1))

    def test_two_workouts_started_in_the_same_minute(self):
        first, second = workout((2026, 5, 4, 18, 30, 5), [], total=10), workout((2026, 5, 4, 18, 30, 40), [done("Push-Up", "12")])
        self.store.add_workout(first)
        self.assertFalse(self.store.add_workout(second)["repeated"])
        self.assertTrue(self.store.add_workout(first)["repeated"])
        self.assertTrue(self.store.add_workout(second)["repeated"])
        self.assertEqual([(w["start"], w["seconds"]) for w in self.store.list_workouts()], [("18:31", 1800), ("18:30", 10)])

    def test_damaged_file_is_not_overwritten(self):
        for damaged in (b"\0" * 300, b"Something,Else\r\n1,2\r\n"):
            self.store.sets.path.write_bytes(damaged)
            self.store.sets.waiting.unlink(missing_ok=True)
            self.store.sets.add([dict.fromkeys(SETS, "1")])
            self.assertEqual(self.store.sets.path.read_bytes(), damaged)
            self.assertTrue(self.store.sets.waiting.exists())

    def test_waiting_file_in_use_is_not_merged_twice(self):
        row = dict.fromkeys(SETS, "1")
        self.store.sets._save(self.store.sets.waiting, [row])
        with mock.patch("setwright.store.is_locked", return_value=True):
            self.store.sets.add([row])
            self.assertRaises(StoreError, self.store.sets.write, [])
        self.assertEqual(len(self.store.sets.read()), 2)
        self.store.sets.add([row])
        self.assertEqual((len(self.store.sets.read()), self.store.sets.waiting.exists()), (3, False))

    def test_delete_can_be_repeated_and_saves_waiting_rows(self):
        self.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")]))
        self.store.sets._save(self.store.sets.waiting, self.store.sets.read())
        with mock.patch.object(self.store.sets, "write", side_effect=StoreError("open")), self.assertRaises(StoreError):
            self.store.delete_workout("2026-05-04", "18:30", "A")
        self.assertEqual(len(self.store.list_workouts()), 1)
        self.assertTrue(list(self.store.backups.glob("log */sets.waiting.csv")))
        self.store.delete_workout("2026-05-04", "18:30", "A")
        self.assertEqual((self.store.list_workouts(), self.store.sets.read()), ([], []))


class StreakTest(unittest.TestCase):
    def step(self, name, target, sets, block="Main"):
        return {"type": "exercise", "name": name, "target": target, "sets": sets, "weight": "", "unit": "reps", "block": block,
                "goal": text.goal_of({"target": target, "sets": sets}), "main": not text.is_side_block(block)}

    def row(self, day, name, target, sets, block="Main"):
        return {"Date": day, "Start": "18:00", "Plan": "A", "Block": block, "Exercise": name, "Weight": "", "Target": target, "Sets": sets}

    def test_same_exercise_in_the_warm_up(self):
        main, warm = self.step("Push-Up", "8 to 12", 3), self.step("Push-Up", "10", 1, "Warm-up")
        rows = [r for day in ("2026-05-04", "2026-05-06") for r in
                (self.row(day, "Push-Up", "10", "10", "Warm-up"), self.row(day, "Push-Up", "3 × 8 to 12", "12/12/12"))]
        self.assertEqual(exercises.goal_streak(main, "A", rows, {}, [warm, main]), 2)

    def test_same_exercise_twice_with_different_targets(self):
        first, second = self.step("Push-Up", "8 to 12", 3), self.step("Push-Up", "20", 1)
        good = [self.row("2026-05-04", "Push-Up", "3 × 8 to 12", "12/12/12"), self.row("2026-05-04", "Push-Up", "20", "20")]
        weak = [self.row("2026-05-06", "Push-Up", "3 × 8 to 12", "12/12/12"), self.row("2026-05-06", "Push-Up", "20", "15")]
        self.assertEqual(exercises.goal_streak(first, "A", good, {}, [first, second]), 1)
        self.assertEqual(exercises.goal_streak(first, "A", good + weak, {}, [first, second]), 0)


class PlanSafetyTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def test_types_in_a_sheet_without_a_type_column(self):
        path = self.folder / "p.xlsx"
        path.write_bytes(xlsx.new_workbook([("A", (20, 20), [(1, ["Name", "Target"]), (3, ["Row", "8"])], None)]))
        items = plans.load(path)[0]["items"]
        rest = {"type": "rest", "name": "Rest", "rest": 90}
        plans.save(path, self.folder / "b", "A", "A", [{"type": "block", "name": "Main"}] + items + [rest])
        self.assertEqual([i["type"] for i in plans.load(path)[0]["items"]], ["block", "exercise", "rest"])

    def test_backups_of_the_same_second_and_of_old_files(self):
        path = self.folder / "p.xlsx"
        path.write_bytes(b"one")
        import os
        os.utime(path, (1, 1))
        first = plans._backup(path, self.folder / "b")
        path.write_bytes(b"two")
        second = plans._backup(path, self.folder / "b")
        self.assertEqual((first.read_bytes(), second.read_bytes()), (b"one", b"two"))
        self.assertLess(time.time() - first.stat().st_mtime, 60)

    def test_rename_needs_the_log(self):
        api = server.Api(self.folder / "data")
        plan = plans.load(api.settings.plan_file)[0]
        api.store.add_workout(workout((2026, 5, 4, 18, 30), [], plan=plan["name"]))
        with mock.patch("setwright.store.is_locked", return_value=True), self.assertRaises(StoreError):
            api.save_plan({"name": plan["name"], "new_name": "Other", "items": plan["items"]})
        self.assertEqual(plans.load(api.settings.plan_file)[0]["name"], plan["name"])

    def test_odd_progressions_do_not_stop_the_app(self):
        api = server.Api(self.folder / "data")
        api.store.add_workout(workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")]))
        for odd in ([], {"progressions": []}, {"progressions": {"Push": "Push-Up"}, "totals": {"Push": 3}}, {"totals": {"Push": [1, None]}}):
            (self.folder / "data" / "progressions.json").write_text(json.dumps(odd))
            api._cache = {}
            self.assertIsNone(api.state()["plan_error"], odd)


class DamagedLogTest(unittest.TestCase):
    def test_training_works_without_the_log(self):
        with tempfile.TemporaryDirectory() as folder:
            api = server.Api(folder)
            api.store.sets.path.write_bytes(b"\0" * 100)
            state = api.state()
            self.assertEqual(len(state["plans"]), 3)
            self.assertIn("sets.csv", state["plan_error"])
            data = workout((2026, 5, 4, 18, 30), [done("Push-Up", "12")])
            self.assertFalse(api.store.add_workout(data)["repeated"])
            self.assertTrue(api.store.add_workout(data)["repeated"])
            self.assertEqual(api.store.sets.waiting.read_text("utf-8-sig").count("Push-Up"), 1)


class PhoneSafetyTest(unittest.TestCase):
    def test_numbers_have_to_be_finite(self):
        for bad in ("NaN", "Infinity"):
            self.assertRaises(ValueError, phone.clean_command, json.loads('{"do": "entry", "value": %s}' % bad))

    def test_versions_differ_after_a_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            first = phone.PhoneLink(folder, lambda: 1)
            for _ in range(3):
                first.show("a", {})
            with mock.patch("time.time", return_value=time.time() + 60):
                self.assertGreater(phone.PhoneLink(folder, lambda: 1).version, first.version)


if __name__ == "__main__":
    unittest.main()
