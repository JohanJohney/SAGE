# S.A.G.E.

**Smart Assistant for Guidance & Efficiency**: a free, offline daily planner for Windows that turns your day into progress. Plan tasks, build habits, run focus sessions, track your courses, and level up as you go. No account, no cloud, no ads.

![Today](docs/screenshots/today.png)

## About this project

S.A.G.E. is a personal project by **Johan Johney**, a mechanical engineering student at NJIT with an interest in aerospace and defense. I built it for fun, to help myself stay on top of my own days, and to share it with anyone else it might help.

It is also a hands-on way to learn how to bring AI tools into an engineering workflow: defining requirements, directing AI-assisted implementation, testing, documenting and releasing a real product.

**AI-assisted development.** S.A.G.E. was built with AI-assisted development tools (the code was written with the help of Anthropic's Claude Code, and the logo and wallpapers were created with OpenAI's ChatGPT image generation under my creative direction). I set the requirements and design direction, reviewed the results, and the project is covered by an automated test suite (see below). It is a personal project, not a professional or commercial product, and it comes with no warranty.

## Features

- **Today**: your list in priority order, with a "Now" task, daily habits, a daily quote, quests, upcoming deadlines and a semester progress card.
- **Tasks**: four priorities (Urgent & Important earns double XP), time estimates, notes, descriptions, subtasks, categories, courses and deadlines with countdowns and reminders. Drag to reorder. Unfinished tasks roll over, and one that rolls over three days in a row gets help to shrink or reschedule it.
- **Focus Mode**: a timer with pause, stopwatch, custom lengths, **Just Start** (five minutes, no pressure) and timed breaks. It keeps running in the tray, survives sleep, and recovers after a crash. Finishing a timer never checks a task off for you.
- **Courses & Exams**: semesters with a countdown, courses with a weekly study goal, a study log, and exam dates that generate study tasks.
- **XP & Progress**: XP for finished tasks, a bonus for clearing the day, eight levels from Rookie to Legend, 40 achievements and three daily quests.
- **Stats & History**: personal records, an XP graph, a year heatmap, weekly review, and searchable history where you can hide a record or delete it permanently (with a preview of what changes).
- **Floating widget**: an always-available island (or a desktop widget behind your windows) with your tasks, habits and focus timer. Ctrl+Alt+W shows or hides it.
- **Make it yours**: Light, Dark or Follow System; glass presets and sliders; text size; high contrast; reduce motion; large controls.
- **Your data is safe**: automatic daily backups, one-click restore, JSON and CSV export, import with preview, and a second copy of your data that recovers automatically.

| Focus | Courses |
| --- | --- |
| ![Focus](docs/screenshots/focus.png) | ![Courses](docs/screenshots/courses.png) |
| **Achievements** | **Light theme** |
| ![Achievements](docs/screenshots/achievements.png) | ![Light theme](docs/screenshots/today-light.png) |

(The screenshots use made-up sample data.)

## Download and install

1. Open the [**Releases** page](https://github.com/JohanJohney/SAGE/releases) and download one of the two files:
   - **`S.A.G.E-Setup-1.0.0.exe`** (recommended): a normal installer. It installs for your user only (no administrator rights needed), adds Start Menu and Desktop shortcuts, and can be removed from Windows Settings. Uninstalling never deletes your planner data.
   - **`S.A.G.E-Portable-1.0.0.exe`**: no installation. Keep it anywhere (a folder, a USB drive) and double-click it.
2. Run it. The installer lets you choose the folder, then offers to start S.A.G.E.
3. The first time you open it, a short setup asks for your name, a few habits and tasks, and shows a tour of what S.A.G.E. does.

Both versions use the same data folder, so you can switch between them without losing anything. The installer is the better choice for daily use: Windows keeps the taskbar icon, the tray icon position and "Start with Windows" settings because the app always lives in the same place. The portable version looks like a new program to Windows on every launch, so its tray icon goes back under the ^ arrow each time.

**Windows may warn you.** The app is not code-signed, so SmartScreen can show "Windows protected your PC". Choose **More info**, then **Run anyway**. You can read all of the source here and build it yourself (below) if you prefer.

Requires Windows 10 or 11 (64-bit).

## Your data and privacy

- Everything stays on your computer. There is no account and nothing is uploaded.
- Planner data lives in `%APPDATA%\S.A.G.E`. Backups are in `%APPDATA%\S.A.G.E\backups` by default (you can change the folder).
- Back up, restore, export and import in **Settings, Data & Backups**. See [docs/DATA.md](docs/DATA.md) for the details.
- Moving to a new computer: export your data in Settings, then import it on the other machine.

## Run from source

**Requirements:** Windows 10 or 11 (64-bit), [Node.js](https://nodejs.org) **24 LTS** (recommended; 22.12 or newer works) and npm 10 or newer (npm 11 ships with Node 24). A `.nvmrc` file is included, so `nvm use` picks Node 24 automatically.

```
git clone https://github.com/JohanJohney/SAGE.git
cd SAGE
npm ci
npm start
```

The first `npm start` downloads the Electron runtime (about 100 MB) and keeps it for later runs, so it needs an internet connection once. Use `npm ci` rather than `npm install` to get exactly the versions in `package-lock.json`.
| Command | What it does |
| --- | --- |
| `npm start` | Runs the app |
| `npm run dist` | Builds the installer and the portable `.exe` into `dist/` |
| `npm run dist:installer` | Builds only the installer |
| `npm run dist:portable` | Builds only the portable `.exe` |
| `npm test` | Runs every unit and end-to-end test (about three minutes) |
| `npm run test:unit` | Runs only the fast unit tests |
| `npm run icons` | Rebuilds the app icon from `design/logo` |

The tests drive the real app in throwaway profiles and never touch your own data.

## Project layout

| Folder | What is in it |
| --- | --- |
| `src/` | The app: `main.js`, the page `S.A.G.E.html`, the widget, preload scripts, icons, fonts, images |
| `src/ui/` | Screens and the design system (`theme.css`, `appearance.js`, one file per screen, `onboarding.js`) |
| `src/core/` | Pure logic with no screen or file access: migrations, XP ledger, achievements, quests, focus timer, stats, history, courses |
| `src/main/` | Main-process services: backups, import/export, focus runtime, Windows startup |
| `tests/` | `unit/` (pure logic) and `e2e/` (drives the real app) |
| `docs/` | `DATA.md` (where data lives, migrations, restore), `IMPLEMENTATION.md` (status), release notes and screenshots |
| `design/` | Logo and wallpaper sources |
| `tools/` | Icon builder and the script that regenerates the README screenshots |

More: [CHANGELOG.md](CHANGELOG.md) and [IMPLEMENTATION.md](docs/IMPLEMENTATION.md) (what is built, what is tested, and what is not).

## Known limitations

- Windows only (64-bit), and not code-signed: SmartScreen will warn about both the installer and the portable file.
- Windows notification buttons (such as "Extend 5 minutes") are not available; use the Focus screen or the widget instead.
- "Start with Windows" is tested with a simulated registration; if it does not work for you, please open an issue.

## Contributing

Issues and pull requests are welcome. Please run `npm test` before opening a pull request, and keep new features local-first (no accounts or servers).

## License

S.A.G.E. uses two licenses, so the code can be shared freely while the visual identity stays recognisably "S.A.G.E.":

| What | License | Short version |
| --- | --- | --- |
| **Source code** | [MIT](LICENSE) | Use, modify and share the code freely, with the license notice. |
| **S.A.G.E. artwork and branding** (logo, koi and frog art, wallpapers, name) | [ASSETS_LICENSE.md](ASSETS_LICENSE.md) | Free to use as part of the official, unmodified app, including when you download, install or build it. Not free to extract, modify, or reuse on their own. If you fork the code, please replace the artwork and use a different name. |
| **Third-party components** (Manrope font, Electron, npm packages) | Their own licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Not owned by this project. |

The artwork was created with AI assistance, so the rights claimed over it are limited to those the law allows. A file-by-file list is in [docs/ASSET_INVENTORY.md](docs/ASSET_INVENTORY.md).