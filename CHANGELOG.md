# Changelog

All notable changes to Setwright. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.8.0] - 2026-12-31

### Added
- **Year in review** as a story image: fireworks with one spark per workout, the whole year at a glance, your numbers, your best month and what got better. In Progress and in the dialog for story images, for every year in your log. Around New Year the start page points to it.
- The year in review as a **short video** (MP4, 8 seconds, no sound): the fireworks go up month by month while your numbers appear. Saved or sent to your phone like the images, created on your PC.

## [1.7.0] - 2026-12-30

### Added
- **Tempo ticks** for a set, on the PC (T) and on the phone: a tick every second after the countdown. If the cue of an exercise says something like `3 sec down, 1 sec hold`, or `Tempo 3-1-1`, every phase starts with a tone of its own and the screen shows where you are. They stop with the set.

## [1.6.0] - 2026-12-29

### Added
- **Updates** (Settings): check for a new version with one click, or switch on automatic updates. They are loaded in the background, checked against the published SHA-256 and installed when you close Setwright, never during a workout. Off by default, and nothing is asked before you want it.
- **Add workout** in the history, for training without the PC.
- **Undo** after deleting a workout or a plan.
- **Browse** for the plan file, the folder for story images and the data folder, instead of typing a path.
- A short introduction at the first start: weight unit, plan, phone and updates. It can be skipped.

### Changed
- **A forgotten workout** no longer counts the whole night: after an hour without any input Setwright asks and offers to leave that time out.
- A workout without a single set is only saved after a second confirmation, and can be discarded on the phone, too.
- The plan editor points out missing names, plans without an exercise and targets without a number, right at the field.
- Messages say what is wrong and what is possible, for example the allowed range of a setting. Ports that Setwright already uses are refused.
- **Compare** shows every set instead of only the best one.

### Fixed
- **Setwright opened twice:** both windows ran the same workout and overwrote each other's sets. Now only the window opened last goes on. Two starts at the same moment no longer end with an error.
- **Typing mistakes:** `12 reps` was silently not logged, and an unreadable entry in the history removed the exercise. Now `12 reps`, `3x12`, `1:30` and `2 min` are understood, everything else is pointed out. Unusually high results have to be confirmed. Also on the phone.
- **Rest in the plan editor:** `2 min` was saved as 2 seconds and `1:30` as 1 second.
- Notes and corrections typed at the end of a workout, in the history or on the phone are no longer lost when the dialog is closed.
- **Compare** counts all sets instead of only the best one: 8/8/8 after 9/7/7 is progress, not a step back. If one day has more sets, only the first ones that both have are compared.
- The comparison no longer has a scroll bar without a reason.

## [1.5.0] - 2026-12-29

### Added
- **Choose the data folder** (Settings, Files), for example in OneDrive. Setwright copies log, settings and backups there, compares them and goes on in the new place without a restart. The old files stay as a copy. If the folder is not there at the next start, Setwright says so instead of beginning with an empty log.

### Changed
- **Compare** shows the exercises of the second workout, so two leg days are no longer mixed with push-ups. **All exercises** is one click away. Progressions only appear if there is a new step.

### Fixed
- A file that OneDrive or a virus scanner holds for a moment no longer counts as open in another program.

## [1.4.0] - 2026-12-29

### Added
- **Compare two points in time** (Progress, **Compare**): your first workout, any number of days ago or a date, against today or any other day. Shows both training days, what lies between them, the steps of your progressions and every exercise then and now. Exercises you started later are compared with their own first training.
- The connected phone shows the story image right after a workout: tap **Story image**, then press and hold the image to save or share it. No second QR code needed. Until the next workout it is also in the menu.

### Changed
- **New look for the story images:** one accent colour, the key numbers in a row, a timeline true to scale, larger exercises on a card and plain bars per year.

## [1.3.1] - 2026-12-29

### Fixed
- Sets typed as `12 10 8` or `12, 10, 8` are understood as three sets. Before, `12 10 8` was stored as one set of 12108.
- A workout started within the same minute as another one of the same plan is no longer dropped.
- Saving a workout again after an error does not log its sets twice, and a second unsaved workout cannot get lost while the first is sent.
- A damaged log file, or one whose first row was changed, is reported instead of being overwritten. Training still works, new rows wait next to it. Files are written to disk completely before they replace the old ones.
- "Ready for the next step" also works for exercises that are in the warm-up as well, or in the plan twice with different targets.
- Blocks, rests and infos added to a sheet without a type column stay what they are.
- Two plan changes within a second keep two backups. Deleting a workout backs up waiting rows, too, and can be repeated if a file was in use. Renaming a plan is refused while a log file is open elsewhere, because its history would stay behind.
- Phone: a note, a weight or the finish dialog stays open with its text if the PC cannot be reached, and the message about it is visible.
- An unexpected structure in `progressions.json` or `glossary.json` no longer keeps the app from starting.

## [1.3.0] - 2026-12-29

### Added
- The start page and the phone show about how long a plan takes. It adds up the planned times of the blocks, and estimates blocks without one from sets, reps and rests.

### Fixed
- "Ready for the next step" and "Goal reached" now wait until every set of an exercise reached its goal. In supersets, where each set is a row of its own, a single good set was enough before.

## [1.2.0] - 2026-12-28

### Changed
- **A new look for the PC app and the phone page.** Navigation at the side, calm surfaces instead of outlines, one accent colour for what matters now, larger numbers during the workout.
- The running workout has its own focused view: current set in the middle, rest timer as a ring and the whole plan at the side.
- The plan editor is a compact table. Notes and rules open with a click, tools appear on the row you are working on.
- The start page shows your training days of this week, the history shows workouts by month.
- The number of exercises no longer counts every set of a superset as its own exercise.
- The phone dialog says what to do when the page does not open on the phone.

## [1.1.0] - 2026-12-28

### Added
- **Your phone as a remote control.** Scan a QR code and see the exercise, rest and hold timers and what comes next on your phone. Log sets, change reps and weight, take notes, start and finish workouts there. Works in your own Wi-Fi without an app or account, and is off until you switch it on.
- Sounds on the phone can be switched on separately, and the phone screen stays on during a workout.
- The PC does not go to sleep while a phone is used in a running workout.

### Changed
- Timers and sounds stay exact while the app window is hidden or minimized.

## [1.0.1] - 2026-12-28

### Added
- Story images show the address of the project on GitHub.

## [1.0.0] - 2026-12-28

First public release.

### Added
- Guided workouts with rest timer, hold timer, stopwatch, notes and full keyboard control.
- Plan editor that works directly on an Excel file, with supersets, backups and protection against overwriting changes made in Excel.
- History of all workouts with corrections and deletion.
- Progress: trends per weight, bests, totals per movement, progression ladders, workouts per month, year and weekday.
- Goals per exercise, with a hint once a goal was met twice in a row.
- Optional pain journal and optional plan review by Claude through Claude Code.
- Story images of a workout or of all-time stats, saved, copied or sent to the phone by QR code.
- Windows installer and uninstaller without admin rights, and a portable zip.
