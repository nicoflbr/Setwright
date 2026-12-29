"""The usual Windows window for choosing a file or a folder, so nobody has to type a path."""
import ctypes
import os
import threading
from pathlib import Path

FOLDERS, FILE_SYSTEM, PATH_EXISTS, FILE_EXISTS = 0x20, 0x40, 0x800, 0x1000
CANCELLED = 0x800704C7
FILE_PATH = 0x80058000
RELEASE, SHOW, SET_FILE_TYPES, SET_OPTIONS, SET_FOLDER, SET_TITLE, GET_RESULT, GET_DISPLAY_NAME = 2, 3, 4, 9, 12, 17, 20, 5
_open = threading.Lock()


class PickError(Exception):
    pass


def _guid(text):
    guid = (ctypes.c_byte * 16)()
    ctypes.oledll.ole32.CLSIDFromString(ctypes.c_wchar_p("{%s}" % text), guid)
    return guid


def _call(pointer, number, *arguments):
    """Calls a method of a COM object by its place in the table."""
    table = ctypes.cast(pointer, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    types = [type(a) for a in arguments]
    return ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *types)(table[number])(pointer, *arguments) & 0xFFFFFFFF


def _need(result):
    if result:
        raise PickError("Windows could not open the selection window (0x%08X). Please type the path instead." % result)


class _Filter(ctypes.Structure):
    _fields_ = [("name", ctypes.c_wchar_p), ("pattern", ctypes.c_wchar_p)]


def _choose(title, folder, start, owner):
    ole32, shell32 = ctypes.windll.ole32, ctypes.windll.shell32
    dialog, item, place, name = (ctypes.c_void_p() for _ in range(4))
    _need(ole32.CoCreateInstance(_guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7"), None, 1, _guid("D57C7288-D4AD-4768-BE02-9D969532D960"), ctypes.byref(dialog)) & 0xFFFFFFFF)
    try:
        _need(_call(dialog, SET_OPTIONS, ctypes.c_uint(FILE_SYSTEM | PATH_EXISTS | (FOLDERS if folder else FILE_EXISTS))))
        _need(_call(dialog, SET_TITLE, ctypes.c_wchar_p(title)))
        if not folder:
            _need(_call(dialog, SET_FILE_TYPES, ctypes.c_uint(1), ctypes.pointer(_Filter("Excel files (*.xlsx)", "*.xlsx"))))
        while start and not start.is_dir() and start != start.parent:  # the nearest folder that exists
            start = start.parent
        if start and not shell32.SHCreateItemFromParsingName(ctypes.c_wchar_p(str(start)), None, _guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), ctypes.byref(place)):
            _call(dialog, SET_FOLDER, place)
            _call(place, RELEASE)
        result = _call(dialog, SHOW, ctypes.c_void_p(owner))
        if result == CANCELLED:
            return None
        _need(result)
        _need(_call(dialog, GET_RESULT, ctypes.pointer(item)))
        try:
            _need(_call(item, GET_DISPLAY_NAME, ctypes.c_uint(FILE_PATH), ctypes.pointer(name)))
            try:
                return ctypes.wstring_at(name)
            finally:
                ole32.CoTaskMemFree(name)
        finally:
            _call(item, RELEASE)
    finally:
        _call(dialog, RELEASE)


def choose(title, folder=True, start=None, owner=None):
    """The chosen path, or None if the user closed the window. Waits until then."""
    if os.name != "nt":
        raise PickError("Please type the path.")
    if not _open.acquire(blocking=False):
        raise PickError("The selection window is already open. It may be behind this window.")
    try:
        ole32 = ctypes.windll.ole32
        started = ole32.CoInitializeEx(None, 2) & 0xFFFFFFFF
        try:
            if owner is None:  # the window that was just clicked, so the new one opens in front of it
                ctypes.windll.user32.GetForegroundWindow.restype = ctypes.c_void_p
                owner = ctypes.windll.user32.GetForegroundWindow()
            return _choose(title, folder, Path(start) if start else None, owner)
        finally:
            if started in (0, 1):
                ole32.CoUninitialize()
    finally:
        _open.release()
