import hashlib
import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

from setwright import updates

SETUP = b"MZ a setup"
URL = "https://github.com/nicoflbr/Setwright/releases/download/v1.2.0/setwright-1.2.0-setup.exe"


def release(version="1.2.0", content=SETUP, **asset):
    name = "setwright-%s-setup.exe" % version
    return {"tag_name": "v" + version, "assets": [{"name": "SHA256SUMS.txt"}, dict({"name": name, "browser_download_url": URL,
            "digest": "sha256:" + hashlib.sha256(content).hexdigest()}, **asset)]}


class UpdatesTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "Updates"
        self.answer, self.file, self.asked, self.started = release(), SETUP, [], []

    def load(self, url, limit):
        self.asked.append(url)
        return json.dumps(self.answer).encode() if url == updates.LATEST else self.file

    def updater(self, current="1.1.0", installed=True):
        return updates.Updater(self.folder, installed, self.load, current)

    def install(self, updater, **options):
        return updater.install(run=lambda command, **_: self.started.append(command), **options)

    def test_version_numbers(self):
        self.assertEqual((updates.number("v1.10.2"), updates.number("1.9.0")), ((1, 10, 2), (1, 9, 0)))
        for bad in ("", None, "1.2", "v1.2.3-beta", "latest"):
            self.assertIsNone(updates.number(bad))

    def test_only_newer_versions(self):
        for current, found in (("1.1.9", "1.2.0"), ("1.2.0", None), ("1.10.0", None)):
            self.assertEqual(self.updater(current).check()["version"], found, current)
        with self.assertRaises(updates.UpdateError):
            self.updater("1.2.0").prepare()

    def test_unreadable_answers(self):
        for bad in (release(digest=None), release(digest="md5:1"), release(name="other.exe"), {}, [], {"tag_name": "nightly", "assets": []}):
            self.answer = bad
            with self.assertRaises(updates.UpdateError):
                self.updater().check()

    def test_only_github_over_https(self):
        for url in (URL, updates.LATEST, "https://release-assets.githubusercontent.com/x"):
            self.assertTrue(updates._allowed(url), url)
        for url in ("http://github.com/x", "https://github.com.evil.example/x", "https://evil.example/github.com", "https://xgithubusercontent.com/x", "file:///c:/x.exe"):
            self.assertFalse(updates._allowed(url), url)
            with self.assertRaises(updates.UpdateError):
                updates.fetch(url, 10)
            with self.assertRaises(updates.UpdateError):
                updates._OnlyGitHub().redirect_request(None, None, 302, "", {}, url)

    def test_setup_is_checked_and_kept(self):
        self.folder.mkdir()
        (self.folder / "setwright-1.0.0-setup.exe").write_bytes(b"old")
        updater = self.updater()
        self.assertTrue(updater.prepare()["ready"])
        self.assertEqual([p.name for p in self.folder.iterdir()], ["setwright-1.2.0-setup.exe"])
        self.assertEqual(updater.setup.read_bytes(), SETUP)
        self.updater().prepare()  # after a restart: already there
        self.assertEqual(self.asked.count(URL), 1)

    def test_wrong_file_is_not_used(self):
        self.file = b"something else"
        updater = self.updater()
        with self.assertRaises(updates.UpdateError):
            updater.prepare()
        self.assertEqual((updater.status()["ready"], updater.status()["busy"], list(self.folder.glob("*.exe"))), (False, False, []))
        self.assertFalse(self.install(updater))

    def test_install(self):
        updater = self.updater()
        self.assertFalse(self.install(updater))  # nothing loaded yet
        updater.prepare()
        self.assertTrue(self.install(updater))
        self.assertTrue(self.install(updater, restart=True))
        silent, restart = self.started
        self.assertEqual(silent, [str(updater.setup), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/WAITPID=%d" % os.getpid()])
        self.assertEqual((restart[1], restart[-1]), ("/SILENT", "/RELAUNCH=1"))
        self.assertFalse(self.install(updater))  # two tries were enough
        self.assertTrue(self.install(updater, restart=True))  # but the user may always try
        self.assertEqual(len(self.started), 3)

    def test_install_refuses(self):
        updater = self.updater()
        updater.prepare()
        with mock.patch.object(updates, "_shutting_down", return_value=True):
            self.assertFalse(self.install(updater))
        updater.setup.write_bytes(b"exchanged")
        self.assertFalse(self.install(updater, restart=True))
        portable = self.updater(installed=False)
        portable.prepare()
        self.assertFalse(self.install(portable, restart=True))
        self.assertEqual(self.started, [])

    def test_watch(self):
        wanted = [False]
        updater = self.updater()
        updater.watch(lambda: wanted[0], first=0.01, again=0.02)
        time.sleep(0.2)
        self.assertEqual(self.asked, [])
        wanted[0] = True
        for _ in range(100):
            if updater.status()["ready"]:
                break
            time.sleep(0.05)
        self.assertTrue(updater.status()["ready"])
        wanted[0] = False
        time.sleep(0.1)
        portable = self.updater(installed=False)
        asked = len(self.asked)
        portable.watch(lambda: True, first=0.01, again=0.02)
        time.sleep(0.15)
        self.assertEqual(len(self.asked), asked)


if __name__ == "__main__":
    unittest.main()
