# Your data

Everything is in `Documents\Setwright`, or in the folder you choose under *Settings, Files, Data folder*:

| File | Content |
|---|---|
| `Plans.xlsx` | Your plans, see [plan format](plan-format.md) |
| `workouts.csv` | One row per block and one `Total` row per workout |
| `sets.csv` | One row per exercise and workout, sets as `12/10/8` |
| `journal.csv` | Pain right after and a day later, where, notes |
| `plan-changes.csv` | Changed exercises, so goals count from the current step |
| `settings.json` | Settings |
| `phone.json` | Whether the phone connection is on, and its secret key |
| `progressions.json` | Optional, your own progressions and totals |
| `glossary.json` | Optional, words to replace on story images |
| `Backups` | The plan file before each of the last 60 changes, and the log before a workout is deleted |

Nothing else is in there. The window profile, an error log and downloaded updates (`Updates`, with a note of which version was already tried) are in `%LOCALAPPDATA%\Setwright` and can be deleted at any time while Setwright is closed.

The CSV files open in Excel. If one is open while you train, new rows wait in a `.waiting.csv` file next to it and are merged later.

## Undo

Right after deleting a workout or a plan, **Undo** brings it back. Later, use the copies in `Backups`: close Setwright and copy the files back. A plan file is restored as a whole, so changes made after that backup are gone.

## Moving to another PC

Copy the data folder and install Setwright there. To use another place, change *Data folder* in the settings with **Browse**: a folder that already has Setwright data is taken over as it is, otherwise your data is copied there. To try something for one start only, use `Setwright.exe --data "D:\My folder"`.

## In OneDrive or another synced folder

Choose a folder there in the settings. Close Setwright and wait for the sync to finish before you use it on a second PC: two PCs at the same time create conflicting copies. If the folder is not available at the start, Setwright asks what to do and does not begin with an empty log.

## Importing old workouts

For a single one, use **Add workout** in the history. For many:

Add rows to `workouts.csv` (at least `Date` as `2026-12-31`, `Plan`, `Block` = `Total`, `Seconds`) and `sets.csv` (`Date`, `Exercise`, `Weight`, `Sets`, `Unit` = `reps` or `sec`, `PerSide` = `1` if both sides count). Close Setwright and make a copy first.

## Own progressions and totals

*Progress, Exercises, Customize* creates `progressions.json`. Restart is not needed.

- `progressions`: lists from easy to hard. Different spellings (Pushup, Push-Up, push ups) are the same exercise. The all-time image shows the first list you trained in the last 60 days.
- `totals`: words to look for in exercise names. A word starting with `!` excludes.

## Glossary

Plans in another language, images in English? `glossary.json` replaces whole words on story images:

```json
{"Rudern": "Row", "Kniebeuge": "Squat"}
```

## Command line

| Option | Effect |
|---|---|
| `--data FOLDER` | Another data folder, for this start only |
| `--port NUMBER` | Another port, if 47811 is taken |
| `--serve` | Server only, open `http://127.0.0.1:47811` yourself |
| `--quit` | Close a running copy |

Silent setup: `setwright-<version>-setup.exe /VERYSILENT`. Silent removal: `unins000.exe /VERYSILENT`, with `/REMOVEDATA=1` including plans and log. With `/RELAUNCH=1` a silent setup starts Setwright at the end.
