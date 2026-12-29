import tempfile
import unittest
from pathlib import Path
from unittest import mock

from setwright import app, location, server

WORKOUT = {"plan": "A", "start_ms": 1.7e12, "total": 900, "blocks": [], "notes": "ü", "sets": [{"block": "Main", "name": "Dip", "sets": "8/8", "unit": "reps"}]}


class LocationTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.old, self.new = self.root / "Documents" / "Setwright", self.root / "Cloud ü" / "Training"
        self.chosen = None
        for name, fake in (("stored", lambda: self.chosen), ("remember", self.remember), ("default_folder", lambda: self.old)):
            patch = mock.patch.object(location, name, fake)
            patch.start()
            self.addCleanup(patch.stop)

    def remember(self, folder):
        self.chosen = folder

    def content(self, folder):
        return {str(p.relative_to(folder)): p.read_bytes() for p in folder.rglob("*") if p.is_file() and p.name != location.NOTE}

    def test_move_and_go_on(self):
        api = server.Api(self.old)
        api.store.add_workout(WORKOUT)
        api.store._backup()
        api.settings.update({"weight_unit": "lb"})
        api.phone.key = "k" * 24
        api.phone._store()
        (self.old / "mine.txt").write_text("not from Setwright")
        answer = api.move_data(str(self.new))
        before = self.content(self.old)
        self.assertEqual((self.chosen, api.folder, answer["folder"]), (self.new, self.new, str(self.new)))
        self.assertTrue((self.old / location.NOTE).exists())
        before.pop("mine.txt")
        self.assertEqual(self.content(self.new), before)
        self.assertEqual((api.settings["weight_unit"], api.settings.plan_file, len(api.state()["plans"])), ("lb", self.new / "Plans.xlsx", 3))
        api.store.add_workout(dict(WORKOUT, start_ms=1.71e12))
        self.assertTrue(api.store.add_workout(WORKOUT)["repeated"])  # still knows what was saved before the move
        self.assertEqual((len(api.store.list_workouts()), len(server.Api(self.old).store.list_workouts())), (2, 1))
        self.assertEqual(app.data_folder(), self.new)

    def test_existing_data_is_never_overwritten(self):
        other = server.Api(self.new)
        other.store.add_workout(WORKOUT)
        api = server.Api(self.old)
        before = self.content(self.new)
        self.assertTrue(api.move_data(str(self.new))["exists"])
        self.assertEqual((api.folder, self.chosen), (self.old, None))
        api.move_data(str(self.new), use_existing=True)
        self.assertEqual((len(api.store.list_workouts()), self.content(self.new)), (1, before))

    def test_folder_with_other_files_gets_its_own_folder(self):
        cloud = self.root / "Cloud"
        cloud.mkdir()
        (cloud / "letter.txt").write_text("x")
        api = server.Api(self.old)
        self.assertEqual(api.move_data(str(cloud))["folder"], str(cloud / "Setwright"))
        self.assertEqual(sorted(p.name for p in cloud.iterdir()), ["Setwright", "letter.txt"])

    def test_plan_file_with_another_name_moves_along(self):
        api = server.Api(self.old)
        (self.old / "Plans.xlsx").rename(self.old / "My plan.xlsx")
        api.settings.update({"plan_file": str(self.old / "My plan.xlsx")})
        api.move_data(str(self.new))
        self.assertEqual((api.settings.plan_file, len(api.state()["plans"])), (self.new / "My plan.xlsx", 3))

    def test_a_failed_copy_changes_nothing(self):
        api = server.Api(self.old)
        api.store.add_workout(WORKOUT)
        real = location.write_atomic

        def full(path, data):
            if path.name == "workouts.csv":
                raise OSError("disk full")
            real(path, data)
        with mock.patch.object(location, "write_atomic", full), self.assertRaises(location.LocationError):
            api.move_data(str(self.new))
        self.assertEqual((api.folder, self.chosen, self.content(self.new)), (self.old, None, {}))
        self.assertEqual(len(api.store.list_workouts()), 1)

    def test_impossible_folders(self):
        api = server.Api(self.old)
        for bad in ("Training", str(self.old / "inside"), str(self.old / "Plans.xlsx")):
            with self.assertRaises(location.LocationError):
                api.move_data(bad)
        missing = next(d for d in "QWVUBA" if not Path(d + ":\\").exists())
        with self.assertRaises(location.LocationError) as caught:
            api.move_data(missing + ":\\Training")
        self.assertIn("The drive %s:\\ was not found" % missing, str(caught.exception))
        self.assertEqual(api.move_data(str(self.old))["copied"], 0)
        with self.assertRaises(location.LocationError):
            server.Api(self.old, fixed=True).move_data(str(self.new))

    def test_a_missing_folder_is_not_an_empty_log(self):
        self.chosen = self.new
        for answer in (None, lambda text: False):
            with self.assertRaises(SystemExit):
                app.data_folder(answer)
        self.assertFalse(self.new.exists())
        self.assertEqual((app.data_folder(lambda text: True), self.chosen), (self.old, None))


if __name__ == "__main__":
    unittest.main()
