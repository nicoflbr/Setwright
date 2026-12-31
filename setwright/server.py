"""The local web server behind the app window. It listens on 127.0.0.1 only."""
import datetime as dt
import json
import mimetypes
import os
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from setwright import __version__, coach, compare, exercises, location, phone, pickers, plans, recap, share, stats, updates
from setwright.files import explain, read_shared
from setwright import settings
from setwright.settings import Settings
from setwright.store import Store, StoreError

WEB = Path(__file__).parent / "web"
DATA = Path(__file__).parent / "data"
MAX_BODY = 40 * 1024 * 1024
EXPECTED = (plans.PlanError, StoreError, coach.CoachError, share.ShareError, location.LocationError, pickers.PickError, updates.UpdateError, ValueError)
POLICY = ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; "
          "manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")


def _lists(value):
    """{name: [texts]} of a file the user edits by hand. Whatever does not fit is left out."""
    if not isinstance(value, dict):
        return {}
    return {name: [t for t in texts if isinstance(t, str)] for name, texts in value.items() if isinstance(texts, list)}


class Api:
    """All functions of the app, independent of HTTP."""

    def __init__(self, folder, fixed=False):
        self.fixed = fixed  # the folder was given at the start and is not up to the settings
        self.folder = Path(folder)
        self.folder.mkdir(parents=True, exist_ok=True)
        self.settings = Settings(self.folder)
        self.store = Store(self.folder)
        self.image_share = share.PhoneShare()
        self.phone = phone.PhoneLink(self.folder, lambda: self.settings["phone_port"])
        self.lock = threading.RLock()
        self.last_ping = time.time()
        self.quit = threading.Event()
        self._cache = {}
        self._deleted_plan = None  # (backup, version of the plan file after the deletion)
        self.updater = updates.Updater()
        self.updater.installed = self.updater.installed and not fixed
        self.restart = False  # start again after an update
        if not self.settings["plan_file"] and not self.settings.plan_file.exists():
            plans.create_starter(self.settings.plan_file)

    # ---------- reading ----------

    def _json_file(self, name):
        """A file of the data folder if the user made one, otherwise the one that comes with the app."""
        own = self.folder / name
        for path in (own, DATA / name):
            try:
                found = json.loads(read_shared(path).decode("utf-8-sig"))
                if isinstance(found, dict):
                    return found
            except FileNotFoundError:
                continue
            except (OSError, ValueError):
                if path == own:
                    continue
                raise
        return {}

    def exercises(self):
        own = self.folder / "progressions.json"
        stamp = (self.store.sets.stamp(), own.stat().st_mtime_ns if own.exists() else 0)
        with self.lock:
            if self._cache.get("stamp") != stamp:
                rows = self.store.sets.read()
                config = self._json_file("progressions.json")
                entries, progressions = exercises.read_entries(rows), _lists(config.get("progressions"))
                data = exercises.analyse(entries, progressions, _lists(config.get("totals")))
                self._cache = {"stamp": stamp, "rows": rows, "entries": entries, "progressions": progressions, "data": data}
            return self._cache["data"]

    def compare(self, start, end):
        start, end = compare.parse_day(start), compare.parse_day(end) or dt.date.min
        with self.lock:
            self.exercises()
            entries, progressions = self._cache["entries"], self._cache["progressions"]
        return compare.compare(entries, stats.list_totals(self.store.workouts.read()), progressions, start, end)

    def recap(self, year):
        if year and not (year.isdecimal() and len(year) == 4):
            raise ValueError("Please choose a valid year.")
        with self.lock:
            self.exercises()
            entries, progressions = self._cache["entries"], self._cache["progressions"]
        totals = _lists(self._json_file("progressions.json").get("totals"))
        return recap.recap(entries, stats.list_totals(self.store.workouts.read()), progressions, totals, int(year) if year else None)

    def plan_version(self):
        try:
            return plans.version(self.settings.plan_file)
        except OSError:
            return None

    def _plans(self):
        found = plans.load(self.settings.plan_file)
        data = self.exercises()
        return exercises.add_history(found, data, self._cache["rows"], self.store.last_steps())

    def state(self):
        path = self.settings.plan_file
        result = {"version": __version__, "settings": self.settings.values, "plan_file": str(path), "data_folder": str(self.folder), "data_folder_fixed": self.fixed,
                  "image_folder": str(self.settings.image_folder), "coach_ready": bool(self.settings["coach"] and coach.find_claude()),
                  "glossary": self._json_file("glossary.json"), "plans": [], "phone": self.phone.status(), "plan_version": self.plan_version(), "plan_error": None,
                  "update": self.updater.status(), "first_start": not self.settings.file.exists() and not self.store.workouts.path.exists()}
        try:
            result["plans"] = self._plans()
        except StoreError as error:  # training has to work without the log, too
            result["plan_error"] = str(error)
            try:
                result["plans"] = plans.load(self.settings.plan_file)
            except EXPECTED as other:
                result["plan_error"] = str(other)
        except EXPECTED as error:
            result["plan_error"] = str(error)
        try:
            result["journal"] = self.store.journal_overview()
        except StoreError as error:
            result["journal"], result["plan_error"] = {"entries": [], "due": None}, result["plan_error"] or str(error)
        return result

    def get(self, path, query):
        if path == "/api/ping":
            self.last_ping = time.time()
            return {"app": "setwright", "version": __version__, "plan_version": self.plan_version(), "update": self.updater.status()}
        if path == "/api/state":
            return self.state()
        if path == "/api/stats":
            return stats.time_stats(self.store.workouts.read())
        if path == "/api/exercises":
            return self.exercises()
        if path == "/api/compare":
            return self.compare(*(query.get(k, [d])[0] for k, d in (("from", "first"), ("to", "today"))))
        if path == "/api/recap":
            return self.recap(query.get("year", [""])[0])
        if path == "/api/workouts":
            return self.store.list_workouts()
        if path == "/api/workout":
            return self.store.workout(*(query.get(k, [""])[0] for k in ("date", "start", "plan")))
        if path == "/api/last-workout":
            return self.store.last_workout()
        return None

    # ---------- changing ----------

    def post(self, path, d):
        action = {
            "/api/workout": lambda: self.store.add_workout(d),
            "/api/workout/update": lambda: self.store.update_workout(d["date"], d["start"], d["plan"], d["sets"], d.get("journal")),
            "/api/workout/delete": lambda: self.store.delete_workout(d["date"], d["start"], d["plan"]),
            "/api/workout/restore": lambda: self.store.restore_workout(d["date"], d["start"], d["plan"]),
            "/api/pain": lambda: self.store.set_pain_24h(d["date"], d["start"], d["plan"], d.get("value")),
            "/api/plan/save": lambda: self.save_plan(d),
            "/api/plan/delete": lambda: self.delete_plan(d),
            "/api/plan/restore": self.restore_plan,
            "/api/coach": lambda: self.ask_coach(d),
            "/api/coach/apply": lambda: self.apply_coach(d),
            "/api/image/save": lambda: {"file": str(share.save_image(self.settings.image_folder, d.get("name"), d.get("png")))},
            "/api/image/share": lambda: self.image_share.offer(d.get("name"), d.get("png"), self.settings["share_port"]),
            "/api/settings": lambda: self.settings.update(d),
            "/api/data-folder": lambda: self.move_data(d["folder"], d.get("use_existing") is True),
            "/api/pick": lambda: self.pick(d.get("what")),
            "/api/update/check": self.updater.check,
            "/api/update/install": self.update_now,
            "/api/open": lambda: self.open(d.get("what")),
            "/api/phone": lambda: self.phone.status(),
            "/api/phone/switch": lambda: self.phone.switch(d["on"], d.get("new_key") is True),
            "/api/phone/show": lambda: self.phone.show(d["client"], d["state"]),
            "/api/phone/image": lambda: self.phone.offer_image(d["png"]),
            "/api/phone/commands": lambda: self.phone_commands(d),
            "/api/quit": self.quit.set,
        }.get(path)
        if not action:
            return None
        return action() or {}

    def phone_commands(self, d):
        self.last_ping = time.time()
        return self.phone.fetch(d["client"], d.get("connected") is True)

    def save_plan(self, d):
        name, new_name = d.get("name"), d["new_name"]
        with self.lock:
            if name and name != " ".join(str(new_name).split()):
                self.store.check_rename()
            changes = plans.save(self.settings.plan_file, self.store.backups, name, new_name, d["items"], d.get("seen"))
            new_name = " ".join(str(new_name).split())
            if name and name != new_name:
                self.store.rename_plan(name, new_name)
            self.store.add_changes(new_name, changes)
        return {"name": new_name}

    def delete_plan(self, d):
        with self.lock:
            if d.get("seen") and plans.version(self.settings.plan_file) != d["seen"]:
                raise plans.PlanConflict("The plan file was changed in the meantime. Please reload it and try again.")
            backup = plans.delete(self.settings.plan_file, self.store.backups, d["name"])
            self._deleted_plan = backup, plans.version(self.settings.plan_file)

    def restore_plan(self):
        with self.lock:
            if not self._deleted_plan:
                raise plans.PlanError("There is nothing to bring back. Older versions are in the folder Backups.")
            plans.restore(self.settings.plan_file, *self._deleted_plan)
            self._deleted_plan = None

    def pick(self, what):
        """Lets the user choose a file or folder in the usual Windows window."""
        title, folder, start = {
            "plan_file": ("Choose your plan file", False, self.settings.plan_file.parent),
            "image_folder": ("Choose the folder for story images", True, self.settings.image_folder),
            "folder": ("Choose the data folder", True, self.folder)}[what]
        return {"path": pickers.choose(title, folder, start)}

    def update_now(self):
        """Loads the new version, then the program ends, is replaced and starts again."""
        if not self.updater.installed:
            raise updates.UpdateError("This copy was not installed with the setup. Please download the new version yourself.")
        status = self.updater.prepare()
        self.restart = True
        self.quit.set()
        return status

    def ask_coach(self, d):
        if not self.settings["coach"]:
            raise coach.CoachError("The coach is switched off in the settings.")
        plan = next((p for p in self._plans() if p["name"] == d["plan"]), None)
        if not plan:
            raise plans.PlanError("The plan %s is no longer in the file." % d["plan"])
        prompt = coach.build_prompt(plan, self.store.journal_overview()["entries"], [str(x) for x in d.get("reached") or []],
                                    self.settings["coach_profile"], self.settings["weight_unit"], self.settings["pain_limit"])
        return coach.ask(plan, prompt)

    def apply_coach(self, d):
        with self.lock:
            changes = plans.apply_changes(self.settings.plan_file, self.store.backups, d["plan"], d["changes"])
            self.store.add_changes(d["plan"], changes, "Coach")
        return {"count": len(d["changes"])}

    def move_data(self, wanted, use_existing=False):
        """Copies the data to another folder and goes on there, or uses the data that is there already."""
        if self.fixed:
            raise location.LocationError("The data folder was set with --data when Setwright was started.")
        with self.lock, self.store.lock:
            old = self.folder
            new = location.target_for(wanted, old)
            if new == old:
                return {"folder": str(new), "copied": 0}
            if location.has_data(new) and not use_existing:
                return {"folder": str(new), "exists": True}
            count = 0
            if not location.has_data(new):
                plan = self.settings.plan_file
                inside = old in plan.parents and plan.is_file()
                self.settings.update({})  # the file has to exist, it marks the folder
                count = location.copy(old, new, [plan] if inside else [])
                if inside and self.settings["plan_file"].strip():
                    settings.Settings(new).update({"plan_file": str(new / plan.relative_to(old))})
            location.remember(new)
            port = self.settings.app_port
            self.folder, self.settings, self._cache, self._deleted_plan = new, settings.Settings(new), {}, None
            self.settings.app_port = port
            self.store.use(new)
            self.phone.move(new)
            if not self.settings["plan_file"] and not self.settings.plan_file.exists():
                plans.create_starter(self.settings.plan_file)
        if count:
            location.leave_note(old, new)
        return {"folder": str(new), "copied": count, "old": str(old)}

    def open(self, what):
        if what == "releases":
            return webbrowser.open(updates.PAGE) and None
        if what == "progressions" and not (self.folder / "progressions.json").exists():
            (self.folder / "progressions.json").write_bytes((DATA / "progressions.json").read_bytes())
        target = {"plans": self.settings.plan_file, "data": self.folder, "images": self.settings.image_folder,
                  "progressions": self.folder / "progressions.json"}.get(what)
        if not target:
            raise ValueError("Unknown target.")
        if what == "images":
            target.mkdir(parents=True, exist_ok=True)
        try:
            os.startfile(target)
        except OSError:
            if what != "progressions":
                raise ValueError("Windows could not open %s." % target)
            os.startfile(self.folder)


def make_handler(api, port_of):
    class Handler(BaseHTTPRequestHandler):
        server_version, sys_version = "Setwright", ""
        protocol_version = "HTTP/1.1"
        timeout = 60

        def log_message(self, *args):
            pass

        def _send(self, status, kind, data):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", POLICY)
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)

        def _json(self, value, status=200):
            self._send(status, "application/json; charset=utf-8", json.dumps(value, ensure_ascii=False).encode("utf-8"))

        def _is_local(self):
            """Keeps other web pages out: the address has to be ours, and so has the page that asks."""
            allowed = ["%s:%d" % (host, port_of()) for host in ("127.0.0.1", "localhost")]
            origin = self.headers.get("Origin")
            return self.headers.get("Host") in allowed and (origin is None or origin in ["http://" + a for a in allowed])

        def _answer(self, work):
            try:
                result = work()
            except EXPECTED as error:
                return self._json({"error": str(error)}, 400)
            except (KeyError, TypeError) as error:
                return self._json({"error": "Incomplete request: %s" % error}, 400)
            except OSError as error:
                return self._json({"error": explain(error)}, 500)
            except Exception as error:
                return self._json({"error": "Unexpected error: %r" % error}, 500)
            self._json({"error": "Not found"}, 404) if result is None else self._json(result)

        def do_GET(self):
            if not self._is_local():
                self.close_connection = True
                return self._json({"error": "Forbidden"}, 403)
            url = urlsplit(self.path)
            if url.path.startswith("/api/"):
                if url.path == "/api/last-workout":
                    return self._answer(lambda: {"workout": api.get(url.path, {})})
                return self._answer(lambda: api.get(url.path, parse_qs(url.query)))
            file = (WEB / (url.path.lstrip("/") or "index.html")).resolve()
            if WEB.resolve() not in file.parents or not file.is_file():
                return self._json({"error": "Not found"}, 404)
            kind = {".js": "text/javascript", ".webmanifest": "application/manifest+json"}.get(file.suffix) or mimetypes.guess_type(file.name)[0]
            text = kind and (kind.startswith("text/") or kind.endswith("json"))
            self._send(200, (kind or "application/octet-stream") + ("; charset=utf-8" if text else ""), file.read_bytes())

        def do_POST(self):
            # The extra header cannot be sent by other web pages without our consent.
            size = self.headers.get("Content-Length") or ""
            if not self._is_local() or self.headers.get("X-Setwright") != "1" or not size.isdigit() or int(size) > MAX_BODY:
                self.close_connection = True
                return self._json({"error": "Forbidden"}, 403)
            body = self.rfile.read(int(size))

            def work():
                data = json.loads(body.decode("utf-8") or "{}")
                if not isinstance(data, dict):
                    raise ValueError("Unexpected request.")
                return api.post(urlsplit(self.path).path, data)

            self._answer(work)

    return Handler


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows two copies could otherwise share the port unnoticed
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # a closed window drops its open question
            super().handle_error(request, client_address)


def start(api, port):
    server = LocalServer(("127.0.0.1", port), make_handler(api, lambda: server.server_address[1]))
    api.settings.app_port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
