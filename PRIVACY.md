# Privacy

Setwright is a free hobby project. Everything stays on your PC, except what you send with the two functions below. There is no account, no telemetry and no update check.

## On your PC
- **Stored in `Documents\Setwright`:** plans, workouts, sets, settings, backups and, if you use the journal, pain values and notes. If your Documents folder is synced by OneDrive or a similar service, that service has these files, too.
- **Stored in `%LOCALAPPDATA%\Setwright`:** the profile of the app window and an error log.
- **Delete:** the uninstaller removes the program and the window profile, and asks whether to delete your plans and log.
- The local server only accepts connections from your own PC and refuses requests from other web pages.

## Sending a story image to your phone
While a QR code is valid, Setwright offers exactly this one image in your local network, under a random link, unencrypted (HTTP), for at most ten minutes. Anyone in the same network who has the link could open it. Pain values and notes are never on the images.

## Coach (optional)
Only when you click *Send and review*, Setwright passes the chosen plan, recent results, the last six journal entries (pain values, places, notes) and your coach profile to Claude Code on your PC. Claude Code sends them to **Anthropic** (USA) with your own account. Pain values can be health data: leave the coach alone or switch it off in the settings if you do not want to share them. Anthropic's privacy policy applies: https://www.anthropic.com/legal/privacy

## Contact
GitHub issues: https://github.com/nicoflbr/Setwright/issues

Last change: 2026-12-28
