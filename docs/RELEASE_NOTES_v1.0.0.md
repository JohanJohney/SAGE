# S.A.G.E. v1.0.0

The first public release of **S.A.G.E. (Smart Assistant for Guidance & Efficiency)**, a free, offline daily planner for Windows that turns your day into progress.

## Download
- **`S.A.G.E-Setup-1.0.0.exe`** (installer, about 117 MB, recommended): installs for your user only, no administrator rights, Start Menu and Desktop shortcuts, normal uninstall. Uninstalling keeps your planner data.
- **`S.A.G.E-Portable-1.0.0.exe`** (about 107 MB): no installation, keep it anywhere. Same data folder as the installed version.
- Windows 10 or 11, 64-bit.
- The app is not code-signed, so Windows SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
- SHA-256 checksum: see the release page (generated when the file is uploaded).

## Highlights
- **First-run setup**: your name, daily habits, first tasks, and a six-part tour. Replay the tour any time in Settings.
- **Today**: priority-ordered tasks, daily habits, daily quote, quests, upcoming deadlines.
- **Tasks**: priorities (Urgent & Important earns double XP), time estimates, notes, subtasks, categories, courses, deadlines with countdowns and reminders.
- **Focus Mode**: timer, stopwatch, Just Start (5 minutes), breaks, crash and sleep recovery.
- **Courses & Exams**: semesters, courses with weekly goals, study log, exams that generate study tasks.
- **Progress**: XP, eight levels (Rookie to Legend), 40 achievements, daily quests, personal records, XP graph, year heatmap, weekly review.
- **History**: search everything you finished; hide a record or delete it permanently with a preview of the effect.
- **Floating widget** (Ctrl+Alt+W) and tray icon.
- **Personalise**: Light, Dark or Follow System; glass presets; text size; high contrast; reduce motion.
- **Safe data**: automatic daily backups, restore, JSON and CSV export, import with preview. Everything stays on your computer.

## Known limitations
- Windows only (64-bit); not code-signed.
- No Windows notification buttons (use the Focus screen or the widget).
- "Start with Windows" has been tested with a simulated registration only.

## Verification
159 unit tests and 343 end-to-end checks pass (`npm test`).

Full history of changes: [CHANGELOG.md](../CHANGELOG.md).
