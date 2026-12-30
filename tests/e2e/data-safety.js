// Data safety: migration + automatic backups + file mirror + restore + recovery. Isolated profile only.
const fs = require('fs');
const path = require('path');
const { launch, suite, sleep } = require('./harness');

const v1 = () => ({
  setup: true, name: 'Test', day: new Date().toISOString().slice(0, 10), started: false, manual: false,
  tasks: [{ id: 'old1', title: 'Old task', est: 30, tag: 1, rolled: 0, done: false }, { id: 'old2', title: 'Second', est: 15, tag: 0, rolled: 2, done: false }],
  habits: [{ id: 'oh1', name: 'Workout', days: [] }], exams: [], xp: 340, dayXp: 0, bonus: false, cleared: [], history: [], gen: {}, rolls: [], nudge: '08:00', sent: {}, updated: 1,
});
const listDir = (d, re) => { try { return fs.readdirSync(d).filter(n => re.test(n)); } catch (e) { return []; } };
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));

(async () => {
  const t = suite('data-safety');
  let app = await launch();
  const profile = app.profile;
  const bdir = path.join(profile, 'backups');
  const sdir = path.join(profile, 'state');
  try {
    // ---- new user: set up, state is current schema, file mirror appears
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()");
    await app.wait(1500);
    let s = await app.state();
    t.check('new planner starts on the current schema', s.v === 2 && Array.isArray(s.categories) && s.categories.length === 9);
    t.check('file mirror written', fs.existsSync(path.join(sdir, 'current.json')) && readJson(path.join(sdir, 'current.json')).setup === true);

    // ---- an old (v1) save is migrated and a safety backup is taken FIRST
    await app.ev(`localStorage.setItem('quest-planner', ${JSON.stringify(JSON.stringify(v1()))}); location.reload(); true`);
    await app.wait(2500);
    s = await app.state();
    t.check('v1 data migrated to v2', s.v === 2);
    t.check('all old tasks/habits/XP preserved', s.tasks.length === 2 && s.tasks[0].title === 'Old task' && s.tasks[1].rolled === 2 && s.habits[0].name === 'Workout' && s.xp === 340);
    t.check('starting XP balance recorded, no invented ledger', s.xpBase === 340 && s.ledger.length === 0);
    const pre = listDir(bdir, /^sage-pre-migration-/);
    t.check('a pre-migration backup was created', pre.length === 1);
    if (pre[0]) {
      const w = readJson(path.join(bdir, pre[0]));
      t.check('pre-migration backup holds the ORIGINAL v1 data', w.data.v === undefined && w.data.xp === 340 && w.data.tasks.length === 2);
    }

    // ---- automatic daily backup (runs a few seconds after launch)
    for (let i = 0; i < 20 && !listDir(bdir, /^sage-daily-/).length; i++) await sleep(1000);
    t.check('automatic daily backup created', listDir(bdir, /^sage-daily-/).length === 1);

    // ---- manual backup + listing through the app bridge
    const made = await app.ev("sageHost.backups.create()");
    t.check('manual backup succeeds', made && made.ok);
    const listing = await app.ev("sageHost.backups.list()");
    t.check('backup list shows daily + manual + pre-migration', listing.items.length >= 3 && listing.items.some(b => b.type === 'manual') && listing.last);

    // ---- change data, then restore the manual backup
    await app.ev(`(()=>{const s=JSON.parse(localStorage.getItem('quest-planner'));s.xp=9999;s.tasks=[];localStorage.setItem('quest-planner',JSON.stringify(s));return 1})()`);
    const rs = await app.ev(`sageHost.backups.restore(${JSON.stringify(made.id)})`);
    t.check('restore reports success', rs && rs.ok, JSON.stringify(rs));
    await app.wait(2500);
    s = await app.state();
    t.check('restore brought back the saved data', s.xp === 340 && s.tasks.length === 2, `xp=${s.xp} tasks=${s.tasks.length}`);
    t.check('restore took a safety backup of the data it replaced', listDir(bdir, /^sage-pre-restore-/).length === 1);
    const pr = readJson(path.join(bdir, listDir(bdir, /^sage-pre-restore-/)[0]));
    t.check('...and that safety backup contains the pre-restore values', pr.data.xp === 9999);

    // ---- a damaged backup is refused and nothing changes
    const dmg = path.join(bdir, listDir(bdir, /^sage-manual-/)[0]);
    const w = readJson(dmg); w.data.xp = 1; fs.writeFileSync(dmg, JSON.stringify(w));
    const bad = await app.ev(`sageHost.backups.restore(${JSON.stringify(made.id)})`);
    t.check('damaged backup is rejected', bad && bad.ok === false && /damaged/i.test(bad.error), JSON.stringify(bad));
    s = await app.state();
    t.check('rejected restore changed nothing', s.xp === 340);

    // ---- browser copy lost: recovered from the file copy, with a visible alert
    await app.ev("localStorage.removeItem('quest-planner'); location.reload(); true");
    await app.wait(2500);
    s = await app.state();
    t.check('data recovered from the file mirror when the browser copy is empty', s && s.xp === 340 && s.tasks.length === 2);
    const alertTxt = await app.ev("document.getElementById('v-alerts').textContent");
    t.check('recovery is announced in Alerts', /recovered/i.test(alertTxt), alertTxt);

    // ---- data from a NEWER app version is never overwritten
    const future = JSON.stringify({ v: 99, setup: true, tasks: [], habits: [], exams: [], xp: 5 });
    await app.ev(`localStorage.setItem('quest-planner', ${JSON.stringify(future)}); location.reload(); true`);
    await app.wait(2500);
    await app.ev("document.querySelector('#nav [data-v=today]') && 1");
    await app.wait(500);
    t.check('newer-version data left untouched on disk', (await app.ev("localStorage.getItem('quest-planner')")) === future);
    const a2 = await app.ev("document.getElementById('v-alerts').textContent");
    t.check('newer-version data raises an alert', /newer version/i.test(a2), a2);
    t.check('no uncaught page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally {
    await app.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
