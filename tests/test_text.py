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

    def test_sets_as_people_type_them(self):
        for typed, stored in {"12 reps": "12", "12 reps / 10 reps": "12/10", "12 Wdh.": "12", "40 sec/35s": "40/35", "40 Sek.": "40", "3x12": "12/12/12",
                              "3 × 8,5": "8.5/8.5/8.5", "3 x 12 reps": "12/12/12", "12x": "12", "1:30": "90", "1:30/45": "90/45", "2 min": "120", "1,5 min": "90",
                              "10/–/8": "10/-/8", "12, 10, 8 reps": "12/10/8"}.items():
            self.assertEqual(text.clean_sets(typed), stored, typed)
            self.assertTrue(text.readable_sets(typed), typed)
        for good in ("", "  ", "-", "10/-/8"):
            self.assertTrue(text.readable_sets(good), good)
        for bad in ("zwölf", "9/viele", "-5", "12kg", "12-10-8", "99x5", "1.2.3"):
            self.assertFalse(text.readable_sets(bad), bad)

    def test_rest(self):
        cases = {"90": 90, "2 min": 120, "1:30": 90, 0.0625: 90, 120.0: 120, "": 0, None: 0, "90 sec": 90}
        for value, seconds in cases.items():
            self.assertEqual(text.parse_rest(value), seconds, value)

    def test_tempo(self):
        cases = {"Rücken gerade. 3 Sek. runter, 1 Sek. halten.": [["down", 3], ["hold", 1], ["up", 1]],
                 "2 Sekunden runter, 1 Sek. Pause unten.": [["down", 2], ["hold", 1], ["up", 1]],
                 "5 Sek. runter, schnell hoch.": [["down", 5], ["up", 1]],
                 "Lower for 4 seconds, hold 2 seconds and 2 sec up": [["down", 4], ["hold", 2], ["up", 2]],
                 "3s down, 1 sec hold at the top": [["down", 3], ["up", 1], ["top", 1]],
                 "Tempo 3-1-1": [["down", 3], ["hold", 1], ["up", 1]], "Tempo 4-0-2-1": [["down", 4], ["up", 2], ["top", 1]]}
        for notes, phases in cases.items():
            self.assertEqual(text.tempo(notes), phases, notes)
        for notes in ("", None, "Langsam runter.", "Oben 2 Sek. halten.", "Unten 3 Sek. halten.", "Runter und hoch.", "Tempo 0-0-0"):
            self.assertIsNone(text.tempo(notes), notes)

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
