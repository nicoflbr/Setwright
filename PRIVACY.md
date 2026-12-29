# Privacy

Setwright is a free hobby project. Everything stays on your PC, except what you send with the functions below. There is no account, no telemetry and no update check.

## On your PC
- **Stored in `Documents\Setwright`, or in the data folder you choose:** plans, workouts, sets, settings, backups and, if you use the journal, pain values and notes. If that folder is synced by OneDrive or a similar service, that service has these files, too.
- **Stored in `%LOCALAPPDATA%\Setwright`:** the profile of the app window and an error log. A chosen data folder is noted in the registry (`HKCU\Software\Setwright`).
- **Delete:** the uninstaller removes the program and the window profile, and asks whether to delete your plans and log.
- The server of the app window only accepts connections from your own PC and refuses requests from other web pages.

## Phone as a remote control (off by default)
After you click *Connect a phone*, Setwright also listens in your local network while it is open. A phone with the QR code sees your plans' names, the running workout with targets, results, notes and last values, and can control it. After a workout it can also fetch the story image of that workout, which never contains pain or notes. The image has a random address and is kept in memory only, until the next one, until you switch the connection off or until Setwright closes. The phone cannot open files, past workouts or settings. The connection is protected by a secret key in the link, but it is not encrypted (HTTP), so use it only in a network you trust. *New code* locks out phones that were connected before, *Switch off* closes the connection. The phone stores only its choices for sound and screen.

## Sending a story image to your phone
While a QR code is valid, Setwright offers exactly this one image in your local network, under a random link, unencrypted (HTTP), for at most ten minutes. Anyone in the same network who has the link could open it. Pain values and notes are never on the images.

## Coach (optional)
Only when you click *Send and review*, Setwright passes the chosen plan, recent results, the last six journal entries (pain values, places, notes) and your coach profile to Claude Code on your PC. Claude Code sends them to **Anthropic** (USA) with your own account. Pain values can be health data: leave the coach alone or switch it off in the settings if you do not want to share them. Anthropic's privacy policy applies: https://www.anthropic.com/legal/privacy

## Contact
GitHub issues: https://github.com/nicoflbr/Setwright/issues

Last change: 2026-12-29
