const { app, BrowserWindow, Menu, Tray, shell, screen, ipcMain, nativeImage, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const Startup = require('./core/startup.js');
const Security = require('./security.js');

/* Windows ties the taskbar icon, name and notifications to this ID. Runs from source (npm start, the tests) are plain electron.exe, and Electron then drops an "Electron" Start Menu shortcut with this ID; Windows would use that shortcut's atom logo for the real app's taskbar button. So only the installed or portable app uses the real ID, and the automated tests set none. */
if (process.env.SAGE_TEST !== '1') app.setAppUserModelId(app.isPackaged ? 'com.sage.planner' : 'com.sage.planner.dev');

/* Every IPC handler below (and in main/*.js) only answers pages loaded from this app's own folder. */
Security.guardIpc(ipcMain, __dirname);

/* Links go to the default browser only if they are plain web or mail links. In automated tests nothing is opened: the URL is logged to a file instead. */
function openExternal(url) {
  if (!Security.isSafeExternalUrl(url)) return false;
  if (process.env.SAGE_TEST === '1') { try { fs.appendFileSync(path.join(app.getPath('userData').replace(/\.+$/, ''), 'external-opened.log'), url + '\n'); } catch (e) {} return true; }
  shell.openExternal(url);
  return true;
}
/* Keeps a window on the app's own pages: web links open in the browser, everything else is refused. */
function lockNavigation(wc) {
  wc.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  const guard = (e, url) => { if (Security.isTrustedAppUrl(url, __dirname)) return; e.preventDefault(); openExternal(url); };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  wc.on('will-attach-webview', e => e.preventDefault());
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

const ICON_ICO = path.join(__dirname, 'icon.ico');
const ICON_PNG = path.join(__dirname, 'icon.png');
/* Windows can only read a window icon from a real file, not from inside app.asar. Passing the path gave the plain Electron logo on the taskbar and in Alt-Tab, so hand Electron an image object instead. */
const APP_ICON = (() => { const i = nativeImage.createFromPath(ICON_ICO); return i.isEmpty() ? nativeImage.createFromPath(ICON_PNG) : i; })();

let win = null, widget = null, tray = null, pollTimer = null, host = null, focusRt = null;
let quitting = false;

/* ---------- saved widget settings (position + on/off) ---------- */
// the folder is called "S.A.G.E." and Windows drops the trailing dot, so strip it ourselves or reads/writes fail
const cfgFile = () => path.join(app.getPath('userData').replace(/\.+$/, ''), 'widget.json');
// mode: 'island' = floating pill on top of everything, 'desk' = card that stays on the desktop behind windows
const cfg = { visible: true, mode: 'island', island: { cx: null, y: null }, desk: { x: null, y: null }, trayHintShown: false };
function loadCfg() {
  try {
    const s = JSON.parse(fs.readFileSync(cfgFile(), 'utf8'));
    if (s.cx != null && !s.island) s.island = { cx: s.cx, y: s.y }; // older single-position file
    delete s.cx; delete s.y;
    Object.assign(cfg, s);
  } catch (e) {}
}
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch (e) {} }

/* ---------- main window ---------- */
function createWindow(showWindow = true) {
  win = new BrowserWindow({
    show: showWindow,
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 500,
    backgroundColor: '#030303',
    title: 'S.A.G.E.',
    icon: APP_ICON,
    autoHideMenuBar: true,
    frame: false, // no grey Windows title bar; a slim one slides in when the mouse nears the top (see app-preload.js)
    webPreferences: { preload: path.join(__dirname, 'app-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'S.A.G.E.html'));
  lockNavigation(win.webContents);   // web links open in the browser; nothing else can be navigated to or opened
  // closing the window keeps the widget (and reminders) alive if the widget is showing
  win.on('close', (e) => {
    if (!quitting && widget && widget.isVisible()) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; if (!quitting) app.quit(); });
}

/* title bar: show it while the cursor is within 44px of the window's top edge */
let barShown = false;
function trackBar() {
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return;
  const p = screen.getCursorScreenPoint(), b = win.getBounds();
  const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + 52;
  if (inside !== barShown) { barShown = inside; win.webContents.send('win:bar', inside); }
}
ipcMain.handle('win:state', () => (win && !win.isDestroyed() ? { visible: win.isVisible(), minimized: win.isMinimized(), maximized: win.isMaximized() } : { visible: false, minimized: false, maximized: false }));
ipcMain.handle('widget:get', () => ({ visible: !!(widget && widget.isVisible()), mode: cfg.mode }));
ipcMain.handle('widget:setMode', (e, m) => { setMode(m === 'desk' ? 'desk' : 'island'); return true; });
ipcMain.handle('widget:setVisible', (e, v) => { setWidgetVisible(!!v); return true; });
ipcMain.on('win:zoom', (e, f) => { f = Number(f); if (win && !win.isDestroyed() && f >= 0.8 && f <= 1.6) win.webContents.setZoomFactor(f); });
ipcMain.on('win:fullscreen', (e, on) => { if (win && !win.isDestroyed()) win.setFullScreen(!!on); });
ipcMain.on('win:min', () => { if (win) win.minimize(); });
ipcMain.on('win:max', () => { if (win) (win.isMaximized() ? win.unmaximize() : win.maximize()); });
ipcMain.on('win:close', () => { if (win) win.close(); });

function showMain() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/* ---------- floating widget (two modes) ---------- */
const COLLAPSED = { w: 300, h: 48 };
const DESK_SIZE = { w: 340, h: 300 };
const isDesk = () => cfg.mode === 'desk';

function onScreen(x, y) {
  return screen.getAllDisplays().some(d => x >= d.bounds.x && x < d.bounds.x + d.bounds.width && y >= d.bounds.y && y < d.bounds.y + d.bounds.height);
}

/* Windows helper (one long-running PowerShell) used to place the desktop widget in the z-order and to ask what is under the mouse */
const WinHelper = require('./main/winhelper.js');
const winHelper = WinHelper.create();
const widgetHwnd = () => { const b = widget.getNativeWindowHandle(); return b.length >= 8 ? b.readBigUInt64LE(0).toString() : String(b.readUInt32LE(0)); };
let deskRaised = false;

/* push the desktop widget under every other window (it stays above the wallpaper) */
function sendToBottom() {
  if (process.platform !== 'win32' || !widget || widget.isDestroyed() || !isDesk()) return;
  deskRaised = false;
  try {
    const hwnd = widgetHwnd();
    winHelper.bottom(hwnd).then(r => {
      if (r !== null) return;            // helper did it
      const ps = `Add-Type 'using System;using System.Runtime.InteropServices;public class Z{[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int cx,int cy,uint f);}';` +
        `[Z]::SetWindowPos([IntPtr]::new(${hwnd}),[IntPtr]1,0,0,0,0,0x13)|Out-Null`;
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true }, () => {});
    });
  } catch (e) {}
}

/* Desktop mode keeps the widget below your windows. When the mouse is over it and the thing under the mouse is the desktop itself
   (wallpaper or icons, which would swallow the click), lift the widget so it can be used; put it back a moment after the mouse leaves.
   Over an app window nothing happens, so the widget never pops over your work. */
let deskHoverSince = 0, deskLeaveAt = 0, deskBusy = false;
async function trackDesk() {
  if (deskBusy || process.platform !== 'win32' || !widget || widget.isDestroyed() || !isDesk() || !widget.isVisible()) return;
  const test = global.__sageTest || {};
  const p = test.cursor || screen.getCursorScreenPoint(), b = widget.getBounds(), now = Date.now();
  const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  if (!inside) {
    deskHoverSince = 0;
    if (deskRaised) { if (!deskLeaveAt) deskLeaveAt = now; else if (now - deskLeaveAt >= 1200) { deskLeaveAt = 0; sendToBottom(); } }
    return;
  }
  deskLeaveAt = 0;
  if (deskRaised) return;
  if (!deskHoverSince) { deskHoverSince = now; return; }
  if (now - deskHoverSince < 250) return;
  deskBusy = true;
  try {
    const hwnd = widgetHwnd();
    const under = test.probe ? { hwnd: '0', cls: test.probe } : await winHelper.at(p.x, p.y);
    if (under && under.hwnd !== hwnd && WinHelper.DESKTOP_CLASSES.has(under.cls)) {
      await winHelper.topmost(hwnd); deskRaised = true;
      if (test.log) test.log.push('raised over ' + under.cls);
    }
  } finally { deskBusy = false; }
}

/* what the widget page needs to know: the mode, and whether the desktop card has a size chosen by the user */
const modeInfo = () => ({ mode: cfg.mode, sized: !!(cfg.desk && cfg.desk.w) });

/* where the widget goes in a given mode (remembers each mode's own position) */
function widgetPlace(desk) {
  const wa = screen.getPrimaryDisplay().workArea;
  let x, y, w, h;
  if (desk) {
    w = cfg.desk.w || DESK_SIZE.w; h = cfg.desk.h || DESK_SIZE.h;
    x = cfg.desk.x; y = cfg.desk.y;
    if (x == null || y == null || !onScreen(x, y)) { x = wa.x + wa.width - w - 24; y = wa.y + 60; }
  } else {
    w = COLLAPSED.w; h = COLLAPSED.h;
    let cx = cfg.island.cx; y = cfg.island.y;
    if (cx == null || y == null || !onScreen(cx, y)) { cx = wa.x + wa.width / 2; y = wa.y + 10; }
    x = cx - w / 2;
  }
  return { x: Math.round(x), y: Math.round(y), width: w, height: h };
}

function createWidget() {
  const desk = isDesk();
  const { x, y, width: w, height: h } = widgetPlace(desk);
  lastState = '';
  widget = new BrowserWindow({
    x: Math.round(x), y: Math.round(y), width: w, height: h,
    frame: false, transparent: true, hasShadow: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: !desk,
    focusable: false, // clicking it never steals focus from the program you are using
    show: false,
    icon: APP_ICON,
    title: 'S.A.G.E. widget',
    webPreferences: { preload: path.join(__dirname, 'widget-preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  lockNavigation(widget.webContents);
  if (!desk) widget.setAlwaysOnTop(true, 'screen-saver');
  widget.loadFile(path.join(__dirname, 'widget.html'), { query: { mode: desk ? 'desk' : 'island' } });
  const me = widget;
  widget.webContents.on('did-finish-load', () => { if (widget === me) { me.webContents.send('widget:mode', modeInfo()); lastState = ''; pollState(); } });
  widget.once('ready-to-show', () => { me.showInactive(); sendToBottom(); pollState(); });
  widget.on('closed', () => { if (widget === me) widget = null; });
}

function setWidgetVisible(v) {
  cfg.visible = v; saveCfg();
  if (v) {
    if (!widget) createWidget(); else { widget.showInactive(); sendToBottom(); pollState(); }
  } else if (widget) {
    widget.hide();
    if (!win || !win.isVisible()) showMain(); // never leave the app running with nothing visible
  }
  buildTray();
}

/* Switching mode reuses the same window: resize, move, change the always-on-top level and tell the page. (Destroying and re-creating it took a second or two and could leave buttons dead when clicked quickly.) */
function setMode(m) {
  m = m === 'desk' ? 'desk' : 'island';
  const changed = cfg.mode !== m;
  cfg.mode = m; cfg.visible = true; saveCfg();
  if (!widget || widget.isDestroyed()) { widget = null; createWidget(); buildTray(); return; }
  if (changed) {
    const desk = m === 'desk';
    deskRaised = false; deskHoverSince = 0; deskLeaveAt = 0;
    if (desk) widget.setAlwaysOnTop(false); else widget.setAlwaysOnTop(true, 'screen-saver');
    widget.setBounds(widgetPlace(desk));
    widget.webContents.send('widget:mode', modeInfo());
    lastState = ''; pollState();
  }
  widget.showInactive();
  if (isDesk()) sendToBottom();
  buildTray();
}

/* live state from the real app, so the widget always agrees with it */
const STATE_JS = `(() => { try { const s = window.__sageBridge && window.__sageBridge.state(); return s ? JSON.stringify(s) : null; } catch (e) { return null; } })()`;

let lastState = '', lastSent = 0;
async function pollState() {
  if (!widget || widget.isDestroyed() || !win || win.isDestroyed()) return;
  try {
    const s = await win.webContents.executeJavaScript(STATE_JS);
    if (s && (s !== lastState || Date.now() - lastSent > 4000) && widget && !widget.isDestroyed()) {
      lastState = s; lastSent = Date.now();
      widget.webContents.send('state', JSON.parse(s));
    }
  } catch (e) {}
}

let dragStart = null;
ipcMain.on('widget:resize', (e, w, h) => {
  if (!widget) return;
  if (isDesk() && cfg.desk && cfg.desk.w) return;             // the user picked this size
  w = Math.max(200, Math.min(600, Math.round(w)));
  h = Math.max(40, Math.min(760, Math.round(h)));
  const b = widget.getBounds();
  if (b.width === w && b.height === h) return;
  const wa = screen.getDisplayMatching(b).workArea;
  // island grows from its centre; the desktop card grows down and to the right from its corner
  let x = isDesk() ? b.x : Math.round(b.x + (b.width - w) / 2);
  x = Math.min(Math.max(x, wa.x), wa.x + wa.width - w);
  const y = Math.min(b.y, wa.y + wa.height - h);
  widget.setBounds({ x, y, width: w, height: h });
});
ipcMain.on('widget:drag-start', () => { if (widget) dragStart = widget.getBounds(); });
ipcMain.on('widget:drag-move', (e, dx, dy) => {
  if (!widget || !dragStart) return;
  widget.setBounds({ x: Math.round(dragStart.x + dx), y: Math.round(dragStart.y + dy), width: dragStart.width, height: dragStart.height });
});
ipcMain.on('widget:drag-end', () => {
  if (!widget) return;
  const b = widget.getBounds();
  if (isDesk()) cfg.desk = { ...cfg.desk, x: b.x, y: b.y }; else cfg.island = { cx: b.x + b.width / 2, y: b.y };
  saveCfg();
  dragStart = null;
  sendToBottom();
});
/* resizing the desktop card by dragging its corner; the size is remembered. Double-clicking the corner goes back to automatic sizing. */
let rzStart = null;
ipcMain.on('widget:rz-start', () => { if (widget && isDesk()) rzStart = widget.getBounds(); });
ipcMain.on('widget:rz-move', (e, dx, dy) => {
  if (!widget || !rzStart || !isDesk()) return;
  const wa = screen.getDisplayMatching(rzStart).workArea;
  const w = Math.max(260, Math.min(720, Math.round(rzStart.width + Number(dx) || 0), wa.x + wa.width - rzStart.x));
  const h = Math.max(150, Math.min(900, Math.round(rzStart.height + Number(dy) || 0), wa.y + wa.height - rzStart.y));
  widget.setBounds({ x: rzStart.x, y: rzStart.y, width: w, height: h });
});
ipcMain.on('widget:rz-end', () => {
  if (!widget || !rzStart) return;
  const b = widget.getBounds(); cfg.desk = { ...cfg.desk, x: b.x, y: b.y, w: b.width, h: b.height }; saveCfg(); rzStart = null;
  widget.webContents.send('widget:mode', modeInfo()); sendToBottom();
});
function resetDeskSize() {
  if (cfg.desk) { delete cfg.desk.w; delete cfg.desk.h; } saveCfg();
  if (widget && !widget.isDestroyed() && isDesk()) { widget.setBounds(widgetPlace(true)); widget.webContents.send('widget:mode', modeInfo()); }
}
ipcMain.on('widget:action', async (e, action) => {
  if (typeof action !== 'string') return;
  if (action === 'open') showMain();
  else if (action === 'hide') setWidgetVisible(false);
  else if (action === 'mode:desk') setMode('desk');
  else if (action === 'mode:island') setMode('island');
  else if (action === 'desk:reset-size') resetDeskSize();
  else if ((action === 'done' || action === 'start' || /^(habit|undo):[\w-]+$/.test(action) || /^sub:[\w-]+:[\w-]+$/.test(action)) && win) {
    try {
      await win.webContents.executeJavaScript(`(() => { try { window.__sageBridge.act(${JSON.stringify(action)}); } catch (e) {} })()`);
    } catch (err) {}
    pollState();
    setTimeout(pollState, 400); // pick up the post-celebration state too
  }
});

/* ---------- tray ---------- */
function buildTray() {
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(ICON_PNG).resize({ width: 16, height: 16 }));
    tray.setToolTip('S.A.G.E.');
    tray.on('click', showMain);
    // Windows 11 hides new tray icons behind the ^ arrow. Say so once, so nobody has to hunt for it.
    if (!cfg.trayHintShown && process.env.SAGE_TEST !== '1') {
      cfg.trayHintShown = true; saveCfg();
      try { tray.displayBalloon({ title: 'S.A.G.E. is running', content: 'Its icon is under the ^ arrow next to the clock. Drag it onto the taskbar to keep it in view. Right-click it for the widget and quit options.' }); } catch (e) {}
    }
  }
  const shown = !!(widget && widget.isVisible());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open S.A.G.E.', click: showMain },
    { type: 'separator' },
    { label: 'Show widget  (Ctrl+Alt+W)', type: 'checkbox', checked: shown, click: (m) => setWidgetVisible(m.checked) },
    { label: 'Dynamic island (on top of windows)', type: 'radio', checked: !isDesk(), click: () => setMode('island') },
    { label: 'Desktop widget (stays behind windows)', type: 'radio', checked: isDesk(), click: () => setMode('desk') },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

/* ---------- lifecycle ---------- */
app.on('second-instance', (e, argv) => { if (app.isReady() && !Startup.isStartupLaunch(argv)) showMain(); });
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); try { winHelper.stop(); } catch (e) {} });
app.on('window-all-closed', () => app.quit());

if (gotLock) {
  app.whenReady().then(() => {
    Security.lockDownSession(require('electron').session.defaultSession, __dirname);   // only notifications are ever granted
    loadCfg();
    host = require('./main/host.js').init({ app, ipcMain, getWin: () => win });
    const startupLaunch = Startup.isStartupLaunch(process.argv);
    const plan = Startup.plan(host.conf.startup, { startupLaunch, saved: cfg });
    if (startupLaunch) { cfg.visible = plan.widgetVisible; cfg.mode = plan.widgetMode; }   // for this launch only: not written back to your saved widget settings
    createWindow(plan.showWindow);
    host.startScheduler();
    focusRt = require('./main/focus-runtime.js').init({ app, ipcMain, getWin: () => win, getWindows: () => [win, widget] });
    win.webContents.on('did-finish-load', () => { setTimeout(() => focusRt.flush(), 1500); });
    if (cfg.visible) createWidget();
    buildTray();
    globalShortcut.register('Control+Alt+W', () => setWidgetVisible(!(widget && widget.isVisible())));
    pollTimer = setInterval(pollState, 1000);
    setInterval(trackBar, 100);
    setInterval(trackDesk, 150);
    if (process.env.SAGE_TEST === '1') global.__sageTest = { log: [], getWidget: () => widget };
  });
}
