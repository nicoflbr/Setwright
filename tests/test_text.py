import unittest

from setwright import text


class TextTest(unittest.TestCase):
    def test_numbers_and_sets(self):
        self.assertEqual(text.parse_sets("10/-/8,5/0"), [10, 8.5])
        self.assertEqual(text.parse_weight("7,5 kg"), 7.5)
        self.assertEqual(text.parse_weight("10 + 5"), 15)
        self.assertIsNone(text.parse_weight("Band"))
        self.assertEqual(text.format_number(12.0), "12")
        self.assertEqual(text.format_number(10), "10")
        self.assertEqual(text.format_number(7.25), "7.25")

    def test_rest(self):
        cases = {"90": 90, "2 min": 120, "1:30": 90, 0.0625: 90, 120.0: 120, "": 0, None: 0, "90 sec": 90}
        for value, seconds in cases.items():
            self.assertEqual(text.parse_rest(value), seconds, value)

    def test_unit(self):
        self.assertEqual(text.unit_of("Tuck Planche Hold", "8"), "sec")
        self.assertEqual(text.unit_of("Push-Up", "8 to 12"), "reps")
        self.assertEqual(text.unit_of("Push-Up", "40 sec"), "sec")
        self.assertEqual(text.unit_of("Rudern", "20 Sek."), "sec")
        self.assertEqual(text.unit_of("Run", "2 min"), "sec")
        self.assertEqual(text.target_value("2 min"), 120)

    def test_goal(self):
        def goal(**step):
            return text.goal_of(step)
        self.assertEqual(goal(sets=3, target="8 to 12"), {"sets": 3, "value": 12, "source": "target"})
        self.assertEqual(goal(sets=3, target="8 bis 12"), {"sets": 3, "value": 12, "source": "target"})
        self.assertEqual(goal(sets=5, target="6-8", goal="3×12"), {"sets": 3, "value": 12, "source": "plan"})
        self.assertEqual(goal(sets=2, target="8", goal="10")["value"], 10)
        self.assertEqual(goal(sets=1, target="2 min")["value"], 120)
        self.assertIsNone(goal(sets=3, target="8", goal="-"))
        self.assertIsNone(goal(sets=3, target="easy"))
        self.assertTrue(text.goal_reached({"sets": 2, "value": 10}, [10, 7, 11]))
        self.assertFalse(text.goal_reached({"sets": 3, "value": 10}, [10, 10]))

    def test_names(self):
        self.assertEqual(text.exercise_name("↳ Bent-Over Row (KH, Satz 2)"), "Bent-Over Row (KH)")
        self.assertEqual(text.exercise_name("Push-Up (Set 3)"), "Push-Up")
        self.assertTrue(text.says_per_side("Je Seite, langsam"))
        self.assertTrue(text.says_per_side("each leg"))
        self.assertFalse(text.says_per_side("side plank"))
