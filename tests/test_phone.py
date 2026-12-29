import base64
import http.client
import json
import socket
import tempfile
import threading
import time
import unittest
from pathlib import Path

from setwright.phone import PhoneLink, clean_command
from setwright.share import PNG, ShareError


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class PhoneTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder, self.port = Path(folder.name), free_port()
        self.link = self.new_link()

    def new_link(self):
        link = PhoneLink(self.folder, lambda: self.port, lambda: "127.0.0.1")
        self.addCleanup(link.switch, False)
        return link

    def ask(self, method, path, body=None, key=None, host=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(c.close)
        headers = {"Host": host or "127.0.0.1:%d" % self.port}
        if key:
            headers["X-Setwright-Key"] = key
        c.request(method, path, json.dumps(body) if body is not None else None, headers)
        answer = c.getresponse()
        return answer.status, answer.read()

    def test_is_off_until_switched_on(self):
        self.link.start()
        self.assertEqual(self.link.status(), {"on": False, "url": None, "error": None, "connected": False})
        with self.assertRaises(OSError):
            self.ask("GET", "/phone.css")

    def test_nothing_without_the_key(self):
        url = self.link.switch(True)["url"]
        self.link.show("w", {"running": False, "secret": 1})
        self.assertTrue(url.endswith("/p/" + self.link.key))
        for key in (None, "x" * 24, self.link.key[:-1], "ü"):
            if key != "ü":
                self.assertEqual(self.ask("GET", "/api/state?v=-1", key=key)[0], 403)
                self.assertEqual(self.ask("POST", "/api/do", {"do": "next"}, key=key)[0], 403)
            self.assertFalse(self.link.is_key(key))
        self.assertEqual(self.ask("GET", "/p/wrong")[0], 404)
        self.assertEqual(self.ask("GET", "/p/" + self.link.key)[0], 200)

    def test_only_its_own_files_and_address(self):
        self.link.switch(True)
        for path in ("/", "/index.html", "/js/main.js", "/../settings.py", "/js/../phone.html", "/api/workouts", "/api/settings"):
            self.assertEqual(self.ask("GET", path, key=self.link.key)[0], 404, path)
        self.assertEqual(self.ask("GET", "/phone.css")[0], 200)
        self.assertEqual(self.ask("GET", "/phone.css", host="evil.example")[0], 403)

    def test_state_and_command_round_trip(self):
        self.link.switch(True)
        self.link.show("w", {"running": True, "name": "Squat"})
        status, body = self.ask("GET", "/api/state?v=-1", key=self.link.key)
        state = json.loads(body)
        self.assertEqual((status, state["state"]["name"], state["window"]), (200, "Squat", True))
        self.assertLess(state["age_ms"], 2000)
        self.assertEqual(self.ask("POST", "/api/do", {"do": "next", "at": "1:0:0:0", "value": 8}, key=self.link.key)[0], 200)
        answer = self.link.fetch("w", True, wait=1)
        self.assertEqual((answer["commands"], answer["connected"]), ([{"do": "next", "at": "1:0:0:0", "value": 8}], True))
        self.assertEqual(self.link.fetch("w", True, wait=0)["commands"], [])  # handed out once only

    def test_waits_for_news(self):
        self.link.switch(True)
        self.link.show("w", {"n": 1})
        threading.Timer(0.3, self.link.show, ("w", {"n": 2})).start()
        started = time.monotonic()
        self.assertEqual(self.link.look(self.link.key, self.link.version, wait=5)["state"], {"n": 2})
        self.assertTrue(0.2 < time.monotonic() - started < 3)

    def test_commands_need_a_window_and_do_not_wait_for_long(self):
        self.link.switch(True)
        with self.assertRaises(ValueError):
            self.link.send({"do": "next"})
        self.link.show("w", {})
        self.link.send({"do": "next"})
        self.link.commands = [(at - 60, c) for at, c in self.link.commands]
        self.assertEqual(self.link.fetch("w", True, wait=0)["commands"], [])

    def test_only_the_latest_window_gets_commands(self):
        self.link.switch(True)
        self.link.show("old", {})
        self.link.show("new", {})
        self.assertTrue(self.link.fetch("old", False, wait=1)["stop"])
        self.link.send({"do": "pause", "value": True})
        self.assertEqual(len(self.link.fetch("new", True, wait=0)["commands"]), 1)

    def test_unknown_commands_are_refused(self):
        for bad in ({}, {"do": "discard"}, {"do": "next", "value": [1]}, {"do": "note", "value": "x" * 3000}, [], None, {"do": ["next"]}):
            with self.assertRaises((ValueError, TypeError)):
                clean_command(bad)

    def test_key_survives_a_restart_until_a_new_one_is_made(self):
        old = self.link.switch(True)["url"]
        self.link.stop()
        again = self.new_link()
        again.start()
        self.assertEqual(again.status()["url"], old)
        self.assertNotEqual(again.switch(True, new_key=True)["url"], old)
        self.assertEqual(self.ask("GET", "/api/state?v=-1", key=old.split("/")[-1])[0], 403)

    def test_a_used_port_is_reported(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            s.listen()
            self.port = s.getsockname()[1]
            status = self.link.switch(True)
        self.assertIsNone(status["url"])
        self.assertIn("in use", status["error"])

    def test_story_image_only_under_its_own_address(self):
        first, second = (base64.b64encode(PNG + x).decode() for x in (b"one", b"two"))
        with self.assertRaises(ValueError):
            self.link.offer_image(first)  # switched off
        self.link.switch(True)
        old = "/i/%s.png" % self.link.offer_image(first)["token"]
        self.assertEqual(self.ask("GET", old), (200, PNG + b"one"))
        self.assertEqual(self.ask("GET", old, host="evil.example")[0], 403)
        new = "/i/%s.png" % self.link.offer_image(second)["token"]
        self.assertEqual(self.ask("GET", new), (200, PNG + b"two"))
        self.assertEqual(self.ask("GET", old)[0], 404)
        self.assertEqual(self.ask("GET", "/i/%s.png" % ("x" * 24), key=self.link.key)[0], 404)
        with self.assertRaises(ShareError):
            self.link.offer_image(base64.b64encode(b"<html>").decode())
        self.link.switch(True, new_key=True)
        self.assertEqual(self.ask("GET", new)[0], 404)

    def test_video_in_parts(self):
        self.link.switch(True)
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        self.addCleanup(c.close)
        c.request("GET", "/awake.mp4", headers={"Range": "bytes=0-1"})
        answer = c.getresponse()
        self.assertEqual((answer.status, len(answer.read())), (206, 2))


if __name__ == "__main__":
    unittest.main()
