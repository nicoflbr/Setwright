"""New versions from the project's releases on GitHub.

Nothing is asked or loaded unless the user clicked the button or switched automatic updates on. Only the name of the
program goes out. The setup is checked against the SHA-256 that GitHub publishes, and runs after the window was closed, so
an update never interrupts a workout.
"""
import ctypes
import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

from setwright import __version__
from setwright.files import cache_folder, write_atomic

LATEST = "https://api.github.com/repos/nicoflbr/Setwright/releases/latest"
PAGE = "https://github.com/nicoflbr/Setwright/releases/latest"
FIRST, AGAIN = 15, 6 * 3600   # seconds until the first automatic check, and between two of them
MAX_SETUP = 200 * 1024 * 1024
MAX_TRIES = 2                 # an automatic update that did not work is not tried forever


class UpdateError(Exception):
    pass


def _allowed(url):
    parts = urlsplit(url)
    host = parts.hostname or ""
    return parts.scheme == "https" and (host in ("github.com", "api.github.com") or host.endswith(".githubusercontent.com"))


class _OnlyGitHub(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, file, code, message, headers, new):
        if not _allowed(new):
            raise UpdateError("The download was redirected to an unexpected address.")
        return super().redirect_request(request, file, code, message, headers, new)


def fetch(url, limit):
    if not _allowed(url):
        raise UpdateError("Unexpected download address.")
    try:
        with urllib.request.build_opener(_OnlyGitHub).open(urllib.request.Request(url, headers={"User-Agent": "Setwright"}), timeout=30) as answer:
            data = answer.read(limit + 1)
    except urllib.error.HTTPError as error:
        error.close()
        raise UpdateError("GitHub does not answer as expected (error %d). Please try again later." % error.code)
    except (OSError, ValueError):
        raise UpdateError("GitHub cannot be reached. Please check your internet connection.")
    if len(data) > limit:
        raise UpdateError("The download is larger than expected.")
    return data


def number(version):
    """"v1.10.2" -> (1, 10, 2), or None."""
    found = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", str(version or ""))
    return tuple(int(n) for n in found.groups()) if found else None


def is_installed():
    """Made by the setup. The portable version and the source code are updated by hand."""
    return bool(getattr(sys, "frozen", False)) and (Path(sys.executable).parent / "unins000.exe").is_file()


class Updater:
    def __init__(self, folder=None, installed=None, load=fetch, current=__version__):
        self.folder = Path(folder or cache_folder() / "Updates")
        self.installed = is_installed() if installed is None else installed
        self.load, self.current = load, current
        self.lock = threading.Lock()
        self.found = None   # {"version", "url", "sha256"} of a newer version
        self.setup = None   # the checked setup file
        self.busy = False

    def status(self):
        return {"installed": self.installed, "version": self.found and self.found["version"], "ready": bool(self.setup), "busy": self.busy}

    def check(self):
        """Looks for a newer version."""
        with self.lock:
            return self._check()

    def _check(self):
        try:
            release = json.loads(self.load(LATEST, 2 * 1024 * 1024).decode("utf-8"))
            version = number(release["tag_name"])
            if not version:
                raise ValueError
            if version <= number(self.current):
                self.found = self.setup = None
                return self.status()
            name = "%d.%d.%d" % version
            asset = next(a for a in release["assets"] if a["name"] == "setwright-%s-setup.exe" % name)
            sha256 = re.fullmatch(r"sha256:([0-9a-f]{64})", asset.get("digest") or "").group(1)
            found = {"version": name, "url": str(asset["browser_download_url"]), "sha256": sha256}
        except (ValueError, KeyError, TypeError, AttributeError, StopIteration):
            raise UpdateError("The answer from GitHub could not be read. Please try again later.")
        if found != self.found:
            self.found, self.setup = found, None
        return self.status()

    def prepare(self):
        """Loads the setup of the newer version and checks it."""
        with self.lock:
            if not self.found:
                self._check()
            if not self.found:
                raise UpdateError("You already have the latest version.")
            if not self.setup:
                self.busy = True
                try:
                    self._load()
                finally:
                    self.busy = False
            return self.status()

    def _load(self):
        target = self.folder / ("setwright-%s-setup.exe" % self.found["version"])
        if not self._is_right(target):
            data = self.load(self.found["url"], MAX_SETUP)
            if hashlib.sha256(data).hexdigest() != self.found["sha256"]:
                raise UpdateError("The download is damaged and was not used. Please try again.")
            for old in self.folder.glob("*.exe"):
                old.unlink(missing_ok=True)
            write_atomic(target, data)
        self.setup = target

    def _is_right(self, path):
        try:
            return hashlib.sha256(path.read_bytes()).hexdigest() == self.found["sha256"]
        except OSError:
            return False

    # ---------- by itself ----------

    def _tries(self):
        try:
            stored = json.loads((self.folder / "tried.json").read_text(encoding="utf-8"))
            return stored["count"] if stored["version"] == self.found["version"] else 0
        except (OSError, ValueError, KeyError, TypeError):
            return 0

    def watch(self, wanted, first=FIRST, again=AGAIN):
        """Checks and loads in the background as long as the user wants that. No connection is no reason for a message."""
        def work():
            pause = first
            while True:
                time.sleep(pause)
                pause = again
                if not wanted():
                    pause = min(60, again)  # may be switched on at any time
                    continue
                try:
                    if self.check()["version"] and self._tries() < MAX_TRIES:
                        self.prepare()
                except (UpdateError, OSError):
                    pass
        if self.installed:
            threading.Thread(target=work, daemon=True).start()

    def install(self, restart=False, run=subprocess.Popen):
        """Starts the setup. It waits until this program has ended."""
        if not self.installed or not self.setup or not self._is_right(self.setup) or _shutting_down():
            return False
        tries = self._tries()
        if not restart and tries >= MAX_TRIES:
            return False
        write_atomic(self.folder / "tried.json", json.dumps({"version": self.found["version"], "count": tries + 1}).encode("utf-8"))
        run([str(self.setup), "/SILENT" if restart else "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/WAITPID=%d" % os.getpid()] + (["/RELAUNCH=1"] if restart else []),
            close_fds=True)
        return True


def _shutting_down():
    return os.name == "nt" and bool(ctypes.windll.user32.GetSystemMetrics(0x2000))
