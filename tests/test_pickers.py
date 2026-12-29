"""Opens the real selection window, but on a desktop of its own that is never shown."""
import ctypes
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from ctypes import wintypes
from pathlib import Path
from unittest import mock

from setwright import pickers

ROOT = Path(__file__).parent.parent
# Runs on the hidden desktop: opens the window and presses a button in it as soon as it is there.
CHILD = """
import ctypes, json, sys, threading, time
from ctypes import wintypes
from setwright import pickers
user32 = ctypes.windll.user32
button, folder, start, target = int(sys.argv[1]), sys.argv[2] == "folder", sys.argv[3], sys.argv[4]
EACH = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
def press():
    name = ctypes.create_unicode_buffer(100)
    def look(window, _):
        user32.GetWindowTextW(wintypes.HWND(window), name, 100)
        if name.value == "Setwright test" and user32.IsWindowVisible(wintypes.HWND(window)):
            user32.PostMessageW(wintypes.HWND(window), 0x111, button, 0)
        return True
    while True:
        time.sleep(0.5)
        user32.EnumWindows(EACH(look), 0)
threading.Thread(target=press, daemon=True).start()
try:
    result = {"path": pickers.choose("Setwright test", folder, start, owner=0)}
except Exception as error:
    result = {"error": repr(error)}
open(target, "w", encoding="utf-8").write(json.dumps(result))
"""


class StartupInfo(ctypes.Structure):
    _fields_ = [("cb", wintypes.DWORD), ("reserved", wintypes.LPWSTR), ("desktop", wintypes.LPWSTR), ("title", wintypes.LPWSTR)] + [
        (n, wintypes.DWORD) for n in ("x", "y", "width", "height", "columns", "rows", "fill", "flags")] + [
        ("show", wintypes.WORD), ("size2", wintypes.WORD), ("reserved2", ctypes.c_void_p), ("stdin", wintypes.HANDLE), ("stdout", wintypes.HANDLE), ("stderr", wintypes.HANDLE)]


class ProcessInfo(ctypes.Structure):
    _fields_ = [("process", wintypes.HANDLE), ("thread", wintypes.HANDLE), ("pid", wintypes.DWORD), ("tid", wintypes.DWORD)]


@unittest.skipUnless(os.name == "nt", "Windows only")
class PickerTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name).resolve()

    def choose(self, button, kind, start):
        user32, kernel32 = ctypes.WinDLL("user32", use_last_error=True), ctypes.WinDLL("kernel32", use_last_error=True)
        user32.CreateDesktopW.restype = ctypes.c_void_p
        kernel32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        name = "SetwrightTest%d%d" % (os.getpid(), time.monotonic_ns())
        desktop = user32.CreateDesktopW(name, None, None, 0, 0x10000000, None)
        if not desktop:
            self.skipTest("no second desktop available")
        script, target = self.folder / "child.py", self.folder / "result.json"
        script.write_text("import sys; sys.path.insert(0, %r)\n%s" % (str(ROOT), CHILD), encoding="utf-8")
        target.unlink(missing_ok=True)
        info, made = StartupInfo(desktop="WinSta0\\" + name), ProcessInfo()
        info.cb = ctypes.sizeof(info)
        line = ctypes.create_unicode_buffer(subprocess.list2cmdline([sys.executable, str(script), str(button), kind, str(start), str(target)]))
        try:
            self.assertTrue(kernel32.CreateProcessW(None, line, None, None, False, 0x08000000, None, None, ctypes.byref(info), ctypes.byref(made)), ctypes.get_last_error())
            try:
                ended = kernel32.WaitForSingleObject(made.process, 40000) == 0
                if not ended:
                    kernel32.TerminateProcess(wintypes.HANDLE(made.process), 1)
                self.assertTrue(ended, "the selection window did not close")
            finally:
                kernel32.CloseHandle(wintypes.HANDLE(made.process))
                kernel32.CloseHandle(wintypes.HANDLE(made.thread))
        finally:
            user32.CloseDesktop(ctypes.c_void_p(desktop))
        return json.loads(target.read_text(encoding="utf-8"))

    def test_cancel(self):
        self.assertEqual(self.choose(2, "file", self.folder), {"path": None})

    def test_choose_a_folder(self):
        wanted = self.folder / "Träining"
        wanted.mkdir()
        found = self.choose(1, "folder", wanted)
        self.assertNotIn("error", found)
        self.assertTrue(found["path"] and os.path.samefile(found["path"], wanted), found)

    def test_only_one_window(self):
        with pickers._open, self.assertRaises(pickers.PickError):
            pickers.choose("x")

    def test_failure_is_explained(self):
        with mock.patch.object(pickers, "_choose", side_effect=pickers.PickError("no")), self.assertRaises(pickers.PickError):
            pickers.choose("x", owner=0)
        self.assertFalse(pickers._open.locked())


if __name__ == "__main__":
    unittest.main()
