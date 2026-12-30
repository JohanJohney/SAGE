// Undo must take back ALL the XP, including achievements, so completing and undoing can never raise XP or level. Isolated profile.
const { launch, suite } = require('./harness');

(async () => {
  const t = suite('xp-farming');
  const app = await launch();
  const S = () => app.state();
  const reconciles = s => (s.xpBase || 0) + s.ledger.reduce((n, x) => n + x.xp, 0) === s.xp;
  try {
    await app.wait(1800);
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1500);
    // one big task so a single completion is worth 200 XP (120 minutes, Urgent & Important = double)
    await app.ev("SageUI.mutate(s=>{s.tasks=[{id:'big',title:'Big task',est:120,tag:0,rolled:0,done:false}]})"); await app.wait(600);
    await app.click('#now .pri'); await app.wait(600);                                    // Start My Day
    let s = await S(); t.check('starting point: 0 XP, no achievements', s.xp === 0 && Object.keys(s.achievements || {}).length === 0);

    await app.click('#now .pri'); await app.wait(900); s = await S();
    t.check('completing it earns its XP and the achievements it genuinely earns', s.xp > 200 && !!s.achievements['first-ripple'] && reconciles(s), 'xp=' + s.xp);
    const earned = s.xp;
    for (let i = 0; i < 12; i++) {
      await app.click('#top .task.done .circ'); await app.wait(500);                      // undo
      s = await S();
      if (s.xp !== 0 || Object.keys(s.achievements || {}).length) { t.check(`after undo #${i + 1} nothing is left behind`, false, `xp=${s.xp} ach=${Object.keys(s.achievements || {}).join()}`); break; }
      await app.click('#now .pri'); await app.wait(500);                                  // redo
      s = await S();
      if (s.xp !== earned) { t.check(`after redo #${i + 1} the XP is exactly what it was`, false, `xp=${s.xp} expected ${earned}`); break; }
    }
    await app.click('#top .task.done .circ'); await app.wait(600); s = await S();
    t.check('after 12 undo/redo cycles and a final undo there is exactly 0 XP, level 1 and no achievements', s.xp === 0 && Object.keys(s.achievements || {}).length === 0 && (await app.ev('SageUI.levelOf(SageUI.read().xp)')) === 1, `xp=${s.xp}`);
    t.check('the XP ledger still adds up to the balance', reconciles(s));
    t.check('"XP in one day" achievements were not farmed', !s.achievements['golden-scales'] && !s.achievements['waterfall']);

    // habits: toggling many times
    for (let i = 0; i < 10; i++) { await app.ev("document.querySelector('#habits .cbx').click()"); await app.wait(350); }
    s = await S();
    t.check('a habit checked and unchecked repeatedly leaves no XP behind', s.xp === 0 && Object.keys(s.achievements || {}).length === 0 && reconciles(s), `xp=${s.xp}`);
    t.check('no page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) { t.check('suite ran without crashing', false, e.stack || e.message); } finally { await app.close(); }
  process.exit(t.done() ? 1 : 0);
})();
