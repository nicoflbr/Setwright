"""File access that copes with Excel and OneDrive holding files open."""
import ctypes
import os
import tempfile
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
        os.replace(temporary, path)
    except OSError:
        temporary.unlink(missing_ok=True)
        raise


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
