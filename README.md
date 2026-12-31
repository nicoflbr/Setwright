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
  <a href="#why-setwright">Why Setwright</a> ·
  <a href="#features">Features</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#documentation">Documentation</a>
</p>

![A running workout: current exercise, set, rest timer and last results](docs/images/workout.png)

## Why Setwright

Most training apps live on a phone, behind an account, with your plan locked inside. Setwright turns that around: the PC does the work, the plan is a file you own, and the phone is an optional remote.

What you will rarely find in one program:

- **Your Excel file is the plan.** Not an import and not an export: app and Excel work on the same workbook, and your formatting stays.
- **PC and phone as one.** Big screen across the room, phone in your hand, both live on the same workout. No app to install, no account, no cloud in between.
- **Made for holds as well as reps.** Seconds are real results: a countdown to get into position, a tone at the target, and ladders from tuck to full planche.
- **It tells you when to move on.** Goals count only at the same weight and the same target, so a trend means something.
- **A coach that has to ask.** Claude can review your plan, but every change is shown first and nothing is sent unless you start it.

| | Setwright | Typical phone app | Plain spreadsheet |
|---|---|---|---|
| Guides you set by set, with rest and hold timers | ✅ | Usually, holds less often | ❌ |
| Plan stays an ordinary Excel file | ✅ | Rarely | ✅ |
| Works without account and cloud | ✅ | Some | ✅ |
| Follow the workout on PC and phone at once | ✅ | Rarely | ❌ |
| Free, without locked features | ✅ | Some | ✅ |
| Works at the gym without your PC | ❌ | ✅ | With effort |
| Exercise videos, friends, watch app | ❌ | Often | ❌ |

**When something else fits better:** if you train in a gym away from your PC, or want videos, a community or a watch app, take a phone app. Setwright is for people who train near a computer and want to own their plan and their numbers.

## Features

- **Guided workouts.** One screen with the exercise, target, cue, last result and best. Press <kbd>Space</kbd> after a set: it is logged and the rest timer starts.
- **Your phone as a remote.** Scan a QR code once and see the exercise, the rest and what comes next on your phone. Log sets, change reps and weight, start and finish there. The PC only has to be on.
- **Timers you can hear.** Rest timer with a countdown, hold timer for planks and planches with time to get into position, stopwatch, tempo ticks for slow repetitions ("3 sec down, 1 sec hold"), and the time per block and workout.
- **Plan editor, Excel inside.** Build plans in the app with blocks, supersets, rests and notes, or edit the same `.xlsx` file in Excel. Your formatting stays, and every save makes a backup.
- **Clear progression.** Every exercise has a goal, such as 3 × 12. Reach it twice in a row and Setwright tells you to move on.
- **Honest statistics.** Trends compare the same weight only. Bests, totals per movement, progression ladders from tuck to full planche, workouts per month and weeks in a row.
- **Then and now.** Compare your first workout, a date or any number of days ago with today: every exercise, your progressions and all the work in between.
- **Pain journal (optional).** A quick 0 to 10 after training and again a day later, with a warning when it gets too high.
- **Story images.** A clean 1080 × 1920 picture of your workout, your all-time stats or your **year in review** (also as a short animated video), saved, copied or sent to your phone by QR code. A connected phone gets it with one tap after the workout. Pain and notes are never on it.
- **Coach (optional).** Claude reviews your plan and results and suggests changes. You approve each one.
- **Nothing gets lost.** A running workout survives closing the window, and results are kept until they are safely on disk. Deleted a workout or a plan by mistake? Click **Undo**.
- **Forgives mistakes.** `12 reps`, `3x12` and `1:30` are understood, unclear entries are pointed out instead of dropped, and a workout you forgot to finish does not count the whole night.
- **Add a past workout.** Trained without the PC? Enter it later in the history.
- **Up to date if you like.** Check for a new version with one click, or let Setwright update itself when you close it. Off by default.

<p align="center"><img src="docs/images/phone.png" alt="Setwright on the phone: current exercise, rest timer and the whole plan" width="760"></p>

| Plan editor | Exercise history |
|---|---|
| ![Plan editor](docs/images/editor.png) | ![Trend of one exercise](docs/images/exercise.png) |

<p align="center"><img src="docs/images/compare.png" alt="Comparison of the first workout with today" width="760"></p>

<p align="center"><img src="docs/images/story-images.png" alt="Story images: one workout and all-time stats" width="620"></p>

<sub>All screenshots show invented data.</sub>

## Quick start

1. **Download** `setwright-<version>-setup.exe` from the [latest release](https://github.com/nicoflbr/Setwright/releases/latest) and run it. No admin rights needed.<br>
   Windows may show *Windows protected your PC* because the installer is not code-signed: click **More info**, then **Run anyway**.
2. **Pick a plan.** A short introduction helps with the first steps. Three starter plans are included. Change them under **Plans** or create your own.
3. **Press Space** to start, and again after every set. <kbd>?</kbd> shows all keys.

**With your phone:** click **Phone** at the top, then **Connect a phone**, and scan the code. PC and phone have to be in the same Wi-Fi, and Windows may ask once: allow private networks. Add the page to your home screen to find it again.

**Requirements:** Windows 10 or 11 (64 bit) with Microsoft Edge or Google Chrome for the app window. Excel is not needed.

**Update:** click **Check for updates** in the settings, or switch on **Automatic updates** there: new versions are then loaded in the background and installed when you close Setwright, never during a workout. You can also run the setup of the new version yourself. Plans and log stay in any case. **Uninstall:** Windows Settings, *Apps*, *Setwright*. It removes the program completely and asks whether to keep your plans and log.

Every release also has a portable zip: unpack it and start `Setwright.exe`. It can tell you about new versions, but you replace it yourself.

## How it works

```mermaid
flowchart LR
    A["Plans.xlsx<br>one sheet per plan"] <-->|read and edit| B["Setwright<br>local server on 127.0.0.1"]
    B <--> C["App window"]
    B <--> D["CSV log<br>workouts, sets, journal"]
    C <-->|"your Wi-Fi only, off by default"| H["Phone<br>remote control"]
    C --> E["Story image"]
    E -.->|QR code, your Wi-Fi only| F["Phone"]
    B -.->|only when you ask| G["Claude Code<br>plan review"]
    B -.->|"updates, off by default"| I["GitHub releases"]
```

Setwright is a small Python program without third-party libraries. The interface is plain HTML and JavaScript in a window of its own. All files are open formats in `Documents\Setwright` or a folder of your choice, see [Your data](docs/data.md).

## FAQ

**Can I use my own Excel file?** Yes, set its path in the settings. One sheet is one plan, and the columns are found by their titles in English or German. See the [plan format](docs/plan-format.md).

**Can I edit the plan in Excel and in the app?** Yes, but not at the same moment: close the file in Excel before saving in the app. Setwright notices changes made in Excel and never overwrites them unseen.

**When is a goal reached?** When every planned set reaches the top of the target, so 3 × 12 for `8 to 12`. You can set another goal per exercise.

**Why does a trend start again with a new weight?** Because 8 reps with 20 kg are not worse than 12 with 16 kg. Every weight has its own trend.

**Can I use it on my phone?** As a second screen and remote control, yes: in the same Wi-Fi while Setwright is open on your PC. The phone does not work on its own, for example at the gym.

**The phone screen turns off or stays silent.** Tap the page once, so the browser lets it keep the screen on. Sounds are off on the phone until you switch them on in the menu (•••), and an iPhone has to be unlocked and not on silent. If the screen still turns off, choose a longer auto-lock time.

**The phone does not connect at all.** Windows probably treats your Wi-Fi as a public network. At home, open Windows Settings, *Network & internet*, *Wi-Fi*, the properties of your network, and choose *Private network*. Guest networks often block connections between devices.

**The phone finds nothing the next day.** Your router may have given the PC a new address. Open **Phone** and scan the code again, or give the PC a fixed address in the router.

**Does it sync between PCs?** Not by itself, but you can put the data folder into OneDrive or another synced folder in the settings. Use it on one PC at a time.

**The phone cannot open the QR code link.** PC and phone have to be in the same Wi-Fi, and Windows must allow Setwright in private networks. Guest networks often block connections between devices.

**Does it update itself?** Only if you switch that on in the settings. Every download comes from this project's GitHub releases and is checked against the SHA-256 published there before it runs.

**I opened Setwright twice.** The window you opened last goes on, also with a running workout. The other one steps back, so they cannot overwrite each other.

**Is this medical advice?** No. The pain warning is only a reminder. If pain stays, see a doctor.

## Privacy

No account, no telemetry, no cloud. Four functions use a network, and only after you switch them on or start them: the phone connection and sending an image to your phone, both in your own Wi-Fi, the update check, which asks GitHub for the latest version, and the coach, which sends plan, results and journal notes to Anthropic through your own Claude Code. Details in [PRIVACY.md](PRIVACY.md).

## Documentation

- [Plan format](docs/plan-format.md): columns, targets, goals, supersets
- [Your data](docs/data.md): files, backups, own progressions, moving to another PC
- [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE) © 2026 nicoflbr. The installer contains Python, under the [PSF license](https://docs.python.org/3/license.html).

<sub>Setwright is not affiliated with Microsoft or Anthropic. Excel and Windows are trademarks of Microsoft, Claude is a trademark of Anthropic.</sub>
