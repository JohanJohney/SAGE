// Baseline: pins down the behaviour of the EXISTING app so upgrades can be checked against it.
const { launch, suite } = require('./harness');
// New reward systems (achievements, quests) legitimately add XP on top. The baseline pins the ORIGINAL rules, so it
// counts only the original sources: tasks, the Urgent & Important bonus, habits and Day Cleared (plus their reversals).
const CORE = ['task', 'priority', 'habit', 'day-cleared', 'adjustment'];
const coreXp = s => (s.xpBase || 0) + (s.ledger || []).filter(t => CORE.includes(t.src) || (t.src === 'reversal' && CORE.includes(t.of))).reduce((n, t) => n + t.xp, 0);

(async () => {
  const t = suite('baseline');
  const app = await launch();
  try {
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()");
    await app.wait(900);
    let s = await app.state();
    t.check('first-run setup creates 3 sample tasks', s.tasks.length === 3);
    t.check('first-run setup creates 3 default habits', s.habits.length === 3);
    t.check('starts at 0 XP, not started', s.xp === 0 && s.started === false);

    // sorting: priority first, then duration
    const order = await app.ev("[...document.querySelectorAll('#top .task .ttl, #queue .task .ttl')].map(e=>e.textContent)");
    t.check('tasks sorted by priority then duration',
      order[0].toLowerCase().includes('syllabus') && order[1].toLowerCase().includes('desk') && order[2].toLowerCase().includes('email'), order.join(' | '));

    // brain dump adds tasks (default Important, 30 min) and re-sorts
    await app.ev("document.getElementById('dumptext').value='Write lab report';document.getElementById('dump').requestSubmit()");
    await app.wait(500);
    s = await app.state();
    t.check('brain dump adds a task', s.tasks.length === 4 && s.tasks.some(x => x.title === 'Write lab report'));
    const t2 = s.tasks.find(x => x.title === 'Write lab report');
    t.check('brain-dumped task defaults to Important / 30 min', t2.tag === 1 && t2.est === 30);

    // can't complete before starting the day
    await app.click('#top .task .circ');
    await app.wait(300);
    s = await app.state();
    t.check('cannot complete a task before Start My Day', s.tasks.every(x => !x.done) && s.xp === 0);

    // start day, sequential completion
    await app.click('#now .pri');
    await app.wait(400);
    s = await app.state();
    t.check('Start My Day sets started', s.started === true);
    await app.click('#top .task:nth-child(2) .circ');
    await app.wait(300);
    s = await app.state();
    t.check('later tasks are locked (sequential)', s.tasks.every(x => !x.done));

    await app.click('#top .task:nth-child(1) .circ');
    await app.wait(500);
    s = await app.state();
    t.check('Urgent & Important 15 min task = 20 XP (10 x2)', coreXp(s) === 20, `core=${coreXp(s)}`);

    // undo removes the XP
    await app.click('#top .task.done .circ');
    await app.wait(500);
    s = await app.state();
    t.check('undo removes the XP', coreXp(s) === 0 && s.tasks.every(x => !x.done), `core=${coreXp(s)}`);

    // finish all tasks in order: 20 + 10 (imp 15) + 25 (imp 30) + 25 (imp 30) + 25 (urgent 30) = see below
    for (let i = 0; i < 4; i++) { await app.click('#now .pri'); await app.wait(350); }
    s = await app.state();
    const base = s.tasks.reduce((n, x) => n + ({ 15: 10, 30: 25, 60: 50, 120: 100 })[x.est] * (x.tag === 0 ? 2 : 1), 0);
    t.check('all tasks complete, XP matches the rule table', s.tasks.every(x => x.done) && coreXp(s) === base, `core=${coreXp(s)} expected=${base}`);
    t.check('no Day Cleared bonus until habits are done', s.bonus === false);

    // habits: +15 each, bonus +50 when the last one is checked
    for (let i = 0; i < 3; i++) { await app.click('#habits .cbx:not(.on)'); await app.wait(350); }
    s = await app.state();
    t.check('habits give 15 XP each and Day Cleared gives +50', coreXp(s) === base + 45 + 50 && s.bonus === true, `core=${coreXp(s)} expected=${base + 95}`);
    t.check('cleared day recorded', s.cleared.length === 1);
    const lvl = await app.text('#level');
    t.check('level text reflects XP', /Level 2/i.test(lvl), lvl);
    t.check('live XP balance reconciles with the ledger', s.xp === s.xpBase + s.ledger.reduce((n, x) => n + x.xp, 0), `xp=${s.xp}`);

    // undoing a habit un-clears the day
    await app.click('#habits .cbx.on');
    await app.wait(400);
    s = await app.state();
    t.check('unchecking a habit removes its 15 XP and the 50 bonus', coreXp(s) === base + 30 && s.bonus === false && s.cleared.length === 0, `core=${coreXp(s)}`);

    // exams generate study tasks
    const d = new Date(Date.now() + 5 * 864e5); const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await app.ev(`document.getElementById('course').value='ME 202';document.getElementById('edate').value='${date}';document.getElementById('examform').requestSubmit()`);
    await app.wait(500);
    s = await app.state();
    const exam = s.exams[0];
    t.check('adding an exam creates a study task', exam && s.tasks.some(x => x.exam === exam.id && /ME 202/i.test(x.title)));
    const before = s.tasks.length;
    await app.ev("location.reload()"); await app.wait(2000);
    s = await app.state();
    t.check('reloading does not duplicate study tasks', s.tasks.length === before, `${before} -> ${s.tasks.length}`);

    // data survives a reload
    t.check('state persists across reload', coreXp(s) === base + 30 && s.habits.length === 3);

    // widget bridge
    const b = await app.ev("JSON.stringify(window.__sageBridge.state())");
    t.check('widget bridge returns state', b && JSON.parse(b).tasks.length > 0);
    t.check('no uncaught page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.message);
  } finally {
    await app.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
