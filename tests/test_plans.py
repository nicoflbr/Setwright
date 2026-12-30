import tempfile
import unittest
from pathlib import Path

from setwright import plans, xlsx


def item(kind="exercise", **values):
    return dict({"type": kind, "row": None, "name": "", "target": "", "sets": 1, "weight": "", "rest": 0, "notes": "", "goal": "",
                 "rule": "", "per_side": False}, **values)


class DurationTest(unittest.TestCase):
    ITEM = {"type": "exercise", "name": "", "target": "", "sets": 1, "weight": "", "rest": 0, "notes": "", "goal": "", "rule": "", "per_side": False}

    def seconds(self, *items):
        return plans.training_view("A", [dict(self.ITEM, **i) for i in items])["seconds"]

    def test_planned_time_of_the_blocks(self):
        self.assertEqual(self.seconds({"type": "block", "name": "One", "target": "~14 Min"}, {"name": "Row", "target": "10"},
                                      {"type": "block", "name": "Two", "target": "10-12 min"}, {"name": "Curl", "target": "10"},
                                      {"type": "block", "name": "Empty", "target": "5 min"}), 25 * 60)

    def test_estimate_without_planned_time(self):
        self.assertEqual(self.seconds({"name": "Row", "target": "8 to 12", "sets": 3, "rest": 60}), 3 * 40 + 2 * 60 + 20)
        self.assertEqual(self.seconds({"name": "Plank", "target": "30 sec", "sets": 2, "rest": 30, "per_side": True}), 2 * 30 * 2 + 30 + 20)
        self.assertEqual(self.seconds({"name": "Push-Up", "target": "max"}, {"type": "rest", "name": "Rest", "rest": 90}), 60 + 20 + 90)


class TempoTest(unittest.TestCase):
    def test_same_as_set_1(self):
        steps = plans.training_view("A", [item(name="Push-Up (Set 1)", notes="3 sec down"), item(name="↳ Row (Set 1)"), item(name="Push-Up (Set 2)", notes="Same as set 1."),
                                          item(name="↳ Row (Set 2)", notes="Same as set 1."), item(name="Push-Up (Set 3)", notes="As fast as you like")])["steps"]
        self.assertEqual([s["tempo"] for s in steps], [[["down", 3], ["up", 1]], None, [["down", 3], ["up", 1]], None, None])


class PlansTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "Plans.xlsx"
        self.backups = Path(self.temp.name) / "Backups"
        plans.create_starter(self.path)

    def plan(self, name="Full Body A"):
        return next(p for p in plans.load(self.path) if p["name"] == name)

    def save(self, name, items, new_name=None):
        return plans.save(self.path, self.backups, name, new_name or name, items)

    def test_starter(self):
        found = plans.load(self.path)
        self.assertEqual([p["name"] for p in found], ["Full Body A", "Full Body B", "Skills"])
        squat = next(s for s in found[0]["steps"] if s["name"] == "Goblet Squat")
        self.assertEqual((squat["sets"], squat["weight"], squat["rest"], squat["unit"], squat["value"]), (3, "16", 120, "reps", 8))
        self.assertTrue(squat["main"])
        self.assertFalse(found[0]["steps"][0]["main"])

    def test_saving_without_changes_keeps_everything(self):
        before = plans.load(self.path)
        self.assertEqual(self.save("Full Body A", self.plan()["items"]), [])
        self.assertEqual(plans.load(self.path), before)
        self.assertEqual(len(list(self.backups.iterdir())), 1)

    def test_edit_insert_move_delete(self):
        items = self.plan()["items"]
        squat = next(i for i in items if i["name"] == "Goblet Squat")
        squat.update(weight="17.5", notes="Slow <and> \"deep\" & ü")
        items.remove(next(i for i in items if i["name"] == "Easy cardio"))
        items.insert(3, item(name="New one", target="5", sets=4, rule="Add reps", per_side=True))
        items.append(items.pop(items.index(squat)))
        changes = self.save("Full Body A", items)
        self.assertEqual({c[1] for c in changes}, {"weight", "notes"})
        after = self.plan()["items"]
        self.assertEqual([i["name"] for i in after], [i["name"] for i in items])
        self.assertEqual((after[-1]["weight"], after[-1]["notes"]), ("17.5", "Slow <and> \"deep\" & ü"))
        self.assertEqual((after[3]["sets"], after[3]["rule"], after[3]["per_side"]), (4, "Add reps", True))

    def test_new_rename_delete(self):
        self.save(None, [item("block", name="Main"), item(name="Dip", target="5", sets=3)], "Push & Pull")
        self.assertEqual([p["name"] for p in plans.load(self.path)], ["Full Body A", "Full Body B", "Skills", "Push & Pull"])
        self.assertEqual([s["name"] for s in self.plan("Push & Pull")["steps"]], ["Dip"])
        self.save("Push & Pull", self.plan("Push & Pull")["items"], "Push day")
        self.assertEqual(self.plan("Push day")["steps"][0]["sets"], 3)
        plans.delete(self.path, self.backups, "Full Body B")
        self.assertEqual([p["name"] for p in plans.load(self.path)], ["Full Body A", "Skills", "Push day"])

    def test_bad_names(self):
        for name in ("", "a/b", "_x", "x" * 32, "skills"):
            with self.assertRaises(plans.PlanError, msg=name):
                self.save(None, [], name)

    def test_last_plan_stays(self):
        plans.delete(self.path, self.backups, "Skills")
        plans.delete(self.path, self.backups, "Full Body B")
        with self.assertRaises(plans.PlanError):
            plans.delete(self.path, self.backups, "Full Body A")

    def test_conflict(self):
        seen = plans.version(self.path)
        self.save("Skills", self.plan("Skills")["items"][1:])
        with self.assertRaises(plans.PlanConflict):
            plans.save(self.path, self.backups, "Skills", "Skills", [], seen)

    def test_open_in_excel(self):
        items = self.plan("Skills")["items"]
        items[0]["name"] = "Changed"
        before = self.path.read_bytes()
        import ctypes
        kernel = ctypes.windll.kernel32
        kernel.CreateFileW.restype = ctypes.c_void_p
        handle = kernel.CreateFileW(str(self.path), 0x80000000, 1, None, 3, 0, None)  # like Excel: others may only read
        try:
            with self.assertRaisesRegex(plans.PlanError, "open in Excel"):
                self.save("Skills", items)
        finally:
            kernel.CloseHandle(ctypes.c_void_p(handle))
        self.assertEqual(self.path.read_bytes(), before)

    def test_german_file_keeps_its_language(self):
        rows = [(1, ["Typ", "Name", "Soll", "Sätze", "Gewicht", "Pause (Sek.)", "Hinweis"]),
                (2, ["Block", "Halten"]), (3, ["Übung", "Planche", "8 Sek.", 3, 7.5, "2 min", "Je Seite"]), (3, ["Pause", "Pause", None, None, None, 90])]
        self.path.write_bytes(xlsx.new_workbook([("Mo Planche", [10] * 7, rows, ["Block", "Übung"]), ("_Info", [10], [(0, ["x"])], None)]))
        plan = self.plan("Mo Planche")
        step = plan["steps"][0]
        self.assertEqual((step["rest"], step["weight"], step["per_side"], step["unit"]), (120, "7.5", True, "sec"))
        self.save("Mo Planche", plan["items"] + [item(name="Dip", target="5", goal="3x8")])
        sheet = dict(xlsx.Workbook(self.path.read_bytes()).rows("Mo Planche"))
        self.assertEqual(sheet[1]["H"], "Ziel")
        self.assertEqual(sheet[5], {"A": "Übung", "B": "Dip", "C": "5", "D": 1.0, "H": "3x8"})
        self.assertEqual(sheet[3]["F"], "2 min")

    def test_delete_and_bring_back(self):
        before = self.path.read_bytes()
        backup = plans.delete(self.path, self.backups, "Skills")
        self.assertEqual(len(plans.load(self.path)), 2)
        plans.restore(self.path, backup, plans.version(self.path))
        self.assertEqual(self.path.read_bytes(), before)

    def test_bring_back_never_overwrites_a_change(self):
        backup = plans.delete(self.path, self.backups, "Skills")
        seen = plans.version(self.path)
        self.save("Full Body A", self.plan()["items"] + [item(name="Curl", target="10")])
        with self.assertRaises(plans.PlanConflict):
            plans.restore(self.path, backup, seen)
        self.assertEqual(self.plan()["items"][-1]["name"], "Curl")

    def test_apply_changes(self):
        changes = plans.apply_changes(self.path, self.backups, "Skills", [{"exercise": "Tuck Planche Hold", "field": "sets", "new": "4"}])
        self.assertEqual(changes, [("Tuck Planche Hold", "sets", 5, 4)])
        with self.assertRaises(plans.PlanError):
            plans.apply_changes(self.path, self.backups, "Skills", [{"exercise": "Nope", "field": "sets", "new": "4"}])


class XlsxTest(unittest.TestCase):
    def test_moved_rows(self):
        book = xlsx.Workbook(xlsx.new_workbook([("A", [10, 10], [(1, ["x", 1]), (3, ["y", 2]), (3, ["z", 3])], None)]))
        part = "xl/worksheets/sheet1.xml"
        xml = book.parts[part].decode()
        xml = xml.replace("</sheetData>", '</sheetData><mergeCells count="2"><mergeCell ref="A2:B2"/><mergeCell ref="A3:B3"/></mergeCells>')
        xml = xml.replace('<c r="B3" s="3"><v>3</v></c>', '<c r="B3" s="3"><f>B2+1</f><v>3</v></c>')
        book.parts[part] = xml.encode()
        book.write_rows("A", [xlsx.Row(1), xlsx.Row(3)])
        self.assertEqual(book.rows("A"), [(1, {"A": "x", "B": 1.0}), (2, {"A": "z", "B": 3.0})])
        after = book.parts[part].decode()
        self.assertIn('<mergeCells count="1"><mergeCell ref="A2:B2"/></mergeCells>', after)
        self.assertNotIn("<f>", after)

    def test_not_an_xlsx(self):
        with self.assertRaises(xlsx.XlsxError):
            xlsx.Workbook(b"hello")
