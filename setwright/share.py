"""Story images: saving them, and handing one to the phone.

Sharing starts a second, tiny web server in the local network. It serves exactly one image under a random link for ten
minutes and stops afterwards. The app itself never listens on the network.
"""
import base64
import re
import secrets
import socket
import threading
import time
import urllib.parse
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MINUTES = 10
PNG = b"\x89PNG\r\n\x1a\n"
PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>%s</title>
<style>body{margin:0;background:#000;color:#f5f5f5;font:17px/1.45 -apple-system,system-ui,sans-serif;padding:20px;text-align:center}
img{width:100%%;max-width:420px;border-radius:16px;display:block;margin:0 auto 16px}p{color:#a0a0a0}b{color:#f5f5f5}
a{display:inline-block;background:#f5f5f5;color:#0a0a0a;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:999px}</style>
</head><body>%s</body></html>"""


class ShareError(Exception):
    pass


def decode_png(data):
    try:
        raw = base64.b64decode(str(data), validate=True)
    except ValueError:
        raw = b""
    if not raw.startswith(PNG):
        raise ShareError("This is not a PNG image.")
    return raw


def clean_name(name):
    return re.sub(r"[^\w ,.()+-]+", "", str(name or "")).strip(" .")[:80] or "Setwright"


def save_image(folder, name, data):
    """Saves a story image and never overwrites an existing one."""
    raw, folder, name, n = decode_png(data), Path(folder), clean_name(name), 2
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / (name + ".png")
    while target.exists():
        target, n = folder / ("%s (%d).png" % (name, n)), n + 1
    target.write_bytes(raw)
    return target


def local_address():
    """This PC's address in the local network. Nothing is sent, only the route is looked up."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            address = s.getsockname()[0]
        except OSError:
            address = "127.0.0.1"
    if address.startswith("127."):
        raise ShareError("No local network found. Is this PC connected to your Wi-Fi?")
    return address


class PhoneShare:
    def __init__(self):
        self.lock, self.items, self.server = threading.Lock(), {}, None

    def offer(self, name, data, port, host=None):
        raw, host = decode_png(data), host or local_address()
        token, until = secrets.token_urlsafe(18), time.time() + MINUTES * 60
        with self.lock:
            if self.server and self.server.server_address[0] != host:  # the network changed since
                self._stop()
            if not self.server:
                try:
                    self.server = _server(host, port, self)
                except OSError:
                    raise ShareError("Port %d is in use. Choose another one for phone sharing in the settings." % port)
                threading.Thread(target=self.server.serve_forever, daemon=True).start()
                threading.Thread(target=self._watch, args=(self.server,), daemon=True).start()
            self.items = {token: {"png": raw, "name": clean_name(name), "until": until}}
        return {"url": "http://%s:%d/s/%s" % (host, self.server.server_address[1], token), "until_ms": int(until * 1000), "minutes": MINUTES}

    def get(self, token):
        with self.lock:
            item = self.items.get(token)
            return item if item and item["until"] > time.time() else None

    def _stop(self):
        server, self.server = self.server, None
        if server:
            server.shutdown()
            server.server_close()

    def _watch(self, server):
        while True:
            time.sleep(5)
            with self.lock:
                if self.server is not server:
                    return
                self.items = {t: i for t, i in self.items.items() if i["until"] > time.time()}
                if not self.items:
                    self._stop()
                    return


def _server(host, port, share):
    class Handler(BaseHTTPRequestHandler):
        server_version, sys_version = "Setwright", ""
        timeout = 20

        def log_message(self, *args):
            pass

        def _send(self, status, kind, data, extra=()):
            self.send_response(status)
            for key, value in (("Content-Type", kind), ("Content-Length", str(len(data))), ("Cache-Control", "no-store"),
                               ("X-Content-Type-Options", "nosniff"), ("Referrer-Policy", "no-referrer")) + tuple(extra):
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            match = re.fullmatch(r"/s/([A-Za-z0-9_-]{20,64})(\.png)?", self.path.split("?")[0])
            item = match and share.get(match.group(1))
            if not item:
                page = PAGE % ("Link expired", "<p>This link is no longer valid. Create a new QR code in Setwright.</p>")
                return self._send(404, "text/html; charset=utf-8", page.encode())
            file = item["name"] + ".png"
            if match.group(2):
                return self._send(200, "image/png", item["png"], [("Content-Disposition", "inline; filename*=UTF-8''" + urllib.parse.quote(file))])
            image = "/s/%s.png" % match.group(1)
            body = ('<img src="%s" alt="Story image"><p>Press and hold the image to <b>save it to your photos</b>.</p>'
                    '<a href="%s" download="%s">Download</a>') % (image, image, escape(file))
            self._send(200, "text/html; charset=utf-8", (PAGE % ("Story image", body)).encode())

    class Server(ThreadingHTTPServer):
        allow_reuse_address, daemon_threads = False, True

    return Server((host, port), Handler)
