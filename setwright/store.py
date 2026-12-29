"""The training log: plain CSV files in the data folder, readable in Excel.

workouts.csv      one row per block and one row "Total" per workout, with the time spent
sets.csv          one row per exercise and workout, the sets as 10/8/5
journal.csv       pain right after and a day later, where, notes
plan-changes.csv  changed exercises, so goals are counted on the current step only
"""
import csv
import datetime as dt
import functools
import io
import re
import threading
from pathlib import Path

from setwright.files import is_locked, read_shared, write_atomic
from setwright.text import clean_sets, readable_sets

WORKOUTS = ["Date", "Start", "Plan", "Block", "Target", "Duration", "Seconds"]
SETS = ["Date", "Start", "Plan", "Block", "Exercise", "Weight", "Target", "Sets", "Unit", "PerSide"]
JOURNAL = ["Date", "Start", "Plan", "PainAfter", "Pain24h", "Where", "Notes"]
CHANGES = ["Time", "Plan", "Exercise", "Field", "Old", "New", "Reason"]
TOTAL = "Total"


class StoreError(Exception):
    pass


def clock(seconds):
    seconds = max(0, int(seconds))
    return "%d:%02d:%02d" % (seconds // 3600, seconds // 60 % 60, seconds % 60)


@functools.lru_cache(8192)
def parse_date(value):
    """ISO dates, and the German style Excel turns them into on a German Windows. None if unreadable."""
    s = str(value or "").strip()
    for pattern in ("%Y-%m-%d", "%d.%m.%Y", "%Y-%m-%d %H:%M:%S"):
        try:
            return dt.datetime.strptime(s, pattern).date()
        except ValueError:
            pass
    return None


def pain_value(value):
    try:
        n = int(value)
    except (TypeError, ValueError):
        return ""
    return str(n) if 0 <= n <= 10 else ""


class Table:
    """One CSV file. While Excel has it open, new rows wait in a file next to it and are merged later."""

    def __init__(self, path, columns):
        self.path, self.columns = Path(path), columns
        self.waiting = self.path.with_name(self.path.stem + ".waiting" + self.path.suffix)

    def stamp(self):
        return tuple(p.stat().st_mtime_ns if p.exists() else 0 for p in (self.path, self.waiting))

    def _parse(self, path):
        if not path.exists():
            return []
        try:
            data = read_shared(path)
        except PermissionError:
            raise StoreError("%s is locked by another program." % path.name)
        try:
            content = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            content = data.decode("cp1252", "replace")  # Excel's plain "CSV" format
        header = content.split("\n", 1)[0]
        delimiter = max(",;\t", key=header.count)
        rows = list(csv.reader(io.StringIO(content, newline=""), delimiter=delimiter))
        if not rows:
            return []
        index = {name.strip().lower(): i for i, name in enumerate(rows[0])}
        if any(name.lower() not in index for name in (self.columns[0], "Plan")):
            # Reading it as empty would overwrite it with the next workout.
            raise StoreError("%s is damaged or its first row was changed. Please repair it or restore an older version." % path.name)
        places = [index.get(c.lower()) for c in self.columns]
        return [{c: (row[i].strip() if i is not None and i < len(row) else "") for c, i in zip(self.columns, places)}
                for row in rows[1:] if any(cell.strip() for cell in row)]

    def read(self):
        return self._parse(self.path) + self._parse(self.waiting)

    def read_if_possible(self):
        """For saving a workout: that has to work even if the file itself is unreadable, new rows then wait."""
        try:
            return self.read()
        except StoreError:
            try:
                return self._parse(self.waiting)
            except StoreError:
                return []

    def _save(self, path, rows):
        out = io.StringIO(newline="")
        writer = csv.DictWriter(out, self.columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
        try:
            write_atomic(path, out.getvalue().encode("utf-8-sig"))
        except PermissionError:
            raise StoreError("%s is open in another program. Please close it and try again." % path.name)

    def _waiting_locked(self):
        return self.waiting.exists() and is_locked(self.waiting)

    def check(self):
        """Raises an error if the table cannot be changed right now."""
        self.read()
        if self._waiting_locked() or self.path.exists() and is_locked(self.path):
            raise StoreError("%s is open in another program. Please close it and try again." % self.path.name)

    def write(self, rows):
        if self._waiting_locked():  # its rows would be merged, but stay there and count twice
            raise StoreError("%s is open in another program. Please close it and try again." % self.waiting.name)
        self._save(self.path, rows)
        self.waiting.unlink(missing_ok=True)

    def add(self, rows):
        if not rows:
            return
        try:
            if self._waiting_locked():
                self._save(self.path, self._parse(self.path) + rows)
            else:
                self.write(self.read() + rows)
        except StoreError:
            self._save(self.waiting, self._parse(self.waiting) + rows)


class Store:
    def __init__(self, folder):
        self.lock = threading.RLock()
        self._deleted = None  # (key, [(table, place, row)]) of the workout deleted last
        self._added = {}  # {key of a workout: its exact start}, for the workouts saved since the program started
        self.use(folder)

    def use(self, folder):
        """Also for another folder while the program is running. Whoever changes it has to hold the lock."""
        self.folder = Path(folder)
        self.workouts = Table(self.folder / "workouts.csv", WORKOUTS)
        self.sets = Table(self.folder / "sets.csv", SETS)
        self.journal = Table(self.folder / "journal.csv", JOURNAL)
        self.changes = Table(self.folder / "plan-changes.csv", CHANGES)
        self.backups = self.folder / "Backups"
        self._deleted = None

    # ---------- workouts ----------

    @staticmethod
    def _key(row):
        date = parse_date(row["Date"])
        return (date.isoformat() if date else row["Date"], row["Start"], row["Plan"])

    def add_workout(self, data):
        """Saves a finished workout: {plan, start_ms, total, blocks, sets, pain, where, notes}."""
        start = dt.datetime.fromtimestamp(float(data["start_ms"]) / 1000)
        plan = str(data["plan"])
        total = int(round(float(data["total"])))
        with self.lock:
            totals = {self._key(r) for r in self.workouts.read_if_possible() if r["Block"] == TOTAL}
            while True:
                base = {"Date": start.strftime("%Y-%m-%d"), "Start": start.strftime("%H:%M"), "Plan": plan}
                key = tuple(base.values())
                if key not in totals:
                    return self._add_workout(base, key, total, data)
                if self._added.get(key, data["start_ms"]) == data["start_ms"]:  # sent twice after a lost answer
                    return dict(base, sets=len(data.get("sets") or []), repeated=True)
                start += dt.timedelta(minutes=1)  # another workout, started in the same minute

    def _add_workout(self, base, key, total, data):
        blocks = [dict(base, Block=str(b["name"]) + (" (block)" if b["name"] == TOTAL else ""), Target=str(b.get("target") or ""),
                       Duration=clock(b["seconds"]), Seconds=int(round(float(b["seconds"])))) for b in data.get("blocks") or []]
        blocks.append(dict(base, Block=TOTAL, Target="", Duration=clock(total), Seconds=total))
        sets = [self._set_row(base, s) for s in data.get("sets") or [] if re.search(r"\d", str(s.get("sets") or ""))]
        journal = [dict(base, PainAfter=pain_value(data.get("pain")), Pain24h="-" if data.get("late") is True else "",
                        Where=str(data.get("where") or "").strip(), Notes=str(data.get("notes") or "").strip())]
        # The total row comes last, so a workout is only complete once everything else is on disk. What an earlier,
        # interrupted attempt has already stored is not added again.
        for table, rows in ((self.sets, sets), (self.journal, journal)):
            if not any(self._key(r) == key for r in table.read_if_possible()):
                table.add(rows)
        self.workouts.add(blocks)
        self._added[key] = data["start_ms"]
        return dict(base, sets=len(sets), repeated=False)

    @staticmethod
    def _set_row(base, s):
        return dict(base, Block=str(s.get("block") or ""), Exercise=str(s["name"]), Weight=str(s.get("weight") or ""),
                    Target=str(s.get("target") or ""), Sets=clean_sets(s["sets"]),
                    Unit="sec" if s.get("unit") == "sec" else "reps", PerSide="1" if s.get("per_side") else "")

    def list_workouts(self):
        """All workouts with their total time, newest first."""
        with self.lock:
            totals = [r for r in self.workouts.read() if r["Block"] == TOTAL and parse_date(r["Date"])]
        found = [{"date": self._key(r)[0], "start": r["Start"], "plan": r["Plan"], "seconds": _seconds(r)} for r in totals]
        return sorted(found, key=lambda w: (w["date"], w["start"]), reverse=True)

    def workout(self, date, start, plan):
        key = (date, start, plan)
        with self.lock:
            blocks = [r for r in self.workouts.read() if self._key(r) == key]
            sets = [r for r in self.sets.read() if self._key(r) == key]
            journal = next((r for r in self.journal.read() if self._key(r) == key), None)
        total = next((r for r in blocks if r["Block"] == TOTAL), None)
        if not total:
            raise StoreError("This workout is no longer in the log.")
        return {"date": date, "start": start, "plan": plan, "total": _seconds(total),
                "blocks": [{"name": r["Block"], "seconds": _seconds(r)} for r in blocks if r["Block"] != TOTAL],
                "sets": [{"block": r["Block"], "name": r["Exercise"], "weight": r["Weight"], "target": r["Target"],
                          "sets": r["Sets"], "unit": r["Unit"], "per_side": r["PerSide"] == "1"} for r in sets],
                "journal": _journal_json(journal) if journal else None}

    def last_workout(self):
        newest = self.list_workouts()
        return self.workout(newest[0]["date"], newest[0]["start"], newest[0]["plan"]) if newest else None

    def update_workout(self, date, start, plan, sets, journal):
        """Corrects the sets (same order as delivered) and the journal of a workout. Empty sets remove an exercise."""
        key = (date, start, plan)
        for typed in sets:
            if not readable_sets(typed):  # an exercise must not disappear because of a typing mistake
                raise StoreError("Setwright cannot read “%s”. Please enter one number per set, for example 12/10/8." % str(typed).strip()[:40])
        with self.lock:
            rows, i, kept = self.sets.read(), 0, []
            if sum(self._key(r) == key for r in rows) != len(sets):
                raise StoreError("The log was changed in the meantime. Please open the workout again.")
            for row in rows:
                if self._key(row) == key:
                    row["Sets"] = clean_sets(sets[i])
                    i += 1
                    if not re.search(r"\d", row["Sets"]):
                        continue
                kept.append(row)
            entries = self.journal.read()
            entry = next((r for r in entries if self._key(r) == key), None)
            if journal is not None:
                if entry is None:
                    entry = dict(zip(JOURNAL, key + ("", "", "", "")))
                    entries.append(entry)
                entry.update(PainAfter=pain_value(journal.get("pain")), Pain24h=pain_value(journal.get("pain_24h")) or ("-" if entry["Pain24h"] == "-" else ""),
                             Where=str(journal.get("where") or "").strip(), Notes=str(journal.get("notes") or "").strip())
                self.journal.write(entries)
            self.sets.write(kept)

    def delete_workout(self, date, start, plan):
        key = (date, start, plan)
        with self.lock:
            self._backup()
            gone = []
            # The workout itself goes last: if a file is in use, it is still listed and can be deleted again.
            for table in (self.sets, self.journal, self.workouts):
                rows = table.read()
                kept = [r for r in rows if self._key(r) != key]
                if len(kept) != len(rows):
                    table.write(kept)
                    gone += [(table, i, r) for i, r in enumerate(rows) if self._key(r) == key]
            self._deleted = key, gone

    def restore_workout(self, date, start, plan):
        """Brings back the workout that was deleted last, to where it was."""
        key = (date, start, plan)
        with self.lock:
            if not self._deleted or self._deleted[0] != key:
                raise StoreError("This workout can no longer be brought back here. A copy is in the folder Backups.")
            for table in (self.sets, self.journal, self.workouts):
                rows, back = table.read(), [(i, r) for t, i, r in self._deleted[1] if t is table]
                if not back or any(self._key(r) == key for r in rows):
                    continue
                for i, row in back:
                    rows.insert(i, row)
                table.write(rows)
            self._deleted = None

    def _backup(self):
        folder = self.backups / ("log " + dt.datetime.now().strftime("%Y-%m-%d %H%M%S"))
        folder.mkdir(parents=True, exist_ok=True)
        for table in (self.workouts, self.sets, self.journal):
            for path in (table.path, table.waiting):
                if path.exists():
                    (folder / path.name).write_bytes(read_shared(path))

    # ---------- journal ----------

    def journal_overview(self, now=None):
        """The latest entries, and the newest workout whose pain a day later is still unknown (12 h to 7 days old)."""
        now = now or dt.datetime.now()
        with self.lock:
            entries = sorted(self.journal.read(), key=self._key)
        due = None
        for r in entries:
            date = parse_date(r["Date"])
            try:
                when = dt.datetime.combine(date, dt.datetime.strptime(r["Start"], "%H:%M").time())
            except (TypeError, ValueError):
                continue
            if not r["Pain24h"] and dt.timedelta(hours=12) <= now - when <= dt.timedelta(days=7):
                due = r
        return {"entries": [_journal_json(r) for r in entries[-40:][::-1]], "due": _journal_json(due) if due else None}

    def set_pain_24h(self, date, start, plan, value):
        with self.lock:
            entries = self.journal.read()
            entry = next((r for r in entries if self._key(r) == (date, start, plan)), None)
            if not entry:
                raise StoreError("This workout is not in the journal.")
            entry["Pain24h"] = pain_value(value) or "-"
            self.journal.write(entries)

    # ---------- plan changes ----------

    def add_changes(self, plan, changes, reason=""):
        now = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with self.lock:
            self.changes.add([dict(zip(CHANGES, (now, plan, name, field, str(old), str(new), reason))) for name, field, old, new in changes])

    def check_rename(self):
        """Raises an error if a file is in use: plan and log would no longer fit together."""
        with self.lock:
            for table in (self.sets, self.workouts, self.journal, self.changes):
                table.check()

    def rename_plan(self, old, new):
        """Plans are matched by name: after a rename the recent workouts have to follow."""
        with self.lock:
            for table in (self.sets, self.workouts, self.journal, self.changes):
                rows = table.read()
                if any(r["Plan"] == old for r in rows):
                    for r in rows:
                        if r["Plan"] == old:
                            r["Plan"] = new
                    table.write(rows)

    def last_steps(self):
        """{(plan, exercise): time of the last change that makes the exercise harder or easier}.

        New notes only count when the coach suggested them, such as a slower tempo. By hand they are mostly corrections.
        """
        latest = {}
        with self.lock:
            rows = self.changes.read()
        for r in rows:
            if r["Field"] not in ("target", "sets", "weight", "goal", "name") and not (r["Field"] == "notes" and r["Reason"]):
                continue
            try:
                when = dt.datetime.strptime(r["Time"], "%Y-%m-%d %H:%M:%S")
            except ValueError:
                continue
            for name in {r["Exercise"], r["New"] if r["Field"] == "name" else r["Exercise"]}:
                key = (r["Plan"], name)
                latest[key] = max(when, latest.get(key, when))
        return latest


def _seconds(row):
    try:
        return int(float(row["Seconds"]))
    except ValueError:
        return 0


def _journal_json(r):
    date = parse_date(r["Date"])
    return {"date": date.isoformat() if date else r["Date"], "start": r["Start"], "plan": r["Plan"], "pain": r["PainAfter"],
            "pain_24h": r["Pain24h"], "where": r["Where"], "notes": r["Notes"]}
