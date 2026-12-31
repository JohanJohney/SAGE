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
  const NAME = 'S.A.G.E.';   // the value name in the registry's Run key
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
    return { openAtLogin: c.launch, path: portablePath || execPath, args: [FLAG], name: NAME };
  }
  /* The preferred registration is a logon task: Windows starts Run-key apps one after another, so S.A.G.E.
   * would wait for every app ahead of it. The Run key remains the fallback if the task cannot be created. */
  const taskName = user => `S.A.G.E. startup (${String(user).split('\\').pop()})`;   // one per Windows user
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  /** Task Scheduler definition. Priority 5 is normal (the default, 7, is below normal). */
  function taskXml(user, path) {
    return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${esc(user)}</UserId></LogonTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>${esc(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>5</Priority></Settings>
  <Actions Context="Author"><Exec><Command>${esc(path)}</Command><Arguments>${FLAG}</Arguments></Exec></Actions>
</Task>`;
  }
  /** Reads `schtasks /query /xml` output; null means there is no task. */
  function taskState(xml) {
    if (!xml) return null;
    const settings = (/<Settings>[\s\S]*?<\/Settings>/.exec(xml) || [''])[0];
    return { enabled: !/<Enabled>false<\/Enabled>/.test(settings) };
  }
  /** If the user turned the option on but nothing is registered (or Windows has it switched off), report it. */
  function status(conf, actual, task = null) {
    const c = clean(conf);
    if (task) {
      if (!c.launch) return { ok: false, state: 'registered-but-off' };
      return task.enabled ? { ok: true, state: 'ok' } : { ok: false, state: 'disabled-by-windows' };
    }
    // Not actual.openAtLogin: Electron reads that from a value named after the app ID and ignores `name`, so it
    // is always false for our entry. launchItems lists every Run value that points at our .exe.
    // Match on the name only: its `args` leaves out switches, so FLAG never appears there.
    const item = (actual.launchItems || []).find(i => i.name === NAME);
    if (!c.launch) return { ok: !item, state: item ? 'registered-but-off' : 'off' };
    if (!item) return { ok: false, state: 'missing' };
    const state = item.enabled === false ? 'disabled-by-windows' : 'ok';
    return { ok: state === 'ok', state };
  }
  return { FLAG, DEFAULTS, clean, isStartupLaunch, plan, loginItem, taskName, taskXml, taskState, status };
});
