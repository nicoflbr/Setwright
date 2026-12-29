"""Where the data folder is, and moving it somewhere else.

The place cannot be stored in the data folder itself. It is in the registry of the user, so it survives an update or a
new installation. Without an entry the folder is Setwright in the Documents folder.
"""
import os
import sys
from pathlib import Path

from setwright import APP_NAME
from setwright.files import documents_folder, explain, read_shared, write_atomic

KEY, VALUE = r"Software\Setwright", "DataFolder"
NOTE = "Moved to another folder.txt"
MARKS = ("settings.json", "workouts.csv", "sets.csv", "Plans.xlsx")  # one of them makes a folder a data folder
OWN = ("Plans.xlsx", "settings.json", "phone.json", "progressions.json", "glossary.json", "workouts*.csv", "sets*.csv", "journal*.csv", "plan-changes*.csv")


class LocationError(Exception):
    pass


def default_folder():
    return documents_folder() / APP_NAME


def stored():
    """The folder the user chose, or None."""
    if os.name != "nt":
        return None
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, KEY) as key:
            value = winreg.QueryValueEx(key, VALUE)[0]
    except OSError:
        return None
    return Path(value) if isinstance(value, str) and value.strip() else None


def remember(folder):
    """None: back to the folder in Documents."""
    if os.name != "nt":
        raise LocationError("The data folder can only be changed on Windows. Start Setwright with --data instead.")
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, KEY) as key:
        if folder and folder != default_folder():
            winreg.SetValueEx(key, VALUE, 0, winreg.REG_SZ, str(folder))
        else:
            try:
                winreg.DeleteValue(key, VALUE)
            except FileNotFoundError:
                pass


def has_data(folder):
    return any((folder / name).is_file() for name in MARKS)


def target_for(text, current):
    """The folder that is meant. In a folder with other things in it, Setwright gets a folder of its own."""
    text = os.path.expandvars(os.path.expanduser(str(text or "").strip().strip('"')))
    folder = Path(text) if text else default_folder()
    if not folder.is_absolute():
        raise LocationError("The data folder has to be a full path, for example D:\\Training.")
    folder = Path(os.path.normpath(folder))
    if not Path(folder.anchor).exists():
        raise LocationError("The drive %s was not found. Is it connected?" % folder.anchor)
    if folder != current:
        if folder.is_file():
            raise LocationError("This is a file, not a folder.")
        if folder.is_dir() and not has_data(folder) and any(folder.iterdir()):
            folder = folder / APP_NAME
            if folder != current and folder.is_dir() and not has_data(folder) and any(folder.iterdir()):
                raise LocationError("%s already has other files in it. Please choose an empty folder." % folder)
    if folder != current and current in folder.parents:
        raise LocationError("The new folder cannot be inside the current one.")
    program = Path(sys.executable).parent
    if getattr(sys, "frozen", False) and (folder == program or program in folder.parents):
        raise LocationError("Updates replace the program folder. Please choose another one.")
    return folder


def copy(old, new, more=()):
    """Copies everything Setwright made and compares it. The old files stay. If something fails, the new ones go again."""
    files = {p for pattern in OWN for p in old.glob(pattern) if p.is_file()} | {p for p in (old / "Backups").rglob("*") if p.is_file()} | set(more)
    made = []
    try:
        new.mkdir(parents=True, exist_ok=True)
        for source in sorted(files):
            target, data = new / source.relative_to(old), read_shared(source)
            if target.exists():
                raise LocationError("%s already exists." % target)
            made.append(target)
            write_atomic(target, data)
            times = source.stat()
            os.utime(target, ns=(times.st_atime_ns, times.st_mtime_ns))
            if read_shared(target) != data:
                raise LocationError("%s was not copied correctly." % source.name)
    except (OSError, LocationError) as error:
        for path in made:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        raise LocationError("The data stays where it is. %s" % (explain(error) if isinstance(error, OSError) else error))
    return len(files)


def leave_note(old, new):
    try:
        (old / NOTE).write_text("Setwright now keeps its data in:\n%s\n\nThe files here are the state before the move. Setwright does not use them any more.\n" % new, encoding="utf-8")
    except OSError:
        pass
