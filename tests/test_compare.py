import datetime as dt
import unittest

from setwright.compare import compare, parse_day


def entry(day, name, sets, weight=None, unit="reps", sides=1):
    return {"date": dt.date.fromisoformat(day), "start": "", "name": name, "weight": weight, "sets": sets, "unit": unit, "sides": sides}


def done(day, plan="A", seconds=1800):
    return {"date": dt.date.fromisoformat(day), "plan": plan, "seconds": seconds}


ENTRIES = [entry("2026-01-01", "Push-Up", [10, 8]), entry("2026-01-01", "Curl", [12], 10), entry("2026-02-01", "Pushups", [14]),
           entry("2026-02-01", "Tuck Planche", [5], unit="sec"), entry("2026-03-01", "Push-Up", [20, 9]), entry("2026-03-01", "Curl", [12], 14),
           entry("2026-03-01", "Curl", [20], 6), entry("2026-03-01", "Straddle Planche", [3], unit="sec"), entry("2026-03-01", "Tuck Planche", [15], unit="sec")]
WORKOUTS = [done("2026-01-01"), done("2026-02-01", "B"), done("2026-03-01")]
LADDER = {"Planche": ["Tuck Planche", "Straddle Planche"]}


def day(text):
    return dt.date.fromisoformat(text)


class CompareTest(unittest.TestCase):
    def rows(self, start, end, entries=ENTRIES):
        result = compare(entries, WORKOUTS, LADDER, start and day(start), day(end))
        return result, {r["name"]: r for r in result["exercises"]}

    def test_first_workout_with_today(self):
        result, rows = self.rows(None, "2026-03-05")
        self.assertEqual((result["then"]["date"], result["now"]["date"], result["days"]), ("2026-01-01", "2026-03-01", 59))
        self.assertEqual((rows["Push-Up"]["then"]["sets"], rows["Push-Up"]["now"]["sets"], rows["Push-Up"]["change"]["percent"]), ([10, 8], [20, 9], 61))
        # The heaviest weight counts, not the light sets after it
        self.assertEqual((rows["Curl"]["now"]["weight"], rows["Curl"]["change"]["weight"], rows["Curl"]["change"]["trend"]), (14, 4, "up"))
        self.assertIsNone(rows["Curl"]["change"]["percent"])
        self.assertEqual((result["between"]["workouts"], result["between"]["reps"]), (3, 10 + 8 + 12 + 14 + 29 + 12 + 20))

    def test_exercises_started_later(self):
        result, rows = self.rows(None, "2026-03-01")
        self.assertTrue(rows["Tuck Planche"]["later"])
        self.assertEqual(rows["Tuck Planche"]["then"]["date"], "2026-02-01")
        self.assertIsNone(rows["Straddle Planche"]["then"])  # done only once, nothing to compare
        self.assertEqual(result["ladders"], [{"name": "Planche", "then": None, "now": "Straddle Planche", "up": True, "in_workout": True}])

    def test_any_day_means_the_last_training_up_to_it(self):
        result, rows = self.rows("2026-02-20", "2026-03-01")
        self.assertEqual((result["then"]["date"], result["then"]["plans"]), ("2026-02-01", ["B"]))
        self.assertEqual((rows["Push-Up"]["then"]["sets"], rows["Curl"]["then"]["date"]), ([14], "2026-01-01"))
        self.assertEqual(self.rows("2026-03-01", "2026-02-20")[0]["then"], result["then"])  # the order does not matter
        self.assertEqual(self.rows("2019-01-01", "2026-03-01")[0]["then"]["date"], "2026-01-01")
        self.assertNotIn("Straddle Planche", self.rows("2026-01-01", "2026-02-10")[1])  # nothing from after the second day

    def test_all_sets_count(self):
        for then, now, trend, percent in (([9, 7, 7], [8, 8, 8], "up", 4), ([8, 8, 8], [9, 7, 7], "down", -4), ([10, 8, 6], [10, 8], "same", 0),
                                          ([12], [13, 13], "up", 8), ([12, 10], [11], "down", -8), ([9, 8], [8, 9], "same", 0)):
            found = [entry("2026-01-01", "Squat", then, 15), entry("2026-03-01", "Squat", now, 15)]
            change = self.rows(None, "2026-03-01", found)[1]["Squat"]["change"]
            self.assertEqual((change["trend"], change["percent"]), (trend, percent), (then, now))

    def test_more_weight_for_fewer_reps_is_neither_better_nor_worse(self):
        found = [entry("2026-01-01", "Row", [12], 10), entry("2026-03-01", "Row", [6], 20)]
        self.assertEqual(self.rows(None, "2026-03-01", found)[1]["Row"]["change"]["trend"], "mixed")

    def test_exercises_of_the_second_workout(self):
        result, rows = self.rows(None, "2026-02-10", ENTRIES + [entry("2026-01-15", "Curl", [9], 10)])
        self.assertEqual({n: r["in_workout"] for n, r in rows.items()}, {"Pushups": True, "Curl": False, "Tuck Planche": True})
        self.assertFalse(self.rows(None, "2026-03-05", [e for e in ENTRIES if "Planche" not in e["name"] or e["date"].month == 2])[0]["ladders"][0]["in_workout"])

    def test_no_longer_trained(self):
        self.assertTrue(self.rows(None, "2026-03-31")[1]["Curl"]["current"])
        self.assertFalse(self.rows(None, "2026-04-01")[1]["Curl"]["current"])

    def test_days_and_an_empty_log(self):
        self.assertIsNone(parse_day("first"))
        self.assertEqual(parse_day("today", day("2026-01-02")), day("2026-01-02"))
        for bad in ("", "yesterday", "2026-02-30"):
            with self.assertRaises(ValueError):
                parse_day(bad)
        with self.assertRaises(ValueError):
            compare([], [], {}, None, day("2026-01-01"))


if __name__ == "__main__":
    unittest.main()
