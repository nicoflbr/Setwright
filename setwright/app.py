"""Start of the program: the local server plus a window of its own (Edge or Chrome in app mode)."""
import argparse
import ctypes
import json
import os
import subprocess
import sys
import time
import traceback
import urllib.request
import webbrowser
from pathlib import Path

from setwright import APP_NAME, __version__, location, server
from setwright.files import cache_folder

PORT = 47811
START_LATER = "start-after-update"  # the setup looks for this file, too
BROWSERS = (
    r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
    r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe",
    r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
    r"%LocalAppData%\Google\Chrome\Application\chrome.exe",
)
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def _call(url, path, post=False):
    request = urllib.request.Request(url + path, data=b"{}" if post else None, headers={"X-Setwright": "1"} if post else {})
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(request, timeout=3) as answer:
        return json.loads(answer.read().decode("utf-8"))


def is_running(url):
    try:
        return _call(url, "api/ping").get("app") == "setwright"
    except (OSError, ValueError, AttributeError):
        return False


def quit_running(url):
    """Closes a running copy and waits for it. Used by the installer."""
    if not is_running(url):
        return
    try:
        _call(url, "api/quit", post=True)
    except (OSError, ValueError):
        pass
    for _ in range(40):
        if not is_running(url):
            time.sleep(0.5)
            return
        time.sleep(0.25)


def open_window(url):
    """Opens the app window and returns its process, or None if only the default browser is there."""
    browser = next((p for p in (Path(os.path.expandvars(b)) for b in BROWSERS) if p.exists()), None)
    if not browser:
        webbrowser.open(url)
        return None
    profile = cache_folder() / "Window"
    profile.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen([str(browser), "--app=" + url, "--user-data-dir=" + str(profile), "--no-first-run",
                             "--no-default-browser-check", "--disable-sync", "--disable-background-mode", "--window-size=1240,940",
                             # The phone controls the workout while this window is hidden, sounds included.
                             "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
                             "--disable-renderer-backgrounding", "--autoplay-policy=no-user-gesture-required"])


def _close_window(process):
    """Asks the window to close, so it can store a running workout, and only then insists."""
    for extra in ([], ["/T", "/F"]):
        if process.poll() is not None:
            return
        subprocess.run(["taskkill", "/PID", str(process.pid)] + extra, capture_output=True, creationflags=NO_WINDOW)
        try:
            process.wait(5)
        except subprocess.TimeoutExpired:
            pass


def _wait(api, process, handed_over=8, silence=150, pause=0.5):
    """Returns when the window is closed or the app is asked to quit.

    A process that ends within the first seconds has only passed the window on to a browser that was already running.
    Then, and with the default browser, the page itself tells by its regular pings that it is still open. The silence is
    counted in rounds, not by the clock, so a PC waking up from sleep does not look like a closed window.
    """
    started, quiet, last = time.monotonic(), 0, api.last_ping
    own_window = process is not None
    while not api.quit.wait(pause):
        if own_window:
            if process.poll() is None:
                continue
            if time.monotonic() - started > handed_over:
                return
            own_window = False
        quiet = quiet + pause if api.last_ping == last else 0
        last = api.last_ping
        if quiet > silence:
            return
    if process:
        _close_window(process)


def ask_for_default(text):
    """Yes or no in a small window, before there is a window of our own."""
    return os.name == "nt" and ctypes.windll.user32.MessageBoxW(0, text, APP_NAME, 0x10134) == 6


def data_folder(ask=None):
    """A chosen folder that is not there must never look like an empty log: the drive or OneDrive may not be ready yet."""
    folder = location.stored()
    if not folder:
        return location.default_folder()
    if location.has_data(folder):
        return folder
    text = "Your data folder was not found:\n%s\n\nIs the drive connected, and is OneDrive or your sync program running?" % folder
    if not ask or not ask(text + "\n\nYes: use the folder in Documents from now on.\nNo: close Setwright and try again later."):
        raise SystemExit(text if not ask else 0)
    location.remember(None)
    return location.default_folder()


def start_later():
    """While the setup replaces the program, a start would get in its way. The setup then starts it at the end."""
    if not getattr(sys, "frozen", False):
        return False
    kernel32 = ctypes.windll.kernel32
    kernel32.OpenMutexW.restype = ctypes.c_void_p
    handle = kernel32.OpenMutexW(0x00100000, False, "SetwrightSetup")
    if not handle:
        return False
    kernel32.CloseHandle(ctypes.c_void_p(handle))
    cache_folder().mkdir(parents=True, exist_ok=True)
    (cache_folder() / START_LATER).write_text("", encoding="utf-8")
    return True


def main(arguments=None):
    parser = argparse.ArgumentParser(prog="Setwright", description="Local-first strength training tracker")
    parser.add_argument("--data", help="data folder, instead of the one in the settings")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--serve", action="store_true", help="only start the server, without a window")
    parser.add_argument("--quit", action="store_true", help="close a running copy")
    parser.add_argument("--after-setup", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--version", action="version", version=__version__)
    options = parser.parse_args(arguments)
    url = "http://127.0.0.1:%d/" % options.port
    if options.quit:
        return quit_running(url)
    if not options.after_setup and start_later():
        return
    (cache_folder() / START_LATER).unlink(missing_ok=True)
    if is_running(url):
        if options.serve:
            raise SystemExit("Setwright is already running on port %d." % options.port)
        open_window(url)
        return
    api = server.Api(options.data or data_folder(ask_for_default if not options.serve else None), fixed=bool(options.data))
    try:
        running = server.start(api, options.port)
    except OSError:
        for _ in range(20):  # started twice at the same moment: the other copy is just coming up
            if is_running(url):
                return None if options.serve else open_window(url) and None
            time.sleep(0.25)
        raise RuntimeError("Port %d is used by another program. Close it, or start Setwright with --port and another number." % options.port)
    api.phone.start()
    if not options.serve:
        api.updater.watch(lambda: api.settings["auto_update"])
    try:
        if options.serve:
            while not api.quit.wait(1):
                pass
        else:
            _wait(api, open_window(url))
    finally:
        api.phone.stop()
        running.shutdown()
        running.server_close()
    if api.restart or not options.serve and api.settings["auto_update"]:
        if not api.updater.install(restart=api.restart) and api.restart:  # the user expects the window to come back
            subprocess.Popen([sys.executable, "--after-setup"], close_fds=True)


def run():
    # The windowed exe has no console: printing would fail there.
    for name in ("stdout", "stderr"):
        if getattr(sys, name) is None:
            setattr(sys, name, open(os.devnull, "w"))
    try:
        main()
    except KeyboardInterrupt:
        pass
    except Exception as error:
        cache_folder().mkdir(parents=True, exist_ok=True)
        (cache_folder() / "error.log").write_text(traceback.format_exc(), encoding="utf-8")
        if os.name == "nt" and getattr(sys, "frozen", False):
            ctypes.windll.user32.MessageBoxW(0, str(error), APP_NAME, 0x10)
        raise SystemExit(1)
