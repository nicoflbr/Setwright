"""Small parsers for what people type into plans and logs. English and German spellings are understood."""
import re

NUMBER = r"\d+(?:[.,]\d+)?"
_PLAIN_NUMBER = re.compile(r"^\s*%s\s*$" % NUMBER)
_SECONDS = re.compile(r"\bs\b|sec|sek|\d\s*s\b", re.I)
_MINUTES = re.compile(r"\bmin", re.I)
_TIMED_NAME = re.compile(r"\bhold\b|l-sit(?! to)|plank\b|lever\b|dead hang|wall sit", re.I)
_PER_SIDE = re.compile(r"\b(?:each|per) (?:side|leg|arm)\b|\bje (?:seite|bein|arm)\b", re.I)
_SET_SUFFIX = re.compile(r"\s*\((?:set|satz) \d+\)\s*$", re.I)
_SET_IN_BRACKETS = re.compile(r",\s*(?:set|satz) \d+\)\s*$", re.I)


def to_float(text):
    return float(str(text).replace(",", "."))


def format_number(value):
    """12.0 -> "12", 7.5 -> "7.5"."""
    return "%d" % value if float(value).is_integer() else ("%.2f" % value).rstrip("0").rstrip(".")


def is_number(text):
    return bool(_PLAIN_NUMBER.match(str(text or "")))


def numbers(text):
    return [to_float(n) for n in re.findall(NUMBER, str(text or ""))]


def parse_sets(text):
    """"10/8/5" -> [10, 8, 5]. Skipped sets ("10/-/8") and zeros are left out."""
    values = []
    for part in str(text or "").split("/"):
        if is_number(part):
            values.append(to_float(part))
    return [v for v in values if v > 0]


def clean_sets(text):
    """Sets as they are stored, "10/8.5/5". Understands "10, 8, 5", "10 8 5", "12 reps", "3x12", "1:30" and "2 min", too.
    The same rules as cleanSets in results.js.
    """
    s = re.sub(r"[–—]", "-", str(text or "")).strip()
    s = re.sub(r"(\d+):([0-5]\d)(?!\d)", lambda m: str(int(m.group(1)) * 60 + int(m.group(2))), s)
    s = re.sub(r"(%s)\s*min(?:utes?|uten?)?\b\.?" % NUMBER, lambda m: format_number(to_float(m.group(1)) * 60), s, flags=re.I)
    s = re.sub(r"(?<=\d)\s*(?:reps?|wdh|sec(?:onds?)?|sek(?:unden)?|s)\b\.?", "", s, flags=re.I)
    s = re.sub(r"(?<=\d)\s*[x×](?!\s*\d)", "", s, flags=re.I)
    times = re.fullmatch(r"(\d{1,2})\s*[x×]\s*(%s)" % NUMBER, s, re.I)
    if times and 1 <= int(times.group(1)) <= 20:
        s = "/".join([times.group(2).replace(",", ".")] * int(times.group(1)))
    parts = []
    for part in re.split(r"\s*[/;]\s*|,\s+|(?<=\d)\s+(?=\d)", s):
        parts += part.split(",") if part.count(",") > 1 else [part.replace(",", ".")]
    return "/".join(re.sub(r"\s+", "", p) for p in parts).strip("/")


def readable_sets(text):
    """Whether every set is a number, or a dash for a skipped one."""
    cleaned = clean_sets(text)
    return not cleaned or all(re.fullmatch(r"-|\d+(?:\.\d+)?", p) for p in cleaned.split("/"))


def parse_weight(text):
    """Weight as a number, or None for bodyweight and labels such as "Band". "10 + 5" adds up."""
    s = re.sub(r"\s*(?:kg|lbs?)\b", "", str(text or ""), flags=re.I).strip()
    if not s or not re.fullmatch(r"%s(?:\s*\+\s*%s)*" % (NUMBER, NUMBER), s):
        return None
    return sum(numbers(s)) or None


def parse_rest(value):
    """Rest in seconds. Understands 120, "2 min", "1:30" and Excel's habit of turning 1:30 into a time of day."""
    if value in (None, ""):
        return 0
    if isinstance(value, float):
        return int(round(value * 1440)) if 0 < value < 1 else int(round(value))
    s = str(value).strip().lower()
    clock = re.match(r"^(\d+):(\d{1,2})$", s)
    if clock:
        return int(clock.group(1)) * 60 + int(clock.group(2))
    found = re.search(r"(%s)\s*(m\b|min)?" % NUMBER, s)
    if not found:
        return 0
    seconds = to_float(found.group(1)) * (60 if found.group(2) else 1)
    return int(round(seconds))


def unit_of(name, target):
    """"sec" for timed exercises, otherwise "reps"."""
    target = str(target or "")
    if _SECONDS.search(target) or _MINUTES.search(target):
        return "sec"
    if re.search(r"rep|wdh", target, re.I):
        return "reps"
    return "sec" if _TIMED_NAME.search(name or "") else "reps"


def _factor(target):
    return 60 if _MINUTES.search(target) and not _SECONDS.search(target) else 1


def target_value(target):
    """The first number of the target, minutes as seconds: "8 to 12" -> 8, "2 min" -> 120."""
    values = numbers(target)
    return values[0] * _factor(str(target)) if values else None


def duration(target):
    """A planned time such as "~14 min" or "10 to 12 min" in seconds, 0 if there is none. Ranges count as their middle."""
    target = str(target or "")
    if not (_MINUTES.search(target) or _SECONDS.search(target)):
        return 0
    values = numbers(target)[:2]
    return sum(values) / len(values) * _factor(target) if values else 0


def says_per_side(notes):
    return bool(_PER_SIDE.search(str(notes or "")))


_CLAUSE = re.compile(r"[,;.+]|\b(?:and|then|und|dann)\b", re.I)
_CLAUSE_SECONDS = re.compile(r"(\d{1,2})\s*(?:s|sec|secs|seconds?|sek|sekunden?)\b", re.I)
_PHASES = (("top", r"\b(?:oben|top)\b"), ("down", r"\b(?:runter|herunter|absenken|ablassen|down|lower\w*|eccentric)\b"),
           ("hold", r"\b(?:halte\w*|hold\w*|pause\w*|unten|bottom)\b"), ("up", r"\b(?:hoch|rauf|up)\b"))
_SAME_AS = re.compile(r"\b(?:wie|as|like) (?:set|satz) \d", re.I)


def tempo(notes):
    """The pace of a repetition as [[phase, seconds], ...], or None: "3 sec down, 1 sec hold" -> down 3, hold 1, up 1.

    Also reads "Tempo 3-1-1" (down, hold, up) with an optional fourth number for the top. Without a time for the way up it gets one second.
    """
    notes, found = str(notes or ""), {}
    short = re.search(r"\btempo:?\s*(\d)\s*[-/]\s*(\d)\s*[-/]\s*(\d)(?:\s*[-/]\s*(\d))?(?!\d)", notes, re.I)
    if short:
        found = dict(zip(("down", "hold", "up", "top"), (int(n or 0) for n in short.groups())))
    else:
        for clause in _CLAUSE.split(re.sub(r"\b(sec|sek)\.", r"\1", notes, flags=re.I)):
            seconds = _CLAUSE_SECONDS.search(clause)
            phase = seconds and next((name for name, words in _PHASES if re.search(words, clause, re.I)), None)
            if phase:
                found.setdefault(phase, int(seconds.group(1)))
    if not found.get("down"):
        return None
    found["up"] = found.get("up") or 1
    return [[name, found[name]] for name in ("down", "hold", "up", "top") if found.get(name)]


def same_as_other_set(notes):
    """Whether the notes only point to another set: "Same as set 1"."""
    return bool(_SAME_AS.search(str(notes or "")))


def exercise_name(name):
    """Name without the marks used for supersets: "↳ Row (DB, Set 2)" -> "Row (DB)"."""
    s = re.sub(r"^[\s↳]+", "", str(name or ""))
    s = _SET_IN_BRACKETS.sub(")", _SET_SUFFIX.sub("", s))
    return re.sub(r"\s+", " ", s).strip()


def goal_of(step):
    """The goal of an exercise as {"sets", "value", "source"}, or None.

    Order: the Goal column ("3x12" or "12"), otherwise the upper end of the target (double progression).
    "-" in the Goal column switches the goal off.
    """
    sets = max(1, int(step.get("sets") or 1))
    goal = str(step.get("goal") or "").strip()
    if goal in ("-", "–", "—"):
        return None
    full = re.search(r"(\d+)\s*[x×]\s*(%s)" % NUMBER, goal, re.I)
    if full:
        return {"sets": int(full.group(1)), "value": to_float(full.group(2)) * _factor(goal), "source": "plan"}
    if numbers(goal):
        return {"sets": sets, "value": numbers(goal)[0] * _factor(goal), "source": "plan"}
    target = str(step.get("target") or "")
    span = re.search(r"(%s)\s*(?:–|-|to|bis)\s*(%s)" % (NUMBER, NUMBER), target)
    value = to_float(span.group(2)) if span else (numbers(target) or [None])[0]
    return None if value is None else {"sets": sets, "value": value * _factor(target), "source": "target"}


def goal_reached(goal, sets):
    best = sorted(sets, reverse=True)[:goal["sets"]]
    return len(best) >= goal["sets"] and best[-1] >= goal["value"]


def is_side_block(name):
    """Warm-up and cool-down do not count as main work."""
    return bool(re.search(r"warm|cool|stretch|mobility|dehn", name or "", re.I))
