import base64
import datetime as dt
import http.client
import json
import tempfile
import unittest
import urllib.request
from unittest import mock

from setwright import coach, server, share

PNG = base64.b64encode(share.PNG + b"data").decode()


class ServerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = temp.name
        self.api = server.Api(temp.name + "/data")
        self.api.settings.values["image_folder"] = temp.name + "/images"
        self.server = server.start(self.api, 0)
        self.port = self.server.server_address[1]
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def request(self, method, path, body=None, **headers):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            send = {"X-Setwright": "1"} if method == "POST" else {}
            send.update({k.replace("_", "-"): v for k, v in headers.items() if v})
            for key in [k for k, v in headers.items() if v is None]:
                send.pop(key.replace("_", "-"), None)
            connection.request(method, path, None if body is None else json.dumps(body), send)
            answer = connection.getresponse()
            data = answer.read()
            return answer.status, json.loads(data) if "json" in answer.getheader("Content-Type") else data
        finally:
            connection.close()

    def test_first_start(self):
        status, state = self.request("GET", "/api/state")
        self.assertEqual((status, len(state["plans"]), state["plan_error"]), (200, 3, None))
        self.assertIn(b"<title>Setwright", self.request("GET", "/")[1])

    def test_strangers_stay_out(self):
        self.assertEqual(self.request("GET", "/api/state", Host="evil.example")[0], 403)
        self.assertEqual(self.request("GET", "/api/state", Origin="http://evil.example")[0], 403)
        self.assertEqual(self.request("POST", "/api/quit", {}, X_Setwright=None)[0], 403)
        self.assertFalse(self.api.quit.is_set())
        for path in ("/../server.py", "/..%2fserver.py", "/../../setwright/server.py", "/nope.js"):
            self.assertEqual(self.request("GET", path)[0], 404, path)

    def test_workout_and_plan(self):
        plan = self.request("GET", "/api/state")[1]
        workout = {"plan": "Skills", "start_ms": 1.7e12, "total": 900, "blocks": [], "sets": [
            {"block": "Holds", "name": "L-Sit Hold", "weight": "", "target": "3 × 15 sec", "sets": "20/20/20", "unit": "sec"}]}
        self.assertEqual(self.request("POST", "/api/workout", workout)[0], 200)
        state = self.request("GET", "/api/state")[1]
        skills = next(p for p in state["plans"] if p["name"] == "Skills")
        sit = next(s for s in skills["steps"] if s["name"] == "L-Sit Hold")
        self.assertEqual((sit["history"]["best"], sit["streak"]), (20, 1))
        next(i for i in skills["items"] if i["name"] == "L-Sit Hold")["target"] = "20 sec"
        status, answer = self.request("POST", "/api/plan/save", {"name": "Skills", "new_name": "Skill day", "items": skills["items"], "seen": plan["plan_version"]})
        self.assertEqual((status, answer), (200, {"name": "Skill day"}))
        skills = next(p for p in self.request("GET", "/api/state")[1]["plans"] if p["name"] == "Skill day")
        self.assertEqual(next(s for s in skills["steps"] if s["name"] == "L-Sit Hold")["streak"], 0)
        status, answer = self.request("POST", "/api/plan/save", {"name": "Skill day", "new_name": "x", "items": [], "seen": plan["plan_version"]})
        self.assertEqual(status, 400)
        self.assertIn("changed in the meantime", answer["error"])

    def test_compare(self):
        self.assertEqual(self.request("GET", "/api/compare")[0], 400)  # nothing logged yet
        for start, sets in ((1.70e12, "8"), (1.71e12, "12")):
            self.request("POST", "/api/workout", {"plan": "A", "start_ms": start, "total": 900, "blocks": [], "sets": [
                {"block": "Main", "name": "Dip", "weight": "", "target": "8", "sets": sets, "unit": "reps"}]})
        status, answer = self.request("GET", "/api/compare?from=first&to=today")
        self.assertEqual((status, answer["exercises"][0]["change"]["percent"], answer["then"]["seconds"]), (200, 50, 900))
        self.assertEqual(self.request("GET", "/api/compare?from=x&to=today")[0], 400)

    def test_settings(self):
        self.assertEqual(self.request("POST", "/api/settings", {"weight_unit": "lb"})[0], 200)
        self.assertEqual(self.request("GET", "/api/state")[1]["settings"]["weight_unit"], "lb")
        for bad in ({"weight_unit": "stone"}, {"nope": 1}, {"plan_file": "C:/no/such.xlsx"}, {"share_port": 80}, {"journal": 1}):
            self.assertEqual(self.request("POST", "/api/settings", bad)[0], 400, bad)

    def test_settings_messages(self):
        def message(**change):
            status, answer = self.request("POST", "/api/settings", change)
            self.assertEqual(status, 400, change)
            return answer["error"]
        self.assertEqual(message(hold_countdown=500), "Hold timer countdown: please enter a whole number from 0 to 60.")
        self.assertIn("from 1 to 10", message(pain_limit=None))
        self.assertIn(".xlsx", message(plan_file="Plans"))
        self.assertIn("no such file", message(plan_file="C:/no/such.xlsx"))
        self.assertIn("Browse", message(image_folder="Pictures"))
        for port in (self.port, self.api.settings["share_port"]):
            self.assertIn("already used", message(phone_port=port))
        self.assertEqual(self.request("POST", "/api/settings", {"phone_port": 50123})[0], 200)

    def test_first_start_is_over_after_a_setting(self):
        self.assertTrue(self.request("GET", "/api/state")[1]["first_start"])
        self.request("POST", "/api/settings", {})
        self.assertFalse(self.request("GET", "/api/state")[1]["first_start"])

    def test_pick(self):
        with mock.patch.object(server.pickers, "choose", return_value="D:\\Training") as choose:
            self.assertEqual(self.request("POST", "/api/pick", {"what": "folder"}), (200, {"path": "D:\\Training"}))
            self.assertEqual(choose.call_args.args[1:], (True, self.api.folder))
            self.request("POST", "/api/pick", {"what": "plan_file"})
            self.assertFalse(choose.call_args.args[1])
            choose.return_value = None
            self.assertEqual(self.request("POST", "/api/pick", {"what": "image_folder"}), (200, {"path": None}))
            self.assertEqual(self.request("POST", "/api/pick", {"what": "nope"})[0], 400)

    def test_undo_a_deletion(self):
        self.request("POST", "/api/workout", {"plan": "Skills", "start_ms": 1.7e12, "total": 900, "blocks": [], "sets": []})
        workout = self.request("GET", "/api/workouts")[1][0]
        key = {k: workout[k] for k in ("date", "start", "plan")}
        self.assertEqual(self.request("POST", "/api/workout/delete", key)[0], 200)
        self.assertEqual(self.request("POST", "/api/workout/restore", key)[0], 200)
        self.assertEqual(self.request("GET", "/api/workouts")[1], [workout])
        self.assertEqual(self.request("POST", "/api/plan/restore", {})[0], 400)
        self.request("POST", "/api/plan/delete", {"name": "Skills"})
        self.assertEqual(self.request("POST", "/api/plan/restore", {})[0], 200)
        self.assertEqual(len(self.request("GET", "/api/state")[1]["plans"]), 3)

    def test_updates(self):
        with mock.patch.object(self.api.updater, "load", return_value=b'{"tag_name": "v0.1.0"}'):
            self.assertIsNone(self.request("POST", "/api/update/check", {})[1]["version"])
        self.assertEqual(self.request("POST", "/api/update/install", {})[0], 400)  # not installed with the setup
        self.assertFalse(self.api.quit.is_set() or self.api.restart)
        self.assertFalse(self.request("GET", "/api/ping")[1]["update"]["installed"])
        self.api.updater.installed = True
        with mock.patch.object(self.api.updater, "prepare", return_value={"ready": True}):
            self.assertEqual(self.request("POST", "/api/update/install", {}), (200, {"ready": True}))
        self.assertTrue(self.api.quit.is_set() and self.api.restart)

    def test_bad_requests(self):
        self.assertEqual(self.request("POST", "/api/workout", {"plan": "x"})[0], 400)
        self.assertEqual(self.request("POST", "/api/workout", [])[0], 400)
        self.assertEqual(self.request("GET", "/api/nope")[0], 404)
        self.assertEqual(self.request("POST", "/api/image/save", {"png": "bm8="})[0], 400)

    def test_images(self):
        first = self.request("POST", "/api/image/save", {"name": "../a: b", "png": PNG})[1]["file"]
        second = self.request("POST", "/api/image/save", {"name": "../a: b", "png": PNG})[1]["file"]
        self.assertTrue(first.endswith("a b.png") and second.endswith("a b (2).png"), (first, second))

    def test_recap(self):
        self.assertEqual(self.request("GET", "/api/recap")[0], 400)  # nothing logged yet
        today = dt.date.today()
        self.api.store.workouts.write([{"Date": today.isoformat(), "Start": "10:00", "Plan": "A", "Block": "Total", "Target": "", "Duration": "10:00", "Seconds": 600}])
        status, found = self.request("GET", "/api/recap?year=%d" % today.year)
        self.assertEqual((status, found["sums"]["workouts"], found["exercises"]), (200, 1, []))
        self.assertEqual([self.request("GET", "/api/recap?year=" + y)[0] for y in ("1999", "x", "%C2%B2026")], [400] * 3)

    def test_phone_share(self):
        offer = self.api.image_share.offer("Story", PNG, 0, "127.0.0.1")
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self.assertIn(b"Story image", opener.open(offer["url"], timeout=5).read())
        self.assertTrue(opener.open(offer["url"] + ".png", timeout=5).read().startswith(share.PNG))
        with self.assertRaises(urllib.error.HTTPError) as caught:
            opener.open(offer["url"][:-3] + "abc", timeout=5)
        caught.exception.close()

    def test_video(self):
        video = b"\0\0\0\x08ftyp" + bytes(range(100))
        data = base64.b64encode(video).decode()
        self.assertTrue(self.request("POST", "/api/image/save", {"name": "Year", "png": data})[1]["file"].endswith("Year.mp4"))
        offer = self.api.image_share.offer("Year", data, 0, "127.0.0.1")
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self.assertIn(b"<video", opener.open(offer["url"], timeout=5).read())
        for asked, status, found in ((None, 200, video), ("bytes=0-1", 206, video[:2]), ("bytes=100-", 206, video[100:]), ("bytes=5-2", 200, video), ("bytes=999-", 200, video)):
            with opener.open(urllib.request.Request(offer["url"] + ".mp4", headers={"Range": asked} if asked else {}), timeout=5) as answer:
                self.assertEqual((answer.status, answer.headers["Content-Type"], answer.read()), (status, "video/mp4", found))


class CoachTest(unittest.TestCase):
    def test_only_fitting_changes(self):
        step = {"type": "exercise", "name": "Dip", "sets": 3, "target": "8", "weight": "", "rest": 90, "goal": "", "notes": "", "rule": ""}
        changes = [{"exercise": "Dip", "field": "sets", "new": "4", "reason": "r"}, {"exercise": "Dip", "field": "target", "new": "8"},
                   {"exercise": "Dip", "field": "sets", "new": "many"}, {"exercise": "Dip", "field": "name", "new": "x"},
                   {"exercise": "Curl", "field": "sets", "new": "1"}]
        self.assertEqual([(c["field"], c["old"], c["new"]) for c in coach.check_changes({"items": [step]}, changes)], [("sets", "3", "4")])
