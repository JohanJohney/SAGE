/* Windows startup behaviour (pure decisions; the registry work is done by Electron in the main process).
 *
 *  launch      - register S.A.G.E. to start with Windows (off by default)
 *  minimized   - when started BY WINDOWS, stay in the tray instead of opening the window
 *  showWidget  - when started by Windows, show the floating widget
 *  desktopMode - when started by Windows, use the desktop widget instead of the island
 *
 * A normal launch (double click) is never affected by these: you always get the window.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SageStartup = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const FLAG = '--sage-startup';
  const DEFAULTS = { launch: false, minimized: false, showWidget: true, desktopMode: false };
  const clean = c => { const s = Object.assign({}, DEFAULTS, c || {}); for (const k of Object.keys(DEFAULTS)) s[k] = !!s[k]; return s; };
  const isStartupLaunch = argv => (argv || []).includes(FLAG);

  /** What should this launch look like? `saved` = the widget settings from last time. */
  function plan(conf, { startupLaunch = false, saved = {} } = {}) {
    const c = clean(conf);
    if (!startupLaunch) return { showWindow: true, widgetVisible: saved.visible !== false, widgetMode: saved.mode || 'island' };
    return { showWindow: !c.minimized, widgetVisible: c.showWidget, widgetMode: c.desktopMode ? 'desk' : (saved.mode || 'island') };
  }
  /** Settings for app.setLoginItemSettings. Portable builds must register the real .exe, not the temp copy they run from. */
  function loginItem(conf, { portablePath = null, execPath }) {
    const c = clean(conf);
    return c.launch ? { openAtLogin: true, path: portablePath || execPath, args: [FLAG], name: 'S.A.G.E.' } : { openAtLogin: false, path: portablePath || execPath, args: [FLAG], name: 'S.A.G.E.' };
  }
  /** If the user turned the option on but the entry is missing (or points somewhere else), report it. */
  function status(conf, actual, expectedPath) {
    const c = clean(conf);
    if (!c.launch) return { ok: !actual.openAtLogin, state: actual.openAtLogin ? 'registered-but-off' : 'off' };
    if (!actual.openAtLogin) return { ok: false, state: 'missing' };
    const ap = (actual.executableWillLaunchAtLogin === false) ? 'disabled-by-windows' : 'ok';
    return { ok: ap === 'ok', state: ap };
  }
  return { FLAG, DEFAULTS, clean, isStartupLaunch, plan, loginItem, status };
});
