# PyInstaller recipe: a folder with Setwright.exe, started without a console. Called by build.ps1.
import re
from pathlib import Path

from PyInstaller.utils.win32.versioninfo import (FixedFileInfo, StringFileInfo, StringStruct, StringTable, VarFileInfo, VarStruct, VSVersionInfo)

ROOT = Path(SPECPATH).parent
VERSION = re.search(r'__version__ = "(.+?)"', (ROOT / "setwright" / "__init__.py").read_text(encoding="utf-8")).group(1)
NUMBERS = tuple(int(n) for n in VERSION.split("."))[:3] + (0,)
STRINGS = {"CompanyName": "nicoflbr", "FileDescription": "Setwright", "FileVersion": VERSION, "InternalName": "Setwright",
           "LegalCopyright": "Copyright (c) 2026 nicoflbr, MIT License", "OriginalFilename": "Setwright.exe", "ProductName": "Setwright",
           "ProductVersion": VERSION}

analysis = Analysis(
    [str(ROOT / "installer" / "start.py")],
    pathex=[str(ROOT)],
    datas=[(str(ROOT / "setwright" / "web"), "setwright/web"), (str(ROOT / "setwright" / "data"), "setwright/data")],
    # Setwright only talks plain HTTP to itself, so encryption, tests and window toolkits can stay out.
    excludes=["_ssl", "ssl", "_hashlib", "tkinter", "unittest", "pydoc", "doctest", "test", "sqlite3", "asyncio", "multiprocessing",
              "concurrent", "lzma", "_lzma", "bz2", "_bz2", "_decimal", "PIL"],
)
exe = EXE(
    PYZ(analysis.pure), analysis.scripts, [], exclude_binaries=True, name="Setwright", console=False, upx=False,
    icon=str(ROOT / "assets" / "setwright.ico"),
    version=VSVersionInfo(ffi=FixedFileInfo(filevers=NUMBERS, prodvers=NUMBERS),
                          kids=[StringFileInfo([StringTable("040904B0", [StringStruct(k, v) for k, v in STRINGS.items()])]),
                                VarFileInfo([VarStruct("Translation", [1033, 1200])])]),
)
COLLECT(exe, analysis.binaries, analysis.datas, upx=False, name="Setwright")
