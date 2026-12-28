<h1 align="center"><img src="assets/logo.png" alt="" width="96"><br>Setwright</h1>

<p align="center"><b>Strength training, set by set.</b><br>
Setwright guides you through your workout, times every rest and hold, and shows whether you are getting stronger. Your plans live in an Excel file, your data stays on your PC.</p>

<p align="center">
  <a href="https://github.com/nicoflbr/Setwright/releases/latest"><img src="https://img.shields.io/github/v/release/nicoflbr/Setwright?label=download&color=2ea043&cacheSeconds=3600" alt="Latest release"></a>
  <a href="https://github.com/nicoflbr/Setwright/releases"><img src="https://img.shields.io/github/downloads/nicoflbr/Setwright/total?color=blue" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D6" alt="Windows 10 and 11">
  <a href="https://github.com/nicoflbr/Setwright/actions/workflows/ci.yml"><img src="https://github.com/nicoflbr/Setwright/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/nicoflbr/Setwright" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://nicoflbr.github.io/Setwright/">Website</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#features">Features</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#documentation">Documentation</a>
</p>

![A running workout: current exercise, set, rest timer and last results](docs/images/workout.png)

## Features

- **Guided workouts.** One screen with the exercise, target, cue, last result and best. Press <kbd>Space</kbd> after a set: it is logged and the rest timer starts.
- **Timers you can hear.** Rest timer with a countdown, hold timer for planks and planches with time to get into position, stopwatch, and the time per block and workout.
- **Plan editor, Excel inside.** Build plans in the app with blocks, supersets, rests and notes, or edit the same `.xlsx` file in Excel. Your formatting stays, and every save makes a backup.
- **Clear progression.** Every exercise has a goal, such as 3 × 12. Reach it twice in a row and Setwright tells you to move on.
- **Honest statistics.** Trends compare the same weight only. Bests, totals per movement, progression ladders from tuck to full planche, workouts per month and weeks in a row.
- **Pain journal (optional).** A quick 0 to 10 after training and again a day later, with a warning when it gets too high.
- **Story images.** A clean 1080 × 1920 picture of your workout or your all-time stats, saved, copied or sent to your phone by QR code. Pain and notes are never on it.
- **Coach (optional).** Claude reviews your plan and results and suggests changes. You approve each one.
- **Nothing gets lost.** A running workout survives closing the window, and results are kept until they are safely on disk.

| Plan editor | Exercise history |
|---|---|
| ![Plan editor](docs/images/editor.png) | ![Trend of one exercise](docs/images/exercise.png) |

<p align="center"><img src="docs/images/story-images.png" alt="Story images: one workout and all-time stats" width="620"></p>

<sub>All screenshots show invented data.</sub>

## Quick start

1. **Download** `setwright-<version>-setup.exe` from the [latest release](https://github.com/nicoflbr/Setwright/releases/latest) and run it. No admin rights needed.<br>
   Windows may show *Windows protected your PC* because the installer is not code-signed: click **More info**, then **Run anyway**.
2. **Pick a plan.** Three starter plans are included. Change them under **Plans** or create your own.
3. **Press Space** to start, and again after every set. <kbd>?</kbd> shows all keys.

**Requirements:** Windows 10 or 11 (64 bit) with Microsoft Edge or Google Chrome for the app window. Excel is not needed.

**Update:** run the setup of the new version, plans and log stay. **Uninstall:** Windows Settings, *Apps*, *Setwright*. It removes the program completely and asks whether to keep your plans and log.

Every release also has a portable zip: unpack it and start `Setwright.exe`.

## How it works

```mermaid
flowchart LR
    A["Plans.xlsx<br>one sheet per plan"] <-->|read and edit| B["Setwright<br>local server on 127.0.0.1"]
    B <--> C["App window"]
    B <--> D["CSV log<br>workouts, sets, journal"]
    C --> E["Story image"]
    E -.->|QR code, your Wi-Fi only| F["Phone"]
    B -.->|only when you ask| G["Claude Code<br>plan review"]
```

Setwright is a small Python program without third-party libraries. The interface is plain HTML and JavaScript in a window of its own. All files are open formats in `Documents\Setwright`, see [Your data](docs/data.md).

## FAQ

**Can I use my own Excel file?** Yes, set its path in the settings. One sheet is one plan, and the columns are found by their titles in English or German. See the [plan format](docs/plan-format.md).

**Can I edit the plan in Excel and in the app?** Yes, but not at the same moment: close the file in Excel before saving in the app. Setwright notices changes made in Excel and never overwrites them unseen.

**When is a goal reached?** When every planned set reaches the top of the target, so 3 × 12 for `8 to 12`. You can set another goal per exercise.

**Why does a trend start again with a new weight?** Because 8 reps with 20 kg are not worse than 12 with 16 kg. Every weight has its own trend.

**Does it sync or run on my phone?** No. It is made for a PC near your training spot. If your Documents folder is in OneDrive, your data is backed up there. Use it on one PC at a time.

**The phone cannot open the QR code link.** PC and phone have to be in the same Wi-Fi, and Windows must allow Setwright in private networks. Guest networks often block connections between devices.

**Is this medical advice?** No. The pain warning is only a reminder. If pain stays, see a doctor.

## Privacy

No account, no telemetry, no cloud. Setwright only listens on your own PC. Two functions share something, and only when you start them: sending an image to your phone in your own Wi-Fi, and the coach, which sends plan, results and journal notes to Anthropic through your own Claude Code. Details in [PRIVACY.md](PRIVACY.md).

## Documentation

- [Plan format](docs/plan-format.md): columns, targets, goals, supersets
- [Your data](docs/data.md): files, backups, own progressions, moving to another PC
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE) © 2026 nicoflbr. The installer contains Python, under the [PSF license](https://docs.python.org/3/license.html).

<sub>Setwright is not affiliated with Microsoft or Anthropic. Excel and Windows are trademarks of Microsoft, Claude is a trademark of Anthropic.</sub>
