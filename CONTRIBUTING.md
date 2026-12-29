# Contributing to Setwright

Thanks for helping! Bug reports, plan files that are read wrongly and ideas from real training help the most. Please use the [issue forms](https://github.com/nicoflbr/Setwright/issues/new/choose). Security problems: see [SECURITY.md](SECURITY.md), not public issues.

## Running from source

Windows and Python 3.11 or newer. There is nothing to install:

```powershell
python tools/demo_data.py demo
python -m setwright --data demo --port 48000
python -m unittest
```

The first command fills the folder `demo` with invented workouts, so you never test with your own log.

**Installer:** install [Inno Setup 6](https://jrsoftware.org/isinfo.php) (`winget install JRSoftware.InnoSetup`), then run `installer\build.ps1`. The setup and the portable zip end up in `build\release`. `installer\test.ps1` installs, starts and uninstalls it without any window.

## Project layout

| Path | What |
|---|---|
| `setwright/app.py` | Start, app window, closing |
| `setwright/server.py` | Local web server and its functions |
| `setwright/plans.py`, `xlsx.py` | Reading and changing the plan file, without losing its formatting |
| `setwright/store.py` | CSV log |
| `setwright/exercises.py`, `stats.py` | Trends, goals, totals, time statistics |
| `setwright/coach.py`, `share.py` | Plan review, story images |
| `setwright/phone.py` | Phone connection: second server for the local network, passes state and commands |
| `setwright/location.py`, `pickers.py` | Where the data folder is, Windows window for choosing files and folders |
| `setwright/updates.py` | New versions from the GitHub releases, off by default |
| `setwright/web/` | Interface, one JavaScript module per view; `phone.html` and `js/phone-page.js` are the page on the phone, `js/results.js` reads what people type (same rules as `text.py`) |
| `installer/` | PyInstaller recipe, Inno Setup script, build and test |
| `tools/` | Demo data, icons, screenshots |

## Guidelines

- No runtime dependencies, neither in Python nor in the browser.
- User data comes first: write files atomically, back up before changing a plan, never overwrite what someone else changed.
- Everything has to work with the keyboard and stay readable from two meters away.
- Add a test for every fixed bug and a line in `CHANGELOG.md`.
