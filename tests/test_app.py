import ctypes
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from pathlib import Path
from unittest import mock

from setwright import app


def sleeper(seconds):
    return subprocess.Popen([sys.executable, "-c", "import time; time.sleep(%s)" % seconds])


class WaitTest(unittest.TestCase):
    def wait(self, process, **options):
        api = types.SimpleNamespace(quit=threading.Event(), last_ping=0)
        thread = threading.Thread(target=app._wait, args=(api, process), kwargs=dict({"pause": 0.02}, **options), daemon=True)
        thread.start()
        return api, thread

    def test_ends_with_its_window(self):
        process = sleeper(0.5)
        _, thread = self.wait(process, handed_over=0.1)
        thread.join(0.2)
        self.assertTrue(thread.is_alive())
        thread.join(5)
        self.assertFalse(thread.is_alive())

    def test_window_in_another_browser_process(self):
        process = sleeper(0)
        process.wait()
        api, thread = self.wait(process, handed_over=60, silence=0.4)
        for n in range(8):
            api.last_ping = n + 1
            time.sleep(0.1)
        self.assertTrue(thread.is_alive())
        thread.join(5)
        self.assertFalse(thread.is_alive())

    def test_quit_closes_the_window(self):
        process = sleeper(60)
        self.addCleanup(process.kill)
        api, thread = self.wait(process)
        api.quit.set()
        thread.join(15)
        self.assertFalse(thread.is_alive())
        self.assertIsNotNone(process.poll())


class StartTest(unittest.TestCase):
    def test_two_starts_at_the_same_moment(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(app, "open_window", return_value=None) as window, mock.patch.object(app.time, "sleep"), \
                mock.patch.object(app.server, "start", side_effect=OSError("in use")):
            with mock.patch.object(app, "is_running", side_effect=[False, False, False, True]):
                app.main(["--data", folder + "/data", "--port", "47994"])
            self.assertEqual(window.call_count, 1)
            with mock.patch.object(app, "is_running", return_value=False), self.assertRaises(RuntimeError):
                app.main(["--data", folder + "/data", "--port", "47994"])

    def test_start_during_an_update(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(app, "cache_folder", return_value=Path(folder) / "cache"):
            self.assertFalse(app.start_later())  # from source
            kernel32 = ctypes.windll.kernel32
            kernel32.CreateMutexW.restype = ctypes.c_void_p
            with mock.patch.object(app.sys, "frozen", True, create=True):
                self.assertFalse(app.start_later())
                handle = kernel32.CreateMutexW(None, False, "SetwrightSetup")
                try:
                    app.main(["--port", "47994"])  # ends at once
                finally:
                    kernel32.CloseHandle(ctypes.c_void_p(handle))
            self.assertTrue((Path(folder) / "cache" / app.START_LATER).exists())

    def test_second_start_and_quit(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(app, "open_window", return_value=None) as window:
            arguments = ["--data", folder + "/data", "--port", "47993"]
            first = threading.Thread(target=app.main, args=(arguments,), daemon=True)
            first.start()
            url = "http://127.0.0.1:47993/"
            for _ in range(50):
                if app.is_running(url):
                    break
                time.sleep(0.1)
            app.main(arguments)  # finds the running copy and only opens a window
            self.assertEqual(window.call_count, 2)
            app.main(["--quit", "--port", "47993"])
            first.join(5)
            self.assertFalse(first.is_alive())
            self.assertFalse(app.is_running(url))
