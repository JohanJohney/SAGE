/* Main-process data services: backups, file mirror, restore.
 * The planner itself lives in the page's localStorage; this module protects it.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { dialog, shell } = require('electron');
const Backup = require('./backup.js');
const Migrate = require('../core/migrate.js');
const Exporter = require('../core/exporter.js');
const Startup = require('../core/startup.js');

function init({ app, ipcMain, getWin }) {
  const base = app.getPath('userData').replace(/\.+$/, ''); // the folder name ends in "." and Windows drops it
  const confFile = path.join(base, 'data-config.json');
  const stateDir = path.join(base, 'state');
  const defaultBackupDir = path.join(base, 'backups');
  const conf = { auto: true, backupDir: null, keepDaily: 7, keepWeekly: 4, keepMonthly: 3, autoExport: { frequency: 'off', dir: null, formats: ['json'], last: null }, startup: Startup.clean() };
  try { const saved = JSON.parse(fs.readFileSync(confFile, 'utf8')); Object.assign(conf, saved); conf.autoExport = Object.assign({ frequency: 'off', dir: null, formats: ['json'], last: null }, saved.autoExport || {}); conf.startup = Startup.clean(saved.startup); } catch (e) {}
  const saveConf = () => { try { Backup.atomicWrite(confFile, JSON.stringify(conf, null, 2)); return true; } catch (e) { return false; } };
  const dir = () => conf.backupDir || defaultBackupDir;
  const store = () => Backup.createStore({ dir: dir(), appVersion: app.getVersion() });

  const alert = msg => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('host:alert', msg); };

  async function liveState() {
    const w = getWin(); if (!w || w.isDestroyed()) return null;
    try { const t = await w.webContents.executeJavaScript("localStorage.getItem('quest-planner')"); return t ? JSON.parse(t) : null; } catch (e) { return null; }
  }

  /* --- file mirror of the live state --- */
  let mirrorFailed = false;
  ipcMain.handle('host:mirror', (e, json) => {
    try { Backup.writeMirror(stateDir, json); mirrorFailed = false; return true; }
    catch (err) { if (!mirrorFailed) { mirrorFailed = true; alert('The extra file copy of your planner could not be saved: ' + err.message); } return false; }
  });
  ipcMain.handle('host:readMirror', () => Backup.readMirror(stateDir));

  /* --- backups --- */
  ipcMain.handle('host:backup', (e, type, json, reason) => {
    let data; try { data = JSON.parse(json); } catch (err) { return { ok: false, error: 'Nothing valid to back up.' }; }
    const r = store().create(data, { type, reason });
    if (!r.ok) { alert('Backup failed: ' + r.error + ' Your existing backups were left untouched.'); return { ok: false, error: r.error }; }
    if (type.startsWith('pre-')) store().prune(conf);
    return { ok: true, id: r.id };
  });

  async function runDaily(force) {
    if (!conf.auto && !force) return { ok: true, skipped: 'disabled' };
    const s = store();
    if (!force && !s.needsDaily()) return { ok: true, skipped: 'already done today' };
    const st = await liveState();
    if (!st || !st.setup) return { ok: true, skipped: 'nothing to back up yet' };
    const r = s.create(st, { type: 'daily', reason: 'Automatic daily backup' });
    if (!r.ok) { alert('The automatic daily backup failed: ' + r.error + ' Your previous backups were kept.'); return r; }
    s.prune(conf);
    return r;
  }

  ipcMain.handle('host:backups:list', () => {
    const s = store(); const items = s.list();
    return { dir: dir(), isDefault: !conf.backupDir, config: { auto: conf.auto, keepDaily: conf.keepDaily, keepWeekly: conf.keepWeekly, keepMonthly: conf.keepMonthly }, items, last: s.lastSuccessful() };
  });
  ipcMain.handle('host:backups:create', async () => {
    const st = await liveState();
    if (!st) return { ok: false, error: 'There is no saved planner data to back up yet.' };
    const r = store().create(st, { type: 'manual', reason: 'Manual backup' });
    if (!r.ok) alert('Backup failed: ' + r.error);
    return r;
  });
  ipcMain.handle('host:backups:remove', (e, id) => store().remove(id));
  ipcMain.handle('host:backups:openFolder', async () => { fs.mkdirSync(dir(), { recursive: true }); await shell.openPath(dir()); return true; });
  ipcMain.handle('host:backups:chooseFolder', async () => {
    const w = getWin();
    const r = await dialog.showOpenDialog(w, { title: 'Choose a backup folder', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const chosen = r.filePaths[0];
    try { fs.mkdirSync(chosen, { recursive: true }); const probe = path.join(chosen, '.sage-write-test'); fs.writeFileSync(probe, 'x'); fs.unlinkSync(probe); }
    catch (err) { return { ok: false, error: 'That folder is not writable: ' + err.message }; }
    conf.backupDir = chosen; saveConf(); return { ok: true, dir: chosen };
  });
  ipcMain.handle('host:backups:resetFolder', () => { conf.backupDir = null; saveConf(); return { ok: true, dir: defaultBackupDir }; });
  ipcMain.handle('host:backups:setConfig', (e, c) => {
    const n = (v, d) => (Number.isInteger(v) && v >= 1 && v <= 365 ? v : d);
    conf.auto = c.auto !== false; conf.keepDaily = n(c.keepDaily, conf.keepDaily); conf.keepWeekly = n(c.keepWeekly, conf.keepWeekly); conf.keepMonthly = n(c.keepMonthly, conf.keepMonthly);
    return { ok: saveConf() };
  });

  const reloadSoon = w => setTimeout(() => { try { if (w && !w.isDestroyed()) w.webContents.reload(); } catch (e) {} }, 150);

  /** Restore: validate -> migrate -> back up the current data first -> replace -> reload. */
  ipcMain.handle('host:backups:restore', async (e, id) => {
    const s = store();
    const r = s.read(id);
    if (!r.ok) return { ok: false, error: r.error };
    const m = Migrate.migrate(r.data);
    if (!m.ok) return { ok: false, error: m.error };
    const live = await liveState();
    if (live) {
      const safety = s.create(live, { type: 'pre-restore', reason: 'Before restoring ' + id });
      if (!safety.ok) return { ok: false, error: 'Could not back up your current data first, so nothing was changed. ' + safety.error };
    }
    const w = getWin();
    if (!w) return { ok: false, error: 'The app window is not available.' };
    m.data.updated = Date.now();
    await w.webContents.executeJavaScript(`localStorage.setItem('quest-planner', ${JSON.stringify(JSON.stringify(m.data))}); true`);
    reloadSoon(w);                                       // reload AFTER the answer has been delivered, so the caller always hears "ok"
    return { ok: true };
  });


  /* ---------------- export ---------------- */
  const EXPORTS = {
    json:     { ext: 'json', make: (s, v) => JSON.stringify(Exporter.buildExport(s, { appVersion: v }), null, 2) },
    tasks:    { ext: 'csv',  make: s => Exporter.tasksCsv(s) },
    habits:   { ext: 'csv',  make: s => Exporter.habitsCsv(s) },
    sessions: { ext: 'csv',  make: s => Exporter.sessionsCsv(s) },
    stats:    { ext: 'csv',  make: s => Exporter.statsCsv(s) },
  };
  const exportName = (kind, date) => `sage-${kind === 'json' ? 'full-export' : kind}-${date}.${EXPORTS[kind].ext}`;
  async function exportContent(kind) {
    if (!EXPORTS[kind]) return { ok: false, error: 'Unknown export type.' };
    const st = await liveState();
    if (!st) return { ok: false, error: 'There is no planner data to export yet.' };
    return { ok: true, name: exportName(kind, Backup.localDate(new Date())), content: EXPORTS[kind].make(st, app.getVersion()) };
  }
  ipcMain.handle('host:export:content', (e, kind) => exportContent(kind));
  ipcMain.handle('host:export:save', async (e, kind) => {
    const c = await exportContent(kind); if (!c.ok) return c;
    const r = await dialog.showSaveDialog(getWin(), { title: 'Save export', defaultPath: c.name, filters: [{ name: EXPORTS[kind].ext.toUpperCase(), extensions: [EXPORTS[kind].ext] }] });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try { Backup.atomicWrite(r.filePath, c.content); return { ok: true, file: r.filePath }; }
    catch (err) { alert('Export failed: ' + err.message); return { ok: false, error: err.message }; }
  });

  /* automatic exports (off by default) */
  const exportDir = () => conf.autoExport.dir || path.join(base, 'exports');
  async function runAutoExport(force) {
    const ae = conf.autoExport; const today = Backup.localDate(new Date());
    if (!force && !Exporter.autoExportDue(ae.frequency, ae.last, today)) return { ok: true, skipped: true };
    const st = await liveState();
    if (!st || !st.setup) return { ok: true, skipped: true };
    try {
      const written = [];
      for (const kind of ae.formats) { if (!EXPORTS[kind]) continue; const f = path.join(exportDir(), exportName(kind, today)); Backup.atomicWrite(f, EXPORTS[kind].make(st, app.getVersion())); written.push(f); }
      ae.last = today; saveConf();
      return { ok: true, files: written };
    } catch (err) { alert('The automatic export failed: ' + err.message); return { ok: false, error: err.message }; }
  }
  ipcMain.handle('host:export:getConfig', () => ({ ...conf.autoExport, dirResolved: exportDir() }));
  ipcMain.handle('host:export:setConfig', (e, c) => {
    const freq = ['off', 'daily', 'weekly', 'monthly'].includes(c.frequency) ? c.frequency : 'off';
    conf.autoExport.frequency = freq;
    conf.autoExport.formats = (Array.isArray(c.formats) ? c.formats : conf.autoExport.formats).filter(k => EXPORTS[k]);
    return { ok: saveConf() };
  });
  ipcMain.handle('host:export:chooseFolder', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Choose a folder for automatic exports', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    conf.autoExport.dir = r.filePaths[0]; saveConf(); return { ok: true, dir: r.filePaths[0] };
  });
  ipcMain.handle('host:export:runNow', () => runAutoExport(true));

  /* ---------------- import ---------------- */
  let pending = null;
  async function importPreview(text) {
    const p = Exporter.parseFile(text);
    if (!p.ok) return p;
    let cur = await liveState();
    const m = cur ? Migrate.migrate(cur) : null; cur = m && m.ok ? m.data : cur || { tasks: [], habits: [], exams: [] };
    pending = { data: p.data, meta: p.meta };
    return { ok: true, meta: p.meta, incoming: { tasks: p.data.tasks.length, habits: p.data.habits.length, exams: p.data.exams.length, history: (p.data.history || []).length, xp: p.data.xp || 0 },
      merge: Exporter.plan(cur, p.data, 'merge'), replace: Exporter.plan(cur, p.data, 'replace') };
  }
  ipcMain.handle('host:import:preview', (e, text) => importPreview(text));
  ipcMain.handle('host:import:pick', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: 'Choose a S.A.G.E. export or backup file', properties: ['openFile'], filters: [{ name: 'S.A.G.E. data', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    try { return await importPreview(fs.readFileSync(r.filePaths[0], 'utf8')); } catch (err) { return { ok: false, error: 'The file could not be read: ' + err.message }; }
  });
  ipcMain.handle('host:import:apply', async (e, mode, resolutions) => {
    if (!pending) return { ok: false, error: 'Choose a file to import first.' };
    if (mode !== 'merge' && mode !== 'replace') return { ok: false, error: 'Choose Merge or Replace.' };
    const w = getWin(); if (!w) return { ok: false, error: 'The app window is not available.' };
    const liveText = await w.webContents.executeJavaScript("localStorage.getItem('quest-planner')");
    let cur = liveText ? JSON.parse(liveText) : null;
    if (cur) { const m = Migrate.migrate(cur); if (m.ok) cur = m.data; }
    if (cur) {                                           // always back up first; if that fails, change nothing
      const b = store().create(cur, { type: 'pre-import', reason: `Before importing (${mode})` });
      if (!b.ok) return { ok: false, error: 'Could not back up your current data first, so nothing was changed. ' + b.error };
    }
    const next = Exporter.apply(cur || { tasks: [], habits: [], exams: [] }, pending.data, mode, resolutions || {});
    const v = Migrate.validate(next);
    if (!v.ok) return { ok: false, error: 'The result would be invalid, so nothing was changed: ' + v.problems.join('; ') };
    const nextText = JSON.stringify(next);
    try {
      const ok = await w.webContents.executeJavaScript(`(()=>{try{localStorage.setItem('quest-planner', ${JSON.stringify(nextText)});return localStorage.getItem('quest-planner')===${JSON.stringify(nextText)}}catch(e){return false}})()`);
      if (!ok) throw new Error('verification failed');
    } catch (err) {                                      // roll back to exactly what was there before
      try { await w.webContents.executeJavaScript(liveText ? `localStorage.setItem('quest-planner', ${JSON.stringify(liveText)})` : "localStorage.removeItem('quest-planner')"); } catch (_) {}
      return { ok: false, error: 'The import failed and was rolled back. Your data is unchanged.' };
    }
    pending = null;
    reloadSoon(w);
    return { ok: true };
  });
  /* ---------------- about / diagnostics (local only) ---------------- */
  ipcMain.handle('host:about', () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform, portable: !!process.env.PORTABLE_EXECUTABLE_FILE, dataDir: base, backupDir: dir(), exportDir: exportDir() }));
  ipcMain.handle('host:openDataDir', async () => { await shell.openPath(base); return true; });

  /* ---------------- Windows startup ---------------- */
  const loginArgs = () => ({ portablePath: process.env.PORTABLE_EXECUTABLE_FILE || null, execPath: process.execPath });
  const taskUser = () => `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
  const schtasks = args => execFileSync('schtasks.exe', args, { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 });
  function readTask() { try { return Startup.taskState(schtasks(['/query', '/tn', Startup.taskName(taskUser()), '/xml'])); } catch (_) { return null; } }
  function createTask(exe) {
    const file = path.join(app.getPath('temp'), `sage-startup-task-${process.pid}.xml`);
    try {
      fs.writeFileSync(file, '\ufeff' + Startup.taskXml(taskUser(), exe), 'utf16le');
      schtasks(['/create', '/tn', Startup.taskName(taskUser()), '/xml', file, '/f']);
      return true;
    } catch (_) { return false; } finally { try { fs.unlinkSync(file); } catch (_) {} }
  }
  function deleteTask() { try { schtasks(['/delete', '/tn', Startup.taskName(taskUser()), '/f']); } catch (_) {} }
  function startupStatus() {
    if (process.platform !== 'win32' || process.env.SAGE_TEST === '1' || !app.isPackaged) return { ok: true, state: conf.startup.launch ? 'ok' : 'off', simulated: true };
    const li = Startup.loginItem(conf.startup, loginArgs());
    return Startup.status(conf.startup, app.getLoginItemSettings({ path: li.path, args: li.args }), readTask());
  }
  function applyStartup() {
    if (process.platform !== 'win32') return { ok: false, error: 'Starting with Windows is only available on Windows.' };
    if (process.env.SAGE_TEST === '1') return { ok: true, simulated: true, state: conf.startup.launch ? 'ok' : 'off' };
    if (!app.isPackaged) return { ok: false, error: 'Starting with Windows only works in the built app, not while running from source.' };
    try {
      const li = Startup.loginItem(conf.startup, loginArgs());
      // if the user switched us off in Windows, leave it that way rather than registering again
      if (!li.openAtLogin) { deleteTask(); app.setLoginItemSettings(li); }
      else if (startupStatus().state !== 'disabled-by-windows') app.setLoginItemSettings({ ...li, openAtLogin: !createTask(li.path) });
    } catch (e) { return { ok: false, error: 'Windows would not allow the change: ' + e.message }; }
    const st = startupStatus(); return st.ok ? { ok: true, ...st } : { ok: false, error: st.state === 'disabled-by-windows' ? 'Windows has this app switched off. Turn it on in Settings > Apps > Startup, or in Task Scheduler.' : 'The startup entry could not be verified.', ...st };
  }
  ipcMain.handle('host:startup:get', () => ({ conf: conf.startup, status: startupStatus() }));
  ipcMain.handle('host:startup:set', (e, c) => {
    const before = JSON.stringify(conf.startup); conf.startup = Startup.clean({ ...conf.startup, ...(c || {}) });
    const r = applyStartup();
    if (!r.ok) { conf.startup = JSON.parse(before); return { ...r, conf: conf.startup }; }   // do not keep a setting that did not take effect
    saveConf(); return { ...r, conf: conf.startup };
  });
  // re-assert the registration on every launch (cheap, idempotent): fixes a moved .exe or a cleared entry
  setTimeout(() => { if (conf.startup.launch) { const r = applyStartup(); if (!r.ok && !r.simulated) alert('S.A.G.E. could not register itself to start with Windows: ' + r.error); } }, 5000);

  /* daily check: shortly after launch (catches a missed backup) and then hourly */
  function startScheduler() {
    setTimeout(() => { runDaily(false).catch(() => {}); runAutoExport(false).catch(() => {}); }, 8000);
    setInterval(() => { runDaily(false).catch(() => {}); runAutoExport(false).catch(() => {}); }, 60 * 60 * 1000);
  }

  return { runDaily, startScheduler, store, conf, dir, applyStartup };
}

module.exports = { init };
