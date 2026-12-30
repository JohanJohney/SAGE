// Focus runtime end to end: real timers in the main process, delivery into the planner, recovery after a crash.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

const setup = async app => { await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1200); };
const get = app => app.ev('sageHost.focus.get()');
const waitFor = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise(r => setTimeout(r, 250)); } return false; };

(async () => {
  const t = suite('focus');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-focus-'));
  let app = await launch({ profile });
  try {
    await setup(app);
    let s = await app.state();
    const xp0 = s.xp;

    // ---- a short timer runs in the main process and finishes by itself
    let r = await app.ev("sageHost.focus.start({minutes:0.05, taskTitle:'Lab report'})");   // 3 seconds
    t.check('timer starts', r.ok && r.state.active.status === 'running' && r.state.active.plannedMs === 3000, JSON.stringify(r).slice(0, 200));
    const second = await app.ev("sageHost.focus.start({minutes:5})");
    t.check('a second session cannot start while one is running', second.ok === false && /already running/.test(second.error));
    t.check('the timer finishes on its own', await waitFor(async () => (await get(app)).active.status === 'finished'));
    t.check('the finished session reaches the planner', await waitFor(async () => (await app.state()).sessions.length === 1));
    s = await app.state();
    const rec = s.sessions[0];
    t.check('record has about 3 focused seconds and is marked completed', rec.kind === 'focus' && rec.seconds === 3 && rec.completed === true && rec.plannedSeconds === 3, JSON.stringify(rec));
    t.check('finishing a timer does NOT complete a task or pay task XP', s.tasks.every(x => !x.done) && !s.ledger.some(x => x.src === 'task'));
    t.check('...but a first focus session unlocks Still Waters (paid once)', !!s.achievements['still-waters'] && s.ledger.filter(x => x.key === 'ach:still-waters').length === 1);
    t.check('balance still reconciles', s.xp === s.xpBase + s.ledger.reduce((n, x) => n + x.xp, 0) && s.xp >= xp0);
    await app.ev("sageHost.focus.dismiss()");

    // ---- pause excludes paused time
    await app.ev("sageHost.focus.start({minutes:0.1})");                                      // 6 seconds
    await app.wait(1500);
    await app.ev("sageHost.focus.pause()");
    const paused = await get(app);
    await app.wait(3000);
    const stillPaused = await get(app);
    t.check('while paused the elapsed time stands still', paused.active.status === 'paused' && Math.abs(stillPaused.active.elapsedMs - paused.active.elapsedMs) < 400, `${paused.active.elapsedMs} vs ${stillPaused.active.elapsedMs}`);
    const wallStart = Date.now();
    await app.ev("sageHost.focus.resume()");
    t.check('finishes after the remaining focused time only', await waitFor(async () => (await get(app)).active.status === 'finished', 12000));
    t.check('the paused 3 seconds were not counted', await waitFor(async () => (await app.state()).sessions.length === 2));
    s = await app.state();
    t.check('second record has 6 focused seconds, not 9', s.sessions[1].seconds === 6, `seconds=${s.sessions[1].seconds}`);
    await app.ev("sageHost.focus.dismiss()");

    // ---- Just Start: stopping early is fine and counts the minutes done
    r = await app.ev("sageHost.focus.start({justStart:true})");
    t.check('Just Start is a five-minute session', r.ok && r.state.active.plannedMs === 300000);
    await app.wait(2200);
    const e = await app.ev("sageHost.focus.end({})");
    t.check('ending early saves the time done', e.ok);
    t.check('the early stop is recorded without penalty', await waitFor(async () => (await app.state()).sessions.length === 3));
    s = await app.state(); const js = s.sessions[2];
    t.check('Just Start record: ~2 seconds, flagged, not completed, not continued', js.justStart === true && js.completed === false && js.continued === false && js.seconds >= 2 && js.seconds <= 3, JSON.stringify(js));
    t.check('an unfinished Just Start does not unlock "A Single Drop"', !s.achievements['a-single-drop']);

    // ---- a break runs past its end and records the overrun; breaks are not focus time
    r = await app.ev("sageHost.focus.startBreak({minutes:0.03})");                              // ~2 seconds
    t.check('break starts', r.ok && r.state.active.kind === 'break');
    await app.wait(3500);
    const b = await get(app);
    t.check('a break waits for the user and reports how far it ran over', b.active.status === 'running' && b.active.overdueMs >= 1000, `overdue=${b.active.overdueMs}`);
    await app.ev("sageHost.focus.extendBreak(1)");
    t.check('extending moves the end of the break', (await get(app)).active.overdueMs === 0);
    await app.wait(1200);
    await app.ev("sageHost.focus.end({})");
    t.check('break record saved as a break', await waitFor(async () => (await app.state()).sessions.length === 4));
    s = await app.state(); const br = s.sessions[3];
    t.check('break is not counted as focus time', br.kind === 'break' && s.sessions.filter(x => x.kind === 'focus').reduce((n, x) => n + x.seconds, 0) === 3 + 6 + js.seconds, JSON.stringify(br));

    // ---- crash recovery: kill the app mid-session, come back later
    await app.ev("sageHost.focus.start({minutes:30, taskTitle:'Interrupted work'})");
    await app.wait(4500);
    await app.close({ keep: true });                                                            // abrupt kill
    const ff = path.join(profile, 'state', 'focus.json'); const saved = JSON.parse(fs.readFileSync(ff, 'utf8'));
    t.check('the running session was persisted to disk', saved.active && saved.active.status === 'running' && saved.active.activeMs >= 2000);
    saved.active.lastTick -= 20 * 60 * 1000; saved.active.startedAt -= 20 * 60 * 1000;          // pretend the app was closed for 20 minutes
    fs.writeFileSync(ff, JSON.stringify(saved));
    app = await launch({ profile });
    const rs = await get(app);
    t.check('on relaunch the stale session needs a decision (not silently counted)', rs.recovery && rs.recovery.action === 'resolve' && rs.recovery.countedMs >= 2000 && rs.recovery.silentMs > 15 * 60000, JSON.stringify(rs.recovery));
    const blocked = await app.ev("sageHost.focus.start({minutes:5})");
    t.check('nothing new can start until it is resolved', blocked.ok === false);
    const before = (await app.state()).sessions.length;
    const k = await app.ev("sageHost.focus.resolve('keep')");
    t.check('keeping saves only the time recorded before the interruption', k.ok && await waitFor(async () => (await app.state()).sessions.length === before + 1));
    s = await app.state(); const ir = s.sessions[s.sessions.length - 1];
    t.check('...as an interrupted session with a few seconds, not 20 minutes', ir.interrupted === true && ir.seconds >= 2 && ir.seconds < 60 && ir.completed === false, JSON.stringify(ir));
    t.check('after resolving, the recovery prompt is gone', (await get(app)).recovery === null && (await get(app)).active === null);
    t.check('no uncaught page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (err) {
    t.check('suite ran without crashing', false, err.stack || err.message);
  } finally {
    await app.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
