/* Focus runtime (main process): the single source of truth for the running session.
 * The timer keeps going while the window is minimized or hidden in the tray because it lives here, not in the page.
 * The session is saved to disk every couple of seconds, so a crash or power loss can be recovered on the next launch.
 */
const fs = require('fs');
const path = require('path');
const { Notification, powerMonitor } = require('electron');
const Focus = require('../core/focus.js');
const Backup = require('./backup.js');

function init({ app, ipcMain, getWindows, getWin }) {
  const base = app.getPath('userData').replace(/\.+$/, '');
  const file = path.join(base, 'state', 'focus.json');
  const quiet = process.env.SAGE_TEST === '1';                    // automated tests must not pop real notifications
  let active = null, cycle = 0, pending = [], recovery = null, loop = null, tickCount = 0, cache = { at: 0, v: {} };

  const save = () => { try { Backup.atomicWrite(file, JSON.stringify({ active, cycle, pending })); } catch (e) {} };
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); active = d.active || null; cycle = d.cycle || 0; pending = d.pending || []; } catch (e) {}

  async function settings() {
    if (Date.now() - cache.at < 20000) return cache.v;
    const w = getWin(); if (!w || w.isDestroyed()) return cache.v;
    try { cache = { at: Date.now(), v: JSON.parse(await w.webContents.executeJavaScript("(()=>JSON.stringify((JSON.parse(localStorage.getItem('quest-planner')||'{}').settings)||{}))()")) }; } catch (e) {}
    return cache.v;
  }
  const notify = (body, { silent = false } = {}) => { if (quiet) return; try { new Notification({ title: 'S.A.G.E.', body, silent }).show(); } catch (e) {} };
  const alertPage = msg => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('host:alert', msg); };

  function snapshot() {
    const now = Date.now();
    return { active: active ? { ...active, remainingMs: Focus.remainingMs(active, now), elapsedMs: Focus.elapsedMs(active, now), overdueMs: Focus.overdueMs(active, now) } : null,
      cycle, recovery, pendingRecords: pending.length, now };
  }
  function broadcast() { const s = snapshot(); for (const w of getWindows()) if (w && !w.isDestroyed()) w.webContents.send('focus:state', s); }

  /* ---- hand finished sessions to the planner (queued until the page is ready; never lost) ---- */
  async function flush() {
    const w = getWin(); if (!w || w.isDestroyed() || !pending.length) return;
    for (const rec of [...pending]) {
      let ok = false;
      try { ok = await w.webContents.executeJavaScript(`!!(window.__sageBridge && window.__sageBridge.recordSession && window.__sageBridge.recordSession(${JSON.stringify(JSON.stringify(rec))}))`); } catch (e) {}
      if (!ok) return;
      pending = pending.filter(p => p.id !== rec.id); save();
    }
  }
  function deliver(rec) { if (!rec || rec.seconds < 1 && rec.kind === 'focus') return; pending.push(rec); save(); flush(); }

  /* ---- the loop: only runs while a session is active ---- */
  function ensureLoop() { if (!loop) loop = setInterval(step, 1000); }
  function stopLoop() { if (loop) { clearInterval(loop); loop = null; } }
  async function step() {
    if (!active || recovery) { if (!active) stopLoop(); return; }
    const now = Date.now(); const before = active.status;
    Focus.tick(active, now);
    if (before === 'running' && active.status === 'finished' && active.kind === 'focus') await onFocusFinished();
    else if (active.kind === 'break' && active.status === 'running') await breakReminders(now);
    if (++tickCount % 2 === 0) save();
    broadcast();
  }
  async function onFocusFinished() {
    const rec = Focus.toRecord(active); deliver(rec);
    if (active.flavor !== 'justStart') cycle++;
    const st = await settings(); const f = (st && st.focus) || {};
    const suggestion = active.flavor === 'justStart' ? null : Focus.suggestBreak(cycle, f);
    active.suggestion = suggestion;
    notify(active.flavor === 'justStart' ? "You've already started. Keep the momentum going?" : `Focus session complete.${suggestion ? ` Time for a ${suggestion.minutes}-minute break.` : ''}`, { silent: f.sound === false || !!(st.appearance && st.appearance.noSound) });
    save();
  }
  async function breakReminders(now) {
    const st = await settings(); const p = Focus.pendingBreakReminder(active, now, { reminders: st.reminders || {}, ...(st.focus || {}) });
    if (!p) return;
    active.remindersSent += p.markSent;                                    // the backlog is marked handled even when nothing is shown
    if (!p.quiet) notify(p.text, { silent: ((st.focus || {}).sound) === false || !!(st.appearance && st.appearance.noSound) });
    if (p.final && !p.quiet) alertPage('Your break ended a while ago. Open S.A.G.E. to return to focus, extend the break, or end the session.');
    save();
  }

  /* ---- commands ---- */
  const fail = error => ({ ok: false, error });
  const done = () => { save(); broadcast(); return { ok: true, state: snapshot() }; };
  function start(opts) {
    if (recovery) return fail('An interrupted session needs your decision first.');
    if (!Focus.canStart(active)) return fail('A session is already running. Finish or end it first.');
    try { active = Focus.start(opts || {}); } catch (e) { return fail(e.message); }
    tickCount = 0; ensureLoop(); return done();
  }
  function endActive({ completed = false } = {}) {
    if (!active) return fail('There is no session to end.');
    const wasLive = active.status === 'running' || active.status === 'paused';
    if (wasLive) { Focus.end(active, Date.now(), { completed }); deliver(Focus.toRecord(active)); }
    if (active.kind === 'break') { /* leaving a break resets the long-break cycle only if it was the long one */ if (active.plannedMs >= 15 * 60000) cycle = 0; }
    const finished = active; active = null; stopLoop(); const r = done(); r.finished = finished; return r;
  }

  ipcMain.handle('focus:get', () => snapshot());
  ipcMain.handle('focus:start', (e, opts) => start(opts));
  ipcMain.handle('focus:pause', () => { if (!active) return fail('Nothing is running.'); Focus.pause(active); return done(); });
  ipcMain.handle('focus:resume', () => { if (!active) return fail('Nothing is running.'); Focus.resume(active); ensureLoop(); return done(); });
  ipcMain.handle('focus:end', (e, o) => endActive(o || {}));
  ipcMain.handle('focus:dismiss', () => { if (active && (active.status === 'finished' || active.status === 'ended')) { active = null; stopLoop(); } return done(); });
  ipcMain.handle('focus:continue', (e, choice) => {                          // after Just Start: carry on with a real session
    if (!active || active.flavor !== 'justStart' || active.status !== 'finished') return fail('There is no Just Start session to continue.');
    try { const next = Focus.continueFrom(active, choice || { minutes: 25 }); active = next; tickCount = 0; ensureLoop(); return done(); } catch (err) { return fail(err.message); }
  });
  ipcMain.handle('focus:startBreak', (e, o) => {
    if (recovery) return fail('An interrupted session needs your decision first.');
    const prev = active; if (active && !Focus.canStart(active)) return fail('A session is already running. Finish or end it first.');
    const hint = prev && prev.suggestion; const minutes = (o && o.minutes) || (hint && hint.minutes) || 5;
    try { active = Focus.start({ kind: 'break', minutes, taskId: prev && prev.taskId, taskTitle: prev && prev.taskTitle, courseId: prev && prev.courseId, cat: prev && prev.cat }); } catch (err) { return fail(err.message); }
    tickCount = 0; ensureLoop(); return done();
  });
  ipcMain.handle('focus:extendBreak', (e, minutes) => { if (!active || active.kind !== 'break') return fail('There is no break to extend.'); Focus.extendBreak(active, Math.max(1, Math.min(120, minutes || 5))); return done(); });
  ipcMain.handle('focus:returnToFocus', (e, o) => {                           // end the break, start focusing on the same task again
    if (!active || active.kind !== 'break') return fail('There is no break to leave.');
    const prev = active; endActive({});
    return start({ minutes: (o && o.minutes) || 25, taskId: prev.taskId, taskTitle: prev.taskTitle, courseId: prev.courseId, cat: prev.cat });
  });
  ipcMain.handle('focus:resolve', (e, choice) => {
    if (!recovery || !active) return fail('Nothing needs resolving.');
    const out = Focus.resolve(active, choice, Date.now());
    if (out.record) deliver(out.record);
    recovery = null;
    if (choice === 'resume') ensureLoop(); else active = null;
    return done();
  });

  /* ---- startup: decide what to do with a session left over from last time ---- */
  if (active) {
    const r = Focus.recover(active, Date.now());
    if (r.action === 'resolve') { recovery = { ...r, kind: active.kind, taskTitle: active.taskTitle }; setTimeout(() => alertPage('A focus session was interrupted when S.A.G.E. closed. Open it to keep, discard or resume the session.'), 4000); }
    else if (r.action === 'resume') ensureLoop();
    else { active = null; }
  }
  powerMonitor.on('suspend', () => { if (active) { Focus.tick(active, Date.now()); save(); } });
  powerMonitor.on('resume', () => { if (active && !recovery) step(); });
  app.on('before-quit', () => { if (active && !recovery) { try { Focus.tick(active, Date.now()); } catch (e) {} } save(); });

  return { flush, snapshot, broadcast };
}

module.exports = { init };
