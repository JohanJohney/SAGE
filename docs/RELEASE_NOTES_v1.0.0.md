# S.A.G.E. v1.0.0

The first public release of **S.A.G.E. (Smart Assistant for Guidance & Efficiency)**, a free, offline daily planner for Windows that turns your day into progress.

## Download

| File | Size | Use it if |
| --- | --- | --- |
| **`S.A.G.E-Setup-1.0.0.exe`** (recommended) | 117 MB | You want a normal install: your user only, no administrator rights, Start Menu and Desktop shortcuts, standard uninstall. Uninstalling keeps your planner data. |
| **`S.A.G.E-Portable-1.0.0.exe`** | 107 MB | You want no installation. Keep it anywhere. It uses the same data folder as the installed version. |

Windows 10 or 11, 64-bit.

**Windows may warn you.** These files are not code-signed, so SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**.

### SHA-256 checksums

```
0F1F70FCF8BE0C945334AF0C6E8C77ECBDB391FB94B201FE40179F6961C14D68  S.A.G.E-Setup-1.0.0.exe
579DB7EF33EC27795C40B02FDA2318C972941384358C197753A38649BBC96E26  S.A.G.E-Portable-1.0.0.exe
```

To check a download, run `Get-FileHash .\S.A.G.E-Setup-1.0.0.exe` in PowerShell and compare the result.

## Updated 31 December 2026

The v1.0.0 files were replaced. If you downloaded them earlier, download them again and run the installer over your copy.

- **Start with Windows** now starts S.A.G.E. with a logon task, so it no longer waits behind your other startup apps.
- Fixed the startup setting being reported as failed when it had worked.

## Highlights

- **First-run setup**: your name, daily habits, first tasks, and a six-part tour. Replay the tour any time in Settings.
- **Today**: priority-ordered tasks, daily habits, daily quote, quests, upcoming deadlines.
- **Tasks**: priorities (Urgent & Important earns double XP), time estimates, notes, subtasks, categories, courses, deadlines with countdowns and reminders.
- **Focus Mode**: timer, stopwatch, Just Start (5 minutes), breaks, crash and sleep recovery.
- **Courses & Exams**: semesters, courses with weekly goals, study log, exams that generate study tasks.
- **Progress**: XP, eight levels (Rookie to Legend), 40 achievements, daily quests, personal records, XP graph, year heatmap, weekly review.
- **History**: search everything you finished; hide a record or delete it permanently with a preview of the effect.
- **Floating widget** (Ctrl+Alt+W): a small island on top of your windows, or a card on the desktop that you can move and resize.
- **Personalise**: Light, Dark or Follow System; glass presets; text size; high contrast; reduce motion.
- **Safe data**: automatic daily backups, restore, JSON and CSV export, import with preview. Everything stays on your computer.

## Upgrading from an earlier build

Your data stays in `%APPDATA%\S.A.G.E`. Older data is backed up before it is converted. If you never entered a name, you get a short one-time welcome.

## Known limitations

- Windows only (64-bit); not code-signed.
- No Windows notification buttons (use the Focus screen or the widget).
- "Start with Windows" has not been verified across a real restart by the automated tests.

## Licensing

Source code: MIT. S.A.G.E. artwork and branding: see [ASSETS_LICENSE.md](https://github.com/JohanJohney/SAGE/blob/main/ASSETS_LICENSE.md). Third-party components: see [THIRD_PARTY_NOTICES.md](https://github.com/JohanJohney/SAGE/blob/main/THIRD_PARTY_NOTICES.md).

## Verification

168 unit tests and 394 end-to-end checks pass (`npm test`).

Full history of changes: [CHANGELOG.md](https://github.com/JohanJohney/SAGE/blob/main/CHANGELOG.md).
