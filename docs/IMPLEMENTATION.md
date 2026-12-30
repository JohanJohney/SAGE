# S.A.G.E. v1.0.0: implementation status

Status key
- [x] built and verified by automated tests (unit or end-to-end in the real app)
- [~] built; part of it is not verified or not built (the gap is stated)
- [ ] not built

## Test results (run `npm test`, about three minutes)
- 167 unit tests (pure logic).
- 394 end-to-end checks across 12 suites that drive the real Electron app in throwaway profiles:
  baseline 23, data-safety 21, import-export 28, progression 29, focus 29, app-api 45, startup 11, ui 116, onboarding 41, security 19, widget 25, xp-farming 7.
- Latest run: every suite passed. Tests use throwaway profiles and never touch real user data.
- The packaged exe was smoke-tested in an isolated profile: wallpaper, logo, Manrope font, all 11 screens and the host API load.
- Not covered by automation: how the design looks to a human eye. Screenshots were reviewed by hand at desktop and phone width,
  dark and light, but visual polish is a judgement, not a test result.

## Project history
S.A.G.E. started as a single-page Electron planner whose data had no version field and no automated tests. Version 1.0.0 adds versioned data with safe migration, the engines and screens listed below, and the test suites above.

## First-run setup & tour
- [x] New installs open a setup wizard: name, habits, first tasks, a six-slide tour, then a morning nudge time and optional exams. Skip Setup gives a working default planner; Back keeps answers; a name is required unless skipped; the tour can be replayed from Settings > About (41 end-to-end checks in `tests/e2e/onboarding.js`)
- [x] Existing installs keep their data and do not see the full wizard. An install that never saved a name gets a one-time welcome (name and tour). Settings > About can start setup over after saving a restore point

## Design (new koi pond identity)
- [x] Koi-pond palette and wallpaper (desktop and phone), rounded koi app icon (tile corners 22.5%), new logo in the sidebar
- [x] Glass panels, Manrope, Title Case with "&", hover-reveal title bar, acronym on the date line,
  level names, alerts in the sidebar, editable habits, drag-reorder, floating widget and desktop mode
- [x] Light / Dark / Follow System, five glass presets, opacity/blur sliders (live preview), text size (whole-window zoom),
  high contrast, reduce motion, large controls, confetti and sound off switches, reset to defaults; the choice is cached so there is no flash of the wrong theme
- [x] Sidebar on desktop, bottom tab bar on phone widths; no sideways scrolling at 1400/900/430 px (tested)

## Data safety
- [x] Schema versioning and migration, pre-migration backup, newer-version data refused, nothing deleted
- [x] Atomic writes, file mirror with automatic recovery
- [x] Daily automatic backup; retention 7 daily / 4 weekly / 3 monthly; manual backups never auto-removed; safety backups before migrate/import/restore/delete
- [x] Checksums, restore, delete, open folder, change folder; backup failure raises an Alert
- [~] JSON import/export: validate, preview, replace/merge, dedupe, backup first (all tested). The automatic rollback branch exists but no test forces it to fail. The native folder/file pickers need a person and were not clicked
- [x] CSV exports with formula-injection protection; scheduled exports (off by default)
- [x] Settings screen: restore points, Back Up Now (tested), import/export/auto-export/hidden history sections present (tested for presence)

## Tasks
- [x] Categories, descriptions, notes (auto-save), safe clickable links (`javascript:` refused), subtasks, deadlines with countdown pills and urgency colours, reminders (quiet hours)
- [x] Priority highlighting: colour strip + labelled badge with icon (not colour alone); 2x XP badge
- [x] Task details panel and the full Add Task form
- [x] Upcoming Deadlines list on Today

## Focus
- [x] Engine and runtime (timestamp based, pause/resume, stopwatch, Just Start, sleep-safe, crash recovery)
- [x] Focus screen: duration picker, ring timer, Pause/Resume, End, Minimal and Fullscreen, break picker (5/10/15/20/30/custom) with Extend / Return / End, recovery prompt
- [x] Desktop widget: move by dragging the header, resize from the corner (remembered, limits, reset by double-click); Title Case for headings/labels/buttons and sentence case elsewhere (`ui/typography.js`, 5 unit tests)
- [x] Sidebar switch to turn the widget Off, or on as the Island or the Desktop card; widget state resent on load and periodically; desktop-mode hover lift over the desktop layer (9 checks in `tests/e2e/widget.js`; the hover lift is tested with a simulated probe, not with a real desktop covering the widget)
- [x] Widget: collapsed countdown chip, expanded focus panel with Pause/Resume/End (tested against the same timer the app uses), Start Focus, Just Start
- [x] Finishing a timer never completes a task or awards task XP
- [~] Notifications use the system sound; no custom sound file. Windows notification action buttons are NOT built (Electron does not support them reliably); the same actions are on the Focus screen and the widget

## Academics
- [x] Courses page (cards, forms, dialogs with focus trap and Esc), semester card with countdown, study log, delete-detaches confirmation
- [x] Exams link to a Course (picker, or automatic match on course code/name); generated study tasks belong to the course (tested)

## Progression
- [x] XP ledger (live XP always equals starting balance + ledger), 40 achievements, daily quests with one reroll, reversible quest rewards
- [x] Achievements page with filters, rarity, progress; quest fold on Today and on the page
- [x] Celebrations: a ripple card for unlocks and records, only a small toast during a focus session. A first-ever value is never celebrated as a "record"
- [~] No custom sound or hand-drawn badge art: badges use icons and rarity colours

## Statistics
- [x] Stats page: overview with comparison, records, XP chart (modes, sources, level-up markers), heatmap (click opens that day in History), task/rollover/focus/academic/habit sections, range filters
- [~] Not recorded before the upgrade, so reported as unavailable: tasks created/deleted, per-day habit schedules, XP by source. No large-data benchmark

## History
- [x] Search with highlighted match and "In notes / In description" excerpts, filters, sorts, expandable detail, actions menu
- [x] Hide (default; XP untouched) vs permanent delete with preview, safety backup and recalculation (tested end to end)
- [~] Records from before the upgrade keep only titles; their XP cannot be recovered and the preview says so

## Personalisation, Windows and settings
- [x] Quote card (another, favourite, switch off), Light/Dark/System, glass, text size, accessibility (all tested)
- [~] Windows startup: options and saving are tested, but the real login-item registration is SIMULATED in tests so it has not been verified on this machine. A portable build has no uninstaller; turning the option off removes the entry
- [x] Settings: 10 sections (General, Appearance, Focus, Notifications, Gamification, Academics, Tasks, Widget, Data & Backups, About)
- [x] Installer (NSIS, per-user, shortcuts, uninstaller that keeps your data) alongside the portable `.exe`. Verified by a silent install into a temp folder, launching the installed app, and a silent uninstall that removed the files, shortcuts and registry entry. The installer's on-screen wizard pages were not clicked through. Neither file is code-signed

## Conflicts / decisions
1. Old XP has no per-transaction history. The existing balance became `xpBase`; only new transactions enter the ledger.
2. Achievements and daily-quest rewards are both reversible: if the work behind an achievement is undone or deleted, the achievement and its XP are taken back, and earning it again pays it again (once).
3. Merge-import never changes XP/achievements/quests (prevents duplicate rewards). Replace takes everything from the file.
4. Habit creation dates were never stored, so habit statistics start at the first check-in.
5. "Start of week" was left out on purpose: nothing uses it, and a setting with no effect would be fake.
6. Permanent delete never lets XP go below zero, so the balance and the ledger always agree.