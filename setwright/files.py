"""File access that copes with Excel and OneDrive holding files open."""
import ctypes
import os
import tempfile
import time
from pathlib import Path


def read_shared(path):
    """Reads a file, also while Excel has it open (Windows' copy function is allowed to, open() is not)."""
    path = Path(path)
    try:
        return path.read_bytes()
    except PermissionError:
        handle, copy = tempfile.mkstemp()
        os.close(handle)
        try:
            if not ctypes.windll.kernel32.CopyFileW(str(path), copy, False):
                raise
            return Path(copy).read_bytes()
        finally:
            os.unlink(copy)


def is_locked(path):
    try:
        with open(path, "r+b"):
            return False
    except PermissionError:
        return True


def _replace(source, target):
    """OneDrive and virus scanners open a new file for a moment. That passes, unlike a file that is open in Excel."""
    for _ in range(5):
        try:
            return os.replace(source, target)
        except PermissionError:
            time.sleep(0.1)
    os.replace(source, target)


def write_atomic(path, data):
    """Writes next to the file first, so a crash never leaves half a file behind."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    try:
        with open(temporary, "wb") as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())  # otherwise a power cut can leave an empty file under the final name
        _replace(temporary, path)
    except OSError:
        temporary.unlink(missing_ok=True)
        raise


def explain(error):
    """What went wrong with a file, in words that help."""
    where = str(error.filename or "") if isinstance(error, OSError) else ""
    code = getattr(error, "winerror", None)
    if isinstance(error, PermissionError) or code == 5:
        return "Windows does not allow writing to %s. Another program may have it open, or the folder is protected." % (where or "this place")
    if isinstance(error, FileNotFoundError) or code in (3, 21, 53, 67):
        return "%s was not found. Is the drive connected?" % (where or "The folder")
    if getattr(error, "errno", None) == 28 or code == 112:
        return "The drive is full. Please free up some space and try again."
    return str(error)


def cache_folder():
    """Window profile, error log and downloaded updates: nothing the user would miss."""
    return Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "Setwright"


def documents_folder():
    """The user's Documents folder, also when it is redirected to OneDrive."""
    if os.name == "nt":
        buffer = ctypes.create_unicode_buffer(260)
        if ctypes.windll.shell32.SHGetFolderPathW(None, 5, None, 0, buffer) == 0 and buffer.value:
            return Path(buffer.value)
    return Path.home() / "Documents"


def pictures_folder():
    if os.name == "nt":
        buffer = ctypes.create_unicode_buffer(260)
        if ctypes.windll.shell32.SHGetFolderPathW(None, 39, None, 0, buffer) == 0 and buffer.value:
            return Path(buffer.value)
    return Path.home() / "Pictures"
