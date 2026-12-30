# Data, migrations, backups and restore

## Where your data lives
- The planner: the app's browser storage, key `quest-planner`, in `%APPDATA%\S.A.G.E`.
- A second copy: `%APPDATA%\S.A.G.E\state\current.json` (plus `previous.json`), written atomically after every change.
- Backups: `%APPDATA%\S.A.G.E\backups` (or the folder you choose).
- Backup/export settings: `%APPDATA%\S.A.G.E\data-config.json`.
- Widget position/mode: `%APPDATA%\S.A.G.E\widget.json`.

## Schema versions and migrations
The saved data carries a version number `v`. Data saved before this upgrade has none and is treated as version 1.
On launch, if the data is older than the app expects:
1. a safety backup of the untouched data is written first (`sage-pre-migration-*.json`),
2. the data is upgraded by adding new empty fields. Nothing is deleted or rewritten; unknown fields are kept,
3. the upgraded data is saved.
Existing XP becomes the starting balance (`xpBase`). Past XP transactions are NOT invented; the ledger starts empty.
Habits keep no made-up creation date. Data from a NEWER app version is never modified: the app shows an alert and refuses to save over it.

## Backups
- Automatic: once a day (a few seconds after launch if today's is missing, then checked hourly).
- Manual: any time; never removed automatically.
- Safety backups are taken before a migration, an import, or a restore (the newest 10 are kept).
- Automatic retention: 7 daily, 4 weekly, 3 monthly (configurable).
- Each file includes a SHA-256 checksum. A damaged backup is refused, never half-restored.
- Every write is atomic (temp file + rename), so a crash cannot leave a broken backup.

## Restore
Restoring first backs up the data it will replace (`sage-pre-restore-*.json`), then replaces your data and reloads.
If anything fails, nothing is changed. A restore never writes into the backup it came from.
To restore by hand: copy a backup file's `data` object into a new JSON file, or use the in-app restore once the Settings screen ships.

## Import / export
- Full export: JSON with schema version, export time and app version.
- CSV: tasks, habit history, study sessions, statistics. Text cells that start with `=`, `+`, `-`, `@`, tab or CR are
  prefixed with `'` so spreadsheets cannot run them as formulas.
- Import accepts exports and backups. It validates the file, shows a preview, backs up your data, then applies:
  - Replace: takes everything from the file, including XP.
  - Merge: adds records by id, unions habit check-ins, merges history by date. It never changes your XP, levels,
    streaks, achievements or quests, so nothing is rewarded twice. If the same id exists on both sides with different
    content, your current version is kept and the conflict is listed.
- If applying fails, your previous data is put back.
## XP ledger (added in the upgrade)
- `ledger` is append-only. Each award has a stable key, e.g. `task:<id>:base`, `habit:<id>:<date>`, `cleared:<date>`, `quest:<date>:<id>`, `ach:<id>`.
  A key can only be paid once. Undoing writes a reversal entry that points at the original; the original is never edited.
- `xp` (the balance you see) must equal `xpBase + sum(ledger)`. `xpBase` is the XP you had when you upgraded.
- Tasks done before the upgrade have no ledger entry. Undoing one writes an `adjustment` entry for the same amount.

## Achievements and quests
- Achievements stay unlocked once earned. XP-based ones use base task and habit XP only, so rewards cannot chain.
- Quests are per day (`quests[date]`). Their rewards follow the data: if the objective stops being true they are reversed, and restored when true again.

## Focus sessions
- The timer lives in the main process, so it keeps running when the window is minimized or in the tray.
- The running session is saved to `state/focus.json` every couple of seconds. After a crash or power loss the app asks whether to keep
  the recorded time, discard it, or resume. Time while the computer slept is never counted.
- Finished sessions are saved in `sessions` (focus and break records) and queued safely if the page is not ready.