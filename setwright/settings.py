"""Settings in settings.json inside the data folder. Unknown or broken values fall back to the defaults."""
import json
import os
from pathlib import Path

from setwright.files import pictures_folder, write_atomic

DEFAULTS = {
    "plan_file": "",          # empty: Plans.xlsx in the data folder
    "image_folder": "",       # empty: Setwright in the Pictures folder
    "weight_unit": "kg",
    "prefill": "target",      # what the result field starts with: target, last or empty
    "hold_countdown": 10,
    "journal": True,          # ask for pain and notes after a workout
    "pain_limit": 4,
    "coach": True,
    "coach_profile": "",
    "share_port": 47822,
    "phone_port": 47823,
    "auto_update": False,     # asks GitHub for new versions, so only after the user switched it on
}
NAMES = {"plan_file": "Plan file", "image_folder": "Folder for story images", "weight_unit": "Weight unit", "prefill": "Suggested result",
         "hold_countdown": "Hold timer countdown", "journal": "Pain journal", "pain_limit": "Warn from pain level", "coach": "Use the coach",
         "coach_profile": "About you", "share_port": "Port for phone sharing", "phone_port": "Port for the phone during a workout", "auto_update": "Automatic updates"}
CHOICES = {"weight_unit": ("kg", "lb"), "prefill": ("target", "last", "empty")}
RANGES = {"hold_countdown": (0, 60), "pain_limit": (1, 10), "share_port": (1024, 65535), "phone_port": (1024, 65535)}


def _valid(key, value):
    default = DEFAULTS[key]
    if isinstance(default, bool):
        return isinstance(value, bool)
    if isinstance(default, int):
        return isinstance(value, int) and not isinstance(value, bool) and RANGES[key][0] <= value <= RANGES[key][1]
    return isinstance(value, str) and len(value) < 5000 and (key not in CHOICES or value in CHOICES[key])


def _problem(key):
    if key not in DEFAULTS:
        return "Unknown setting: %s" % key
    if key in RANGES:
        return "%s: please enter a whole number from %d to %d." % ((NAMES[key],) + RANGES[key])
    if key == "coach_profile":
        return "About you: the text is too long, 4,900 characters are possible."
    return "%s: this value is not possible." % NAMES[key]


def _path(value, default):
    return Path(os.path.expandvars(os.path.expanduser(value))) if value.strip() else default


class Settings:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.file = self.folder / "settings.json"
        self.values = dict(DEFAULTS)
        self.app_port = 0
        try:
            stored = json.loads(self.file.read_text(encoding="utf-8-sig"))
            self.values.update({k: v for k, v in stored.items() if k in DEFAULTS and _valid(k, v)})
        except (OSError, ValueError, AttributeError):
            pass

    def update(self, changes):
        for key, value in changes.items():
            if key not in DEFAULTS or not _valid(key, value):
                raise ValueError(_problem(key))
        merged = dict(self.values, **changes)
        if ("share_port" in changes or "phone_port" in changes) and len({merged["share_port"], merged["phone_port"], self.app_port}) < 3:
            raise ValueError("This port is already used by another function of Setwright. Please choose another number.")
        plan = _path(merged["plan_file"], self.folder / "Plans.xlsx")
        if changes.get("plan_file", "").strip():
            if plan.suffix.lower() != ".xlsx":
                raise ValueError("The plan file has to be an Excel file that ends with .xlsx. Click Browse to choose it.")
            if not plan.is_absolute() or not plan.is_file():
                raise ValueError("There is no such file: %s. Click Browse to choose it." % plan)
        if merged["image_folder"].strip() and not _path(merged["image_folder"], self.folder).is_absolute():
            raise ValueError("The folder for story images has to be a full path. Click Browse to choose it.")
        write_atomic(self.file, json.dumps(merged, indent=2, ensure_ascii=False).encode("utf-8"))
        self.values = merged

    def __getitem__(self, key):
        return self.values[key]

    @property
    def plan_file(self):
        return _path(self.values["plan_file"], self.folder / "Plans.xlsx")

    @property
    def image_folder(self):
        return _path(self.values["image_folder"], pictures_folder() / "Setwright")
