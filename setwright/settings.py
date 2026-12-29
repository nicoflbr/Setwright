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
}
CHOICES = {"weight_unit": ("kg", "lb"), "prefill": ("target", "last", "empty")}
RANGES = {"hold_countdown": (0, 60), "pain_limit": (1, 10), "share_port": (1024, 65535), "phone_port": (1024, 65535)}


def _valid(key, value):
    default = DEFAULTS[key]
    if isinstance(default, bool):
        return isinstance(value, bool)
    if isinstance(default, int):
        return isinstance(value, int) and not isinstance(value, bool) and RANGES[key][0] <= value <= RANGES[key][1]
    return isinstance(value, str) and len(value) < 5000 and (key not in CHOICES or value in CHOICES[key])


def _path(value, default):
    return Path(os.path.expandvars(os.path.expanduser(value))) if value.strip() else default


class Settings:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.file = self.folder / "settings.json"
        self.values = dict(DEFAULTS)
        try:
            stored = json.loads(self.file.read_text(encoding="utf-8-sig"))
            self.values.update({k: v for k, v in stored.items() if k in DEFAULTS and _valid(k, v)})
        except (OSError, ValueError, AttributeError):
            pass

    def update(self, changes):
        for key, value in changes.items():
            if key not in DEFAULTS or not _valid(key, value):
                raise ValueError("Invalid value for %s." % key)
        merged = dict(self.values, **changes)
        plan = _path(merged["plan_file"], self.folder / "Plans.xlsx")
        if merged["plan_file"].strip() and (not plan.is_absolute() or plan.suffix.lower() != ".xlsx" or not plan.is_file()):
            raise ValueError("The plan file has to be the full path of an existing .xlsx file.")
        if merged["image_folder"].strip() and not _path(merged["image_folder"], self.folder).is_absolute():
            raise ValueError("The image folder has to be a full path.")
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
