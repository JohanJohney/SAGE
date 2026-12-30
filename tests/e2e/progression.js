// Progression wiring: ledger, achievements, daily quests, undo/redo safety, pre-upgrade tasks, exam prep tracking.
const { launch, suite } = require('./harness');

const reconciles = s => s.xp === s.xpBase + s.ledger.reduce((n, x) => n + x.xp, 0);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

(async () => {
  const t = suite('progression');
  const app = await launch();
  try {
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()");
    await app.wait(1000);
    let s = await app.state();
    t.check('today has exactly three daily quests (easy, medium, challenging)', s.quests[today()] && s.quests[today()].list.length === 3 && s.quests[today()].list.map(q => q.tier).join() === 'easy,medium,challenging');
    t.check('new planner: balance reconciles', reconciles(s));

    await app.click('#now .pri'); await app.wait(400);                 // Start My Day
    await app.click('#now .pri'); await app.wait(600);                 // complete the first task
    s = await app.state();
    t.check('first task unlocks First Ripple', !!s.achievements['first-ripple']);
    t.check('first-ripple reward paid exactly once', s.ledger.filter(x => x.key === 'ach:first-ripple').length === 1);
    t.check('ledger reconciles after a completion', reconciles(s), `xp=${s.xp}`);
    t.check('completion event recorded', s.activity.filter(e => e.type === 'task' && !e.undone).length === 1);

    // ---- undo / redo five times: no inflation, no repeated rewards
    const settled = s.xp;
    for (let i = 0; i < 5; i++) {
      await app.click('#top .task.done .circ'); await app.wait(450);          // undo
      await app.click('#now .pri'); await app.wait(450);                      // redo
    }
    s = await app.state();
    t.check('undo/redo x5 returns to exactly the same XP', s.xp === settled, `before=${settled} after=${s.xp}`);
    t.check('undo/redo never pays the achievement twice (it is taken back on undo and paid again on redo)', s.ledger.filter(x => x.key === 'ach:first-ripple' && !x.reverses && !s.ledger.some(r => r.reverses === x.id)).length === 1 && !!s.achievements['first-ripple']);
    t.check('ledger still reconciles after repeated undo/redo', reconciles(s));
    t.check('events: only one live completion for the task', s.activity.filter(e => e.type === 'task' && !e.undone).length === 1 && s.activity.filter(e => e.type === 'task' && e.undone).length === 5);

    // ---- habits: check/uncheck repeatedly
    const habitXp = st => st.ledger.filter(x => x.src === 'habit' || (x.src === 'reversal' && x.of === 'habit')).reduce((n, x) => n + x.xp, 0);
    for (let i = 0; i < 4; i++) { await app.click('#habits .cbx'); await app.wait(350); }
    s = await app.state();
    t.check('habit toggled an even number of times: habit XP nets to zero', habitXp(s) === 0 && reconciles(s), `habitXp=${habitXp(s)}`);
    t.check('with the habit unchecked again, New Seed is taken back too (no XP left behind)', !s.achievements['new-seed'] && s.ledger.filter(x => x.key === 'ach:new-seed' && !x.reverses && !s.ledger.some(r => r.reverses === x.id)).length === 0);

    // ---- clear the whole day then undo
    for (let i = 0; i < 3; i++) { await app.click('#now .pri'); await app.wait(450); }
    for (let i = 0; i < 3; i++) { await app.click('#habits .cbx:not(.on)'); await app.wait(400); }
    s = await app.state();
    t.check('Day Cleared bonus paid once through the ledger', s.bonus && s.ledger.filter(x => x.key === 'cleared:' + s.day && !x.reverses).length === 1);
    t.check('clearing a day unlocks A Calm Morning', !!s.achievements['a-calm-morning']);
    t.check('balance reconciles on a cleared day', reconciles(s));
    await app.click('#habits .cbx.on'); await app.wait(400);
    s = await app.state();
    t.check('un-clearing reverses the bonus and still reconciles', !s.bonus && reconciles(s) && s.ledger.some(x => x.reverses));
    t.check('undoing the cleared day takes A Calm Morning back', !s.achievements['a-calm-morning'] && reconciles(s));

    // ---- exam prep tracking for Exam Guardian
    const d = new Date(Date.now() + 5 * 864e5); const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await app.ev(`document.getElementById('course').value='ME 202';document.getElementById('edate').value='${date}';document.getElementById('examform').requestSubmit()`);
    await app.wait(500);
    s = await app.state();
    const ex = s.exams[0];
    t.check('exam creates an exam-prep record for today', s.examPrep && s.examPrep[ex.id] && s.examPrep[ex.id].days[s.day] && s.examPrep[ex.id].days[s.day].done === false);
    await app.ev(`(()=>{const q=JSON.parse(localStorage.getItem('quest-planner'));const i=q.tasks.findIndex(t=>t.exam===${JSON.stringify(ex.id)});const [x]=q.tasks.splice(i,1);q.tasks.unshift(x);q.manual=true;localStorage.setItem('quest-planner',JSON.stringify(q));location.reload();return 1})()`);
    await app.wait(2500);
    await app.click('#now .pri'); await app.wait(500);
    s = await app.state();
    t.check('completing the prep task marks the day done', s.examPrep[ex.id].days[s.day].done === true);
    await app.click('#top .task.done .circ'); await app.wait(500);
    s = await app.state();
    t.check('undoing it marks the day not done again', s.examPrep[ex.id].days[s.day].done === false && reconciles(s));
    t.check('no uncaught page errors (part 1)', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('part 1 ran without crashing', false, e.stack || e.message);
  } finally {
    await app.close();
  }

  /* ---- part 2: a save from BEFORE the upgrade (tasks already done, long history) ---- */
  const app2 = await launch();
  try {
    const tdy = today(); const hist = [];
    for (let i = 1; i <= 12; i++) { const dd = new Date(); dd.setDate(dd.getDate() - i); const ds = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}-${String(dd.getDate()).padStart(2, '0')}`; hist.push({ date: ds, done: new Array(10).fill('x'), xp: 100, cleared: i < 9, left: 0 }); }
    const v1 = { setup: true, name: 'Old', day: tdy, started: true, manual: true, xp: 1000, dayXp: 25,
      tasks: [{ id: 'p1', title: 'Done before upgrade', est: 30, tag: 1, rolled: 0, done: true }, { id: 'p2', title: 'Still open', est: 15, tag: 1, rolled: 0, done: false }],
      habits: [{ id: 'ph', name: 'Workout', days: [] }], exams: [], bonus: false, cleared: hist.filter(h => h.cleared).map(h => h.date), history: hist, gen: {}, rolls: [], nudge: '08:00', sent: {}, updated: 1 };
    await app2.ev(`localStorage.setItem('quest-planner', ${JSON.stringify(JSON.stringify(v1))}); location.reload(); true`);
    await app2.wait(3000);
    let s = await app2.state();
    t.check('legacy save: retroactive achievements unlocked once, flagged', s.retroDone === true && Object.values(s.achievements).length >= 5 && Object.values(s.achievements).every(a => a.retro));
    t.check('legacy save: ONE summary alert instead of a popup per achievement', /unlocked from your past activity/.test(await app2.ev("document.getElementById('v-alerts').textContent")));
    t.check('legacy save: retro rewards are in the ledger, historical day XP untouched', s.history.every(h => h.xp === 100) && s.ledger.every(x => x.meta && x.meta.retro || x.src !== 'achievement'));
    t.check('legacy save: balance reconciles', reconciles(s));
    const xp0 = s.xp;
    await app2.click('#top .task.done .circ'); await app2.wait(600);       // undo a task completed BEFORE the upgrade
    s = await app2.state();
    t.check('undoing a pre-upgrade task still removes its 25 XP (via an adjustment)', s.xp === xp0 - 25 && s.ledger.some(x => x.src === 'adjustment' && x.xp === -25), `xp ${xp0} -> ${s.xp}`);
    t.check('...and the balance still reconciles', reconciles(s));
    await app2.click('#now .pri'); await app2.wait(600);                   // current task is the one just undone (order kept): redo
    s = await app2.state();
    // Time-of-day rewards (Morning Ripple quest, Morning Dew achievement) are legitimate extras when this runs early in the morning,
    // so the check is "the task itself pays 25 once, and every other point is an explicit quest/achievement entry".
    const idx = s.ledger.map(x => x.src + ':' + x.ref).lastIndexOf('task:p1'), extras = s.ledger.slice(idx + 1).filter(x => x.src === 'quest' || x.src === 'achievement').reduce((n, x) => n + x.xp, 0);
    t.check('redoing it pays 25 again, no more', s.ledger[idx].xp === 25 && s.ledger.filter(x => x.src === 'task' && x.ref === 'p1').length === 1 && s.xp === xp0 + extras && reconciles(s), `xp=${s.xp} expected ${xp0}+${extras}`);
    t.check('no uncaught page errors (part 2)', app2.errors.length === 0, app2.errors.join(' | '));
  } catch (e) {
    t.check('part 2 ran without crashing', false, e.stack || e.message);
  } finally {
    await app2.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
