# Changelog

## 1.0.0: first public release

### Updated 31 December 2026 (release files replaced)
- Start with Windows uses a per-user logon task, so S.A.G.E. no longer waits behind other startup apps. The Run registry entry is the fallback; uninstalling removes the task.
- Fixed the startup setting being reported as failed when it had worked.

### Design
- New koi pond look: navy wallpaper (desktop and phone), teal/cyan accents, new logo, rounded koi app icon. Glass panels and Manrope stay.
- Light, Dark and Follow System themes; five glass presets with live opacity/blur sliders; text size; high contrast; reduce motion; large controls.
- Sidebar grouped Daily / Academics / Progress / System; bottom tab bar on phones.

### First run
- Setup wizard for new installs: your name, daily habits, first tasks, a six-part tour of what S.A.G.E. does, and a morning nudge time. Skip Setup is available. The tour can be replayed in Settings > About.
- The planner no longer assumes a name; the greeting uses the one you enter.

### New screens
- Focus (ring timer, breaks, Just Start, minimal and fullscreen), Courses, Stats (records, XP chart, heatmap), Achievements, History (search, hide or permanently delete), Settings (10 sections).
- Today gains a quote card, collapsible Daily Quests, upcoming deadlines, semester card, task detail panel (notes, subtasks, deadline, category, course) and priority badges.
- The widget shows the focus countdown and has Pause/Resume/End, Start Focus and Just Start.

### Engine (with tests)
- Versioned data (schema v2) with safe migration; automatic and manual backups, restore, JSON export/import, CSV, scheduled exports.
- Append-only XP ledger; 40 achievements; daily quests; focus engine with crash recovery; deadlines and reminders; courses, semesters and study tracking; statistics; history delete with recalculation; 110 quotes; Windows startup options.

### Changed
- Project layout: app code in `src/` (`core/`, `main/`, `ui/`).
- Completing a task with open subtasks asks for confirmation. Exam-prep tasks are filed under Academics and can link to a Course.

### Widget, installer and icons
- New **Widget** switch in the sidebar (Off / Island / Desktop) turns the floating widget on, picks its mode, and always shows the real state.
- The widget no longer gets stuck on "Starting..." (its first update could be lost). Its state is now sent again when the page loads and every few seconds.
- Desktop mode: when the mouse is over the widget and the desktop itself is under it, the widget lifts so it can be clicked, then drops back. It never pops over an app window.
- New Windows **installer** (`S.A.G.E-Setup`) alongside the portable exe. Per-user, no administrator prompt, shortcuts, clean uninstall that keeps your data.
- Fixed the plain Electron logo on the taskbar button.
- The tray icon now explains once where Windows hides it.

### Widget and text
- The desktop widget can now be **moved** by dragging its header and **resized** by dragging its corner. Position and size are remembered; double-click the corner to go back to automatic sizing.
- **Capitalisation:** headings, labels, buttons and names use Title Case with small words (of, the, and, to...) left lower case. Descriptions, messages, notes and quotes keep normal sentence case instead of capitalising every word.

- Settings > About has **Start Over With A Fresh Setup**: it saves a restore point first, then opens the full first-time setup again (name, habits, tasks, tour). Appearance settings are kept.
- The invisible corner of the desktop card no longer draws resize lines.

### Fixes
- **Undo now takes back everything.** Undoing a task or habit also takes back any achievement it had earned (and its XP). Before, the achievement XP stayed, and repeated complete-and-undo could even earn "XP in one day" achievements. Redoing pays them again, once.
- Switching the widget between Island and Desktop is now almost instant (about 50 ms instead of 300+ ms plus the page reloading) because it reuses the same window; quick repeated clicks can no longer leave the controls stuck.
- Installs that already have data but never gave a name get a one-time welcome (name and tour); nothing else is changed.

### Security and platform
- Runs on Electron 45 (was 33, which no longer receives security fixes) and builds with electron-builder 26.
- Links open in the browser only if they are http, https or mailto; every other link type and every navigation away from the app is refused.
- Only app pages can talk to the main process, only notifications are permitted, and the main page has a Content-Security-Policy that blocks all network access.
- `npm ci` then `npm start` works on Node 22.12 or newer (24 LTS recommended).

### Fixed while testing
- A first-ever value (for example your first completed task) is no longer celebrated as a "personal record".
- Permanent delete can no longer push XP below the ledger total.
- The Stats heatmap month labels no longer widen the page.
- Opening the setup screen could fail on very fast machines because the app started before its screens had loaded. It now waits.
- Changing a Today-related setting (for example turning the daily quote off) now shows on Today immediately.

### Known limitations
See docs/IMPLEMENTATION.md: no Windows notification buttons, real start-with-Windows registration not verified across a real restart,
no code signing, no custom sound file.