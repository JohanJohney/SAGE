# Electron upgrade report (branch `maintenance/electron-upgrade`)

## Versions

| | Before | After |
| --- | --- | --- |
| Electron | 33.4.11 | **45.8.3** (current stable) |
| electron-builder | 25.1.8 | **26.18.1** |
| Chromium / Node inside the app | from Electron 33 | from Electron 45 |
| Portable exe | about 72 MB | about 107 MB |
| Supported Node for development | 26 only worked by accident, 24 untested | **22.12 or newer; 24 LTS recommended** (`.nvmrc`) |

The jump crosses 12 Electron major versions. The official breaking-change list for 34 to 45 was reviewed. The items that touch this app:

- **42: the `electron` package no longer downloads its binary in a postinstall script.** It downloads on first use (`npm start`, or `require('electron')`). The test harness was changed to resolve Electron that way; `package.json` no longer needs `allowScripts`.
- **45: sandboxed preload scripts lost `Buffer`, `setImmediate` and the `events`/`timers`/`url` shims.** The two preloads only use `contextBridge` and `ipcRenderer`, so they are unaffected.
- **44: 32-bit Windows removed.** The build now states `--x64` explicitly.
- **44: renderer `clipboard` module removed.** The app uses the standard web clipboard API, which is unaffected.
- Everything else in that range concerns macOS, Linux, offscreen rendering, printing, session storage quotas or APIs the app does not use.

The jump was made in one step because the full test suite (below) passed on the new version; no intermediate version was needed.

## Clean installation issue ("npm ci" left Electron without its binary)

**Cause (verified, not assumed).** Electron 33's installer unpacks its download with `extract-zip` 2.0.1, which depends on `yauzl` 2.10 and `fd-slicer` 1.1.0 (last published 2023). `fd-slicer` marks its stream as `destroyed = true` just before it ends it. Node 24 tolerates that; **Node 26's streams treat a destroyed stream as finished and never emit `end`**. The unzip step waits forever, the event loop empties, and Node exits with code 0 and no message, so `npm ci` looks successful but `node_modules/electron/dist` is almost empty. This was reproduced in isolation: a pure Node stream demo behaves differently on 24 and 26, fd-slicer piped into zlib stalls on 26 only, and a clean checkout got `electron.exe` on Node 24 but not on Node 26.

**Fix.** Electron 45 no longer uses that code (it ships its own `@electron-internal/extract-zip`). Verified from a clean `git clone`, empty Electron cache, on both Node 24.24.0 and Node 26.14.0: `npm ci` then `npm start` opens the app with no manual steps (the binary downloads on first start).

**Also found by testing on Node 24.** `node --test tests/unit/` (a directory argument) fails on Node 24; the scripts now use the glob `tests/unit/*.test.js`, which works on 24 and 26.

## npm audit

| | Before | After |
| --- | --- | --- |
| Total | 18 (1 critical, 13 high, 4 moderate) | **8 (1 high, 7 moderate)** |
| In what ships inside the app (`npm audit --omit=dev`) | 0 | **0** |
| Electron itself | high (many advisories for versions up to 42.11) | **none** |

All remaining findings are **development/build tools only**, not shipped in the exe:

- `tar` 7.5.24 (high), used by `node-gyp` inside electron-builder to unpack archives. The only fix is a major version (`tar` 8) that `node-gyp` 12 does not support, and S.A.G.E. has no native modules, so that code path never runs while building. Left as is and documented.
- `minimatch`, `semver` and the electron-builder packages that depend on them (moderate): denial-of-service weaknesses when parsing hostile patterns or versions. `npm audit` offers a "fix" that downgrades electron-builder to 25.1.0, which would bring back the 18 findings, so it was not applied.
- `npm audit fix --force` was **not** used.

Dependencies changed: `electron` 33.4.11 to 45.8.3; `electron-builder` 25.1.8 to 26.18.1 (and its transitive packages, see `package-lock.json`). Nothing else was added. One unapproved install script remains in the dev tree (`electron-winstaller`, used only for Squirrel installers, which this project does not build).

## Security review of the Electron configuration

Already in place and confirmed by tests: `contextIsolation: true`, `sandbox: true`, no Node integration, all code and assets local, no remote content, no `webview`.

Added on this branch (each with unit and/or end-to-end tests; the end-to-end checks were also run against the old code and fail there, so they do detect the problems):

1. **External links.** The old handler passed any URL to the operating system, including `file:`, `ms-msdt:`, `javascript:` and custom protocols. Now only `http`, `https` and `mailto` links (without embedded credentials) reach the browser; everything else is dropped.
2. **Navigation.** The main and widget windows can only show pages from the app's own folder. Navigations and redirects elsewhere are blocked; web links open in the browser.
3. **IPC.** All handlers (about 70) now refuse messages that do not come from a page loaded from the app folder.
4. **Permissions.** Only notifications are granted. Location, camera, microphone and clipboard reading are refused.
5. **Content-Security-Policy** on the main page: no network (`connect-src 'none'`), no plugins, no remote scripts, no base or form hijacking. (The widget already had one.) Inline scripts remain allowed because the page is a single inline script.
6. Removed leftover metadata from the page's origin as a web artifact.

Not done, by design: the DevTools shortcut is still available, and the remote-debugging port is only opened if someone launches the app with that command-line flag (the tests do).

## Bugs the upgrade exposed (fixed, with regression coverage)

- **Start-up race.** The app started before its own screens had finished loading. Electron 33's slower IPC hid it; Electron 45 exposed it (the setup wizard failed with "SageUI.onboard is not a function"). The app now starts after all scripts have run.
- **Stale Today page.** Changing a setting that affects Today (for example the daily quote) and then opening Today showed the old content until something else redrew it. Opening Today now redraws it. The existing quote test caught this.
- **Test harness flake.** A page reload during a test command could crash the suite; the harness now tolerates it (six repeat runs clean).

## Tests

| Suite | Result |
| --- | --- |
| Unit | 159 / 159 (was 154; +5 security) |
| baseline | 23 / 23 |
| data-safety | 21 / 21 |
| import-export | 28 / 28 |
| progression | 29 / 29 |
| focus | 29 / 29 |
| app-api | 45 / 45 |
| startup | 11 / 11 |
| ui | 110 / 110 |
| onboarding | 28 / 28 |
| security (new) | 19 / 19 |
| **End-to-end total** | **343 / 343** (was 324) |

The complete `npm test` chain passes on Node 24.24.0 (exit code 0, 208 s), and the suites also pass on Node 26.14.0.

## Packaging and data

- `npm run dist` builds `S.A.G.E 1.0.0.exe` (portable, x64, 106.5 MB) with the right version and copyright metadata. Tested from a clean profile: setup wizard, glass blur, wallpaper, font, widget window present.
- **Data migration.** An isolated copy of the existing application data (made without touching the original) was opened with the new exe. Schema, setup flag, XP, tasks, habits, exams, history, ledger, achievements, courses and sessions matched exactly before and after, the setup wizard did not appear, all 11 screens opened, and XP reconciled with the ledger. The older-format (v1) upgrade path is covered by the data-safety suite on Electron 45.

## Needs a person (not verified by automation)

System tray menu and icon; the Ctrl+Alt+W global shortcut; desktop-widget mode staying behind other windows; a real Windows toast notification appearing; Start with Windows actually registering (simulated in tests); the look of glass transparency on your monitor.
