"""Training plans in an Excel file: every visible sheet is a plan, sheets starting with "_" are ignored.

One row per item. Columns are found by their header in English or German, in any order:
Type (Block, Exercise, Rest, Info) | Name | Target | Sets | Weight | Rest | Notes | Goal | Rule | Per side
"""
import datetime as dt
import json
import re
import shutil
from pathlib import Path

from setwright import text, xlsx
from setwright.files import is_locked, read_shared, write_atomic

HEADERS = {
    "type": ("type", "typ", "art"),
    "name": ("name", "exercise", "übung", "uebung"),
    "target": ("target", "reps", "soll", "wdh", "dauer"),
    "sets": ("sets", "sätze", "saetze", "satz"),
    "weight": ("weight", "load", "gewicht", "kg", "lb"),
    "rest": ("rest", "break", "pause"),
    "notes": ("note", "comment", "cue", "hinweis", "kommentar", "notiz"),
    "goal": ("goal", "ziel", "etappe"),
    "rule": ("rule", "progression", "regel"),
    "per_side": ("per side", "each side", "je seite"),
}
TITLES = {
    "en": {"type": "Type", "name": "Name", "target": "Target", "sets": "Sets", "weight": "Weight", "rest": "Rest (sec)",
           "notes": "Notes", "goal": "Goal", "rule": "Rule", "per_side": "Per side"},
    "de": {"type": "Typ", "name": "Name", "target": "Soll", "sets": "Sätze", "weight": "Gewicht", "rest": "Pause (Sek.)",
           "notes": "Hinweis", "goal": "Ziel", "rule": "Regel", "per_side": "Je Seite"},
}
TYPES = {"en": {"block": "Block", "exercise": "Exercise", "rest": "Rest", "info": "Info"},
         "de": {"block": "Block", "exercise": "Übung", "rest": "Pause", "info": "Info"}}
FIELDS = ("name", "target", "sets", "weight", "rest", "notes", "goal", "rule", "per_side")
WIDTHS = (11, 44, 16, 7, 10, 11, 70, 9, 60, 9)
KEEP_BACKUPS = 60


class PlanError(Exception):
    pass


class PlanConflict(PlanError):
    pass


def _as_text(value):
    if value is None:
        return ""
    return text.format_number(value) if isinstance(value, float) else str(value)


def _type_of(value, name):
    t = str(value or "").strip().lower()
    if not t:
        return "exercise" if name else None
    if t.startswith("b"):
        return "block"
    if t.startswith(("p", "rest")):
        return "rest"
    if t.startswith(("i", "n", "h", "r")):
        return "info"
    return "exercise"


def _columns(rows):
    """({field: column letters}, header row number, language). Without a header the default order applies."""
    for number, values in rows[:3]:
        found = {}
        for letters, value in values.items():
            title = str(value).strip().lower()
            for field, starts in HEADERS.items():
                if field not in found and title.startswith(starts):
                    found[field] = letters
                    break
        if "name" in found and len(found) > 1:
            language = "de" if any(str(v).strip().lower() in ("typ", "soll", "sätze", "gewicht", "hinweis") for v in values.values()) else "en"
            return found, number, language
    return dict(zip(HEADERS, "ABCDEFG")), 0, "en"


def _read_items(rows):
    columns, header, language = _columns(rows)
    items = []
    for number, values in rows:
        if number <= header:
            continue
        cell = {field: values.get(letters) for field, letters in columns.items()}
        kind = _type_of(cell.get("type"), _as_text(cell.get("name")))
        if kind is None:
            continue
        item = {"row": number, "type": kind}
        for field in FIELDS:
            item[field] = _as_text(cell.get(field))
        first = re.match(r"\s*(\d+)", item["sets"])
        item["sets"] = max(1, int(first.group(1))) if first else 1
        item["rest"] = text.parse_rest(cell.get("rest"))
        if kind == "rest" and not item["rest"]:
            item["rest"] = text.parse_rest(cell.get("target")) or text.parse_rest(item["name"])
        item["per_side"] = item["per_side"].strip().lower() not in ("", "0", "no", "nein", "-")
        items.append(item)
    return items, columns, header, language


SECONDS_PER_REP, REPS_TO_FAILURE, SECONDS_TO_SET_UP = 4, 15, 20  # rough values for the estimated duration


def estimated_seconds(plan):
    """How long a plan takes: the planned time of a block if it has one, otherwise estimated from sets, reps and rests."""
    total = 0
    for number, block in enumerate(plan["blocks"]):
        steps = [s for s in plan["steps"] if s["block"] == number]
        if not steps:
            continue
        planned = text.duration(block["target"])
        if planned:
            total += planned
            continue
        for s in steps:
            if s["type"] == "rest":
                total += s["rest"]
                continue
            values = text.numbers(s["target"])[:2]
            one = text.duration(s["target"]) or (s["value"] or 0 if s["unit"] == "sec" else
                                                 (sum(values) / len(values) if values else REPS_TO_FAILURE) * SECONDS_PER_REP)
            total += s["sets"] * one * (2 if s["per_side"] else 1) + (s["sets"] - 1) * s["rest"] + SECONDS_TO_SET_UP
    return round(total)


def training_view(name, items):
    """What the workout screen needs: blocks and a flat list of steps."""
    plan = {"name": name, "infos": [], "blocks": [], "steps": [], "items": items}
    tempos = {}
    for item in items:
        if item["type"] == "info":
            line = ": ".join(t for t in (item["name"], item["notes"]) if t)
            if line:
                plan["infos"].append(line)
            continue
        if item["type"] == "block":
            plan["blocks"].append({"name": item["name"] or "Block", "target": item["target"], "notes": item["notes"]})
            continue
        if not plan["blocks"]:
            plan["blocks"].append({"name": "Workout", "target": "", "notes": ""})
        step = {k: item[k] for k in ("type", "name", "target", "sets", "weight", "rest", "notes", "goal", "rule")}
        step["block"] = len(plan["blocks"]) - 1
        if item["type"] == "rest":
            step.update(name=item["name"] or "Rest", sets=1)
        else:
            step["unit"] = text.unit_of(item["name"], item["target"])
            step["value"] = text.target_value(item["target"])
            step["per_side"] = item["per_side"] or text.says_per_side(item["notes"])
            step["goal"] = text.goal_of(item)
            name = text.exercise_name(item["name"])
            step["tempo"] = text.tempo(item["notes"]) or (tempos.get(name) if text.same_as_other_set(item["notes"]) else None)
            tempos[name] = step["tempo"] or tempos.get(name)
            step["main"] = not text.is_side_block(plan["blocks"][-1]["name"])
        plan["steps"].append(step)
    plan["seconds"] = estimated_seconds(plan)
    return plan


def _open(path):
    try:
        return xlsx.Workbook(read_shared(path))
    except FileNotFoundError:
        raise PlanError("Plan file not found: %s" % path)
    except PermissionError:
        raise PlanError("The plan file is locked by another program: %s" % path)
    except xlsx.XlsxError as error:
        raise PlanError("%s (%s)" % (error, path))


def version(path):
    """Changes whenever the file changes; the editor uses it to notice edits made elsewhere."""
    stat = Path(path).stat()
    return "%d-%d" % (stat.st_mtime_ns, stat.st_size)


def load(path):
    book = _open(path)
    plans = []
    for name in book.sheet_names():
        if not name.startswith("_"):
            items, _, header, _ = _read_items(book.rows(name))
            if header:  # sheets without the plan titles are something else (charts, lists)
                plans.append(training_view(name, items))
    return plans


# ---------- writing ----------

def _check_name(name, others):
    name = re.sub(r"\s+", " ", str(name or "")).strip()
    if not name:
        raise PlanError("Please give the plan a name.")
    if len(name) > 31 or re.search(r"[\[\]:*?/\\]", name) or name[0] in "_'" or name[-1] == "'":
        raise PlanError("Plan names can have up to 31 characters, without [ ] : * ? / \\ and not starting with _ (rules of Excel sheets).")
    if name.lower() in (o.lower() for o in others):
        raise PlanError("There is already a plan named %s." % name)
    return name


def _clean(item):
    kind = item.get("type")
    if kind not in TYPES["en"]:
        raise PlanError("Unknown item type: %s" % kind)
    clean = {"type": kind, "row": item.get("row")}
    for field in ("name", "target", "weight", "notes", "goal", "rule"):
        clean[field] = str(item.get(field) or "").strip()
    try:
        clean["sets"] = min(99, max(1, int(item.get("sets") or 1)))
        clean["rest"] = min(3600, max(0, int(item.get("rest") or 0)))
    except (TypeError, ValueError):
        raise PlanError("Sets and rest have to be numbers.")
    clean["per_side"] = bool(item.get("per_side"))
    if kind == "exercise" and not clean["name"]:
        raise PlanError("Every exercise needs a name.")
    return clean


def _cell(field, value, kind):
    """The cell content for a field: numbers as numbers, defaults as empty cells."""
    if field == "sets":
        return value if kind == "exercise" else None
    if field == "rest":
        return value or None
    if field == "per_side":
        return "x" if value else None
    if field == "weight" and text.is_number(value):
        number = text.to_float(value)
        return int(number) if number.is_integer() else number
    return value or None


def _backup(path, folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    name, n = "%s %s" % (path.stem, dt.datetime.now().strftime("%Y-%m-%d %H%M%S")), 2
    target = folder / (name + path.suffix)
    while target.exists():  # two changes within a second
        target, n = folder / ("%s (%d)%s" % (name, n, path.suffix)), n + 1
    shutil.copyfile(path, target)  # with the time of now, the oldest backups are removed first
    for old in sorted(folder.glob("*" + path.suffix), key=lambda p: p.stat().st_mtime)[:-KEEP_BACKUPS]:
        old.unlink(missing_ok=True)
    return target


def _store(book, path, backups):
    if is_locked(path):
        raise PlanError("The plan file is open in Excel. Please close it there and save again.")
    try:
        backup = _backup(path, backups)
        write_atomic(path, book.to_bytes())
    except PermissionError:
        raise PlanError("The plan file could not be written, another program is using it. Nothing was changed.")
    return backup


def _write_sheet(book, sheet, items, fresh=False):
    """Writes the items into the sheet and returns the changes to exercises that were there before."""
    rows = book.rows(sheet)
    before, columns, header, language = _read_items(rows)
    known, content = {i["row"]: i for i in before}, dict(rows)
    taken = [xlsx.column_number(c) for values in content.values() for c in values] + [xlsx.column_number(c) for c in columns.values()]
    titles = {}
    if not header:  # a sheet without titles gets them, in the default order
        titles = {letters: TITLES[language][field] for field, letters in columns.items()}
    for field in FIELDS:  # columns the file does not have yet are added when they are needed
        if field not in columns and any(i[field] for i in items):
            taken.append(max(taken) + 1)
            columns[field] = xlsx.column_letters(taken[-1])
            titles[columns[field]] = TITLES[language][field]
    if "type" not in columns and any(i["type"] != "exercise" for i in items):  # without it every row would be an exercise
        taken.append(max(taken) + 1)
        columns["type"] = xlsx.column_letters(taken[-1])
        titles[columns["type"]] = TITLES[language]["type"]
    result = [xlsx.Row(n, dict(titles) if n == header else {}) for n in range(1, header + 1)] if header else [xlsx.Row(None, titles)]
    like = {}
    for item in before:
        like.setdefault(item["type"], item["row"])
    changes, used = [], set()
    # Rows that are neither items nor empty (a lone remark) stay behind the row they followed.
    remarks, anchor = {}, header
    for number, _ in rows:
        if number in known:
            anchor = number
        elif number > header:
            remarks.setdefault(anchor, []).append(number)
    if fresh:  # a copied sheet only lends its look
        remarks, known = {}, {}
    result += [xlsx.Row(n) for n in remarks.pop(header, [])]
    for item in items:
        old = known.get(item["row"]) if item["row"] not in used else None
        kind = item["type"]
        if old:
            used.add(old["row"])
            values = {columns[f]: _cell(f, item[f], kind) for f in FIELDS if f in columns and item[f] != old[f]}
            if kind != old["type"]:
                values[columns["type"]] = TYPES[language][kind]
            result.append(xlsx.Row(old["row"], values))
            if kind == "exercise" and old["type"] == "exercise":
                changes += [(old["name"], f, old[f], item[f]) for f in FIELDS if item[f] != old[f]]
            result += [xlsx.Row(n) for n in remarks.pop(old["row"], [])]
        else:
            values = {columns[f]: _cell(f, item[f], kind) for f in FIELDS if f in columns}
            if "type" in columns:
                values[columns["type"]] = TYPES[language][kind]
            result.append(xlsx.Row(None, values, like.get(kind) or like.get("exercise")))
    result += [xlsx.Row(n) for numbers in remarks.values() for n in numbers]
    book.write_rows(sheet, result)
    return changes


def save(path, backups, name, new_name, items, seen=None):
    """Creates (name is None) or changes a plan. Returns the list of changed exercise fields."""
    path = Path(path)
    if seen and version(path) != seen:
        raise PlanConflict("The plan file was changed in the meantime, for example in Excel. Please reload it and try again.")
    book = _open(path)
    names = book.sheet_names(hidden=True)
    items = [_clean(i) for i in items]
    if name is None:
        new_name = _check_name(new_name, names)
        plans = [n for n in book.sheet_names() if not n.startswith("_")]
        template = plans[-1] if plans else book.sheet_names()[-1]
        book.copy_sheet(template, new_name)
        if not _columns(book.rows(new_name))[1]:
            book.write_rows(new_name, [xlsx.Row(None, dict(zip("ABCDEFGHIJ", TITLES["en"].values())))])
        _write_sheet(book, new_name, items, fresh=True)
        changes = []
    else:
        if name not in names:
            raise PlanError("The plan %s is no longer in the file." % name)
        new_name = _check_name(new_name, [n for n in names if n != name])
        changes = _write_sheet(book, name, items)
        if new_name != name:
            book.rename_sheet(name, new_name)
    _store(book, path, backups)
    return changes


def delete(path, backups, name):
    book = _open(path)
    if len([n for n in book.sheet_names() if not n.startswith("_")]) < 2:
        raise PlanError("This is your last plan. Create another one before deleting it.")
    try:
        book.delete_sheet(name)
    except xlsx.XlsxError as error:
        raise PlanError(str(error))
    return _store(book, Path(path), backups)


def restore(path, backup, seen):
    """Brings back the file from before a deletion, unless it was changed since."""
    if version(path) != seen:
        raise PlanConflict("The plan file was changed in the meantime. The deleted plan is in the folder Backups: %s" % backup.name)
    if is_locked(path):
        raise PlanError("The plan file is open in Excel. Please close it there and try again.")
    write_atomic(path, read_shared(backup))


def apply_changes(path, backups, name, changes):
    """Applies [{exercise, field, new}] to every row with that exercise name."""
    plan = next((p for p in load(path) if p["name"] == name), None)
    if not plan:
        raise PlanError("The plan %s is no longer in the file." % name)
    for change in changes:
        rows = [i for i in plan["items"] if i["type"] == "exercise" and i["name"] == change["exercise"]]
        if not rows or change["field"] not in FIELDS or change["field"] in ("name", "per_side"):
            raise PlanError("Exercise not found in the plan: %s" % change["exercise"])
        for item in rows:
            item[change["field"]] = change["new"]
    return save(path, backups, name, name, plan["items"])


# ---------- the first plan file ----------

def create_starter(path):
    data = json.loads((Path(__file__).parent / "data" / "starter-plans.json").read_text(encoding="utf-8"))
    sheets = []
    for name, items in data["plans"].items():
        rows = [(xlsx.HEADER_STYLE, list(TITLES["en"].values()))]
        for item in items:
            clean = _clean(item)
            style = xlsx.BLOCK_STYLE if clean["type"] == "block" else xlsx.TEXT_STYLE
            rows.append((style, [TYPES["en"][clean["type"]]] + [_cell(f, clean[f], clean["type"]) for f in FIELDS]))
        sheets.append((name, WIDTHS, rows, list(TYPES["en"].values())))
    sheets.append(("_Guide", (120,), [(xlsx.TEXT_STYLE, [line]) for line in data["guide"]], None))
    write_atomic(path, xlsx.new_workbook(sheets))
