"""The phone as a second screen and remote control for a running workout.

The workout lives in the app window. The window hands over what there is to see, the phone gets it from here, and what is
tapped on the phone goes back to the window as a command. For that a second web server listens in the local network, but
only after the user switched it on. It knows a handful of files and commands, and answers nothing without the secret key
that is part of the QR code. A story image the phone asked for gets a random address of its own, because an image on a
page cannot send the key along.
"""
import ctypes
import hmac
import json
import math
import re
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from setwright.files import write_atomic
from setwright.share import ShareError, decode_png, local_address

WEB = Path(__file__).parent / "web"
FILES = {"/phone.css": "text/css; charset=utf-8", "/js/phone-page.js": "text/javascript; charset=utf-8",
         "/js/sound.js": "text/javascript; charset=utf-8", "/js/icons.js": "text/javascript; charset=utf-8",
         "/js/results.js": "text/javascript; charset=utf-8", "/icon.png": "image/png", "/awake.mp4": "video/mp4"}
COMMANDS = {"start", "next", "skip", "back", "entry", "weight", "pause", "hold", "tempo", "rest-add", "rest-stop", "jump", "note", "finish", "discard", "story"}
POLICY = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; "
          "form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
WAIT = 15          # seconds a question stays open until there is news
SEEN = 22          # a phone or window that has not asked for this long is gone
STALE = 6          # a command the window did not fetch in time must not surprise anyone later
MAX_BODY = 8 * 1024
MAX_WAITING = 16
GONE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Setwright</title><link rel="stylesheet" href="/phone.css"></head><body><main class="message"><h1>This link is no longer valid</h1>
<p>Open <b>Phone</b> in Setwright on your PC and scan the new code.</p></main></body></html>"""


def clean_command(data):
    """Only known commands with short, simple values get through."""
    if not isinstance(data, dict) or data.get("do") not in COMMANDS or len(data) > 8:
        raise ValueError("Unknown command.")
    for key, value in data.items():
        if not (value is None or isinstance(value, (bool, int, float)) or isinstance(value, str) and len(value) <= 2000):
            raise ValueError("Unexpected value for %s." % str(key)[:20])
        if isinstance(value, float) and not math.isfinite(value):  # not valid JSON, the window could not read it
            raise ValueError("Unexpected value for %s." % str(key)[:20])
    return data


def keep_pc_awake():
    """Puts off the sleep mode of Windows once, as a key press would. The screen may still turn off."""
    try:
        ctypes.windll.kernel32.SetThreadExecutionState(0x00000001)
    except (AttributeError, OSError):
        pass


class PhoneLink:
    def __init__(self, folder, port, address=local_address):
        self.file, self.port, self.address = Path(folder) / "phone.json", port, address
        self.news = threading.Condition()
        self.server, self.error, self.watching = None, None, False
        # Counts on from the clock: after a restart a phone must not take an old number for the current state.
        self.version, self.state, self.received = int(time.time()), None, 0
        self.commands, self.client = [], None
        self.window_seen = self.phone_seen = float("-inf")
        self.waiting = 0
        self.image = None  # (token, png) of the last story image the phone asked for
        self.on, self.key = False, ""
        try:
            stored = json.loads(self.file.read_text(encoding="utf-8"))
            if re.fullmatch(r"[A-Za-z0-9_-]{20,64}", str(stored["key"])):
                self.on, self.key = stored.get("on") is True, stored["key"]
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass

    # ---------- on and off ----------

    def _store(self):
        write_atomic(self.file, json.dumps({"on": self.on, "key": self.key}).encode("utf-8"))

    def move(self, folder):
        """The data folder changed. The connected phone stays connected."""
        with self.news:
            self.file = Path(folder) / "phone.json"
            if self.key:
                self._store()

    def switch(self, on, new_key=False):
        with self.news:
            if new_key or not self.key:
                self.key = secrets.token_urlsafe(18)
                self.phone_seen = float("-inf")
            self.on, self.image = bool(on), None
            self._store()
            self.commands.clear()
            self.news.notify_all()
        self.start() if self.on else self.stop()
        return self.status()

    def start(self):
        """Listens if the user switched it on, and follows when the PC gets another address."""
        if not self.on:
            return
        self._listen()
        with self.news:
            if self.watching:
                return
            self.watching = True
        threading.Thread(target=self._watch, daemon=True).start()

    def _listen(self):
        with self.news:
            old = self.server
            try:
                place = (self.address(), self.port())
                if old and old.server_address[:2] == place:
                    return
                self.server = None
            except ShareError as error:
                self.server, self.error, place = None, str(error), None
        if old:
            old.shutdown()
            old.server_close()
        if not place:
            return
        try:
            server = _server(place, self)
        except OSError:
            self.error = "Port %d is in use. Choose another one for the phone in the settings." % place[1]
            return
        with self.news:
            if not self.on or self.server:
                server.server_close()
                return
            self.server, self.error = server, None
        threading.Thread(target=server.serve_forever, daemon=True).start()

    def stop(self):
        with self.news:
            server, self.server, self.error = self.server, None, None
            self.phone_seen = float("-inf")
            self.news.notify_all()
        if server:
            server.shutdown()
            server.server_close()

    def _watch(self):
        rounds = 0
        while True:
            time.sleep(5)
            with self.news:
                if not self.on:
                    self.watching = False
                    return
            self._listen()
            rounds += 1
            if rounds % 6 == 0 and self.has_phone() and (self.state or {}).get("running"):
                keep_pc_awake()

    def has_phone(self):
        return self.on and time.monotonic() - self.phone_seen < SEEN

    def has_window(self):
        return time.monotonic() - self.window_seen < SEEN

    def status(self):
        with self.news:
            place = self.server and self.server.server_address
            return {"on": self.on, "url": "http://%s:%d/p/%s" % (place[0], place[1], self.key) if place else None,
                    "error": self.error if self.on else None, "connected": self.has_phone()}

    # ---------- the app window ----------

    def show(self, client, state):
        """The window has something new to show. The last window that did so also gets the commands."""
        if not isinstance(state, dict):
            raise ValueError("Unexpected request.")
        with self.news:
            if client != self.client:
                self.client = client
                self.commands.clear()
            self.window_seen = self.received = time.monotonic()
            self.state = state
            self.version += 1
            self.news.notify_all()

    def fetch(self, client, connected, wait=WAIT):
        """Waits for commands, or for a phone to come or go."""
        until = time.monotonic() + wait
        with self.news:
            while True:
                if not self.on or client != self.client:
                    return {"stop": True, "commands": [], "connected": False}
                now = self.window_seen = time.monotonic()
                fresh = [c for at, c in self.commands if now - at < STALE]
                self.commands.clear()
                if fresh or self.has_phone() != connected or now >= until:
                    return {"commands": fresh, "connected": self.has_phone()}
                self.news.wait(min(5, until - now))

    def offer_image(self, data):
        """Keeps one story image for the phone, until the next one or until the connection is switched off."""
        png, token = decode_png(data), secrets.token_urlsafe(18)
        with self.news:
            if not self.on:
                raise ValueError("The phone connection is switched off.")
            self.image = token, png
        return {"token": token}

    # ---------- the phone ----------

    def get_image(self, token):
        with self.news:
            return self.image[1] if self.on and self.image and hmac.compare_digest(token, self.image[0]) else None

    def is_key(self, key):
        return self.on and bool(self.key) and hmac.compare_digest(str(key or "").encode("utf-8"), self.key.encode("utf-8"))

    def look(self, key, seen, wait=WAIT):
        """The current state as soon as it is newer than the one the phone has. Times are sent as an age: clocks differ."""
        until = time.monotonic() + wait
        with self.news:
            was = self.has_phone()
            self.phone_seen = time.monotonic()
            if not was:
                self.news.notify_all()
            window = self.has_window()
            self.waiting += 1
            try:
                while (self.is_key(key) and self.version == seen and self.waiting <= MAX_WAITING and self.has_window() == window
                       and time.monotonic() < until):
                    self.news.wait(min(3, max(0.01, until - time.monotonic())))
            finally:
                self.waiting -= 1
            if not self.is_key(key):
                return None
            self.phone_seen = time.monotonic()
            return {"version": self.version, "window": self.has_window(), "state": self.state, "age_ms": int((self.phone_seen - self.received) * 1000)}

    def send(self, data):
        command = clean_command(data)
        with self.news:
            self.phone_seen = time.monotonic()
            if not self.has_window():
                raise ValueError("Setwright is not open on your PC.")
            if len(self.commands) >= 30:
                raise ValueError("Too fast. Please try again.")
            self.commands.append((time.monotonic(), command))
            self.news.notify_all()


def _server(place, link):
    class Handler(BaseHTTPRequestHandler):
        server_version, sys_version = "Setwright", ""
        protocol_version = "HTTP/1.1"
        timeout = 30

        def log_message(self, *args):
            pass

        def _send(self, status, kind, data):
            self.send_response(status)
            for key, value in (("Content-Type", kind), ("Content-Length", str(len(data))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"),
                               ("Content-Security-Policy", POLICY), ("Referrer-Policy", "no-referrer")):
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(data)

        def _json(self, value, status=200):
            self._send(status, "application/json; charset=utf-8", json.dumps(value, ensure_ascii=False).encode("utf-8"))

        def _refuse(self, status=403):
            self.close_connection = True
            self._json({"error": "Forbidden"}, status)

        def _is_ours(self):
            return self.headers.get("Host") in ("%s:%d" % self.server.server_address[:2], self.server.server_address[0])

        def _video(self, data):
            """iPhones only play a video if they can ask for parts of it."""
            part = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range") or "")
            if not part or int(part.group(1)) >= len(data):
                return self._send(200, "video/mp4", data)
            first, last = int(part.group(1)), min(int(part.group(2) or len(data) - 1), len(data) - 1)
            piece = data[first:last + 1]
            self.send_response(206)
            for key, value in (("Content-Type", "video/mp4"), ("Content-Length", str(len(piece))), ("Accept-Ranges", "bytes"),
                               ("Content-Range", "bytes %d-%d/%d" % (first, last, len(data)))):
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(piece)

        def do_GET(self):
            if not self._is_ours():
                return self._refuse()
            path, _, query = self.path.partition("?")
            if path in FILES:
                data = (WEB / path[1:]).read_bytes()
                return self._video(data) if path.endswith(".mp4") else self._send(200, FILES[path], data)
            if path.startswith("/p/"):
                if link.is_key(path[3:]):
                    return self._send(200, "text/html; charset=utf-8", (WEB / "phone.html").read_bytes())
                return self._send(404, "text/html; charset=utf-8", GONE.encode("utf-8"))
            image = re.fullmatch(r"/i/([A-Za-z0-9_-]{20,64})\.png", path)
            png = image and link.get_image(image.group(1))
            if png:
                return self._send(200, "image/png", png)
            if path == "/api/state":
                key, seen = self.headers.get("X-Setwright-Key"), re.fullmatch(r"v=(\d{1,12})", query)
                answer = link.is_key(key) and link.look(key, int(seen.group(1)) if seen else -1)
                return self._json(answer) if answer else self._refuse()
            self._refuse(404)

        def do_POST(self):
            size = self.headers.get("Content-Length") or ""
            if not self._is_ours() or self.path != "/api/do" or not link.is_key(self.headers.get("X-Setwright-Key")) or not size.isdigit() or int(size) > MAX_BODY:
                return self._refuse()
            try:
                link.send(json.loads(self.rfile.read(int(size)).decode("utf-8")))
            except ValueError as error:
                return self._json({"error": str(error)}, 400)
            self._json({})

    class Server(ThreadingHTTPServer):
        allow_reuse_address, daemon_threads = False, True

        def handle_error(self, request, client_address):
            pass  # phones drop their connection whenever the screen turns off

    return Server(place, Handler)
