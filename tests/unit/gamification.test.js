const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../src/core/progress.js');
const A = require('../../src/core/achievements.js');
const Q = require('../../src/core/quests.js');
const M = require('../../src/core/migrate.js');

const mk = (extra = {}) => M.migrate({ setup: true, day: '2026-12-29', tasks: [], habits: [], exams: [], xp: 0, dayXp: 0, cleared: [], history: [], ...extra }).data;
const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h);
const NOW = at(2026, 12, 29, 10);
const task = (id, extra = {}) => ({ id, title: id, tag: 1, est: 30, rolled: 0, ...extra });
const doTask = (s, t, now = NOW) => { P.recordTask(s, t, { now }); };
const ids = l => l.map(x => x.id);

/* ================= achievements ================= */
test('40 achievements, unique ids, rarity rewards match the spec, every metric exists', () => {
  assert.equal(A.DEFS.length, 40);
  assert.equal(new Set(ids(A.DEFS)).size, 40);
  const reward = { common: 10, uncommon: 25, rare: 50, epic: 100, legendary: 250 };
  for (const d of A.DEFS) assert.equal(d.xp, reward[d.rarity], d.id);
  const m = P.metrics(mk(), NOW);
  for (const d of A.DEFS) assert.ok(d.metric in m, `${d.id} uses unknown metric ${d.metric}`);
});

test('first task unlocks First Ripple once, pays 10 XP once, even if evaluated repeatedly', () => {
  const s = mk(); doTask(s, task('a'));
  const u = A.evaluate(s, NOW);
  assert.deepEqual(ids(u), ['first-ripple']);
  assert.equal(s.xp, 10); assert.equal(s.dayXp, 10);
  assert.equal(s.ledger.filter(t => t.key === 'ach:first-ripple').length, 1);
  assert.deepEqual(A.evaluate(s, NOW), []); assert.deepEqual(A.evaluate(s, NOW), []);
  assert.equal(s.xp, 10);
});

const sumXp = s => s.ledger.reduce((n, t) => n + t.xp, 0);

test('undoing the task behind an achievement takes the achievement and its XP back; redoing pays it once again', () => {
  const s = mk(); const t = task('a'); doTask(s, t); A.evaluate(s, NOW);
  assert.equal(s.xp, 10); assert.ok(s.achievements['first-ripple']);
  P.undoTask(s, 'a');
  assert.deepEqual(ids(A.revoke(s, NOW)), ['first-ripple']);
  assert.equal(s.achievements['first-ripple'], undefined); assert.equal(s.xp, 0); assert.equal(s.dayXp, 0);
  assert.equal(P.reconcile(s).ok, true);
  assert.deepEqual(A.revoke(s, NOW), [], 'nothing left to take back');
  doTask(s, t); assert.deepEqual(ids(A.evaluate(s, NOW)), ['first-ripple']);
  assert.equal(s.xp, 10); assert.equal(P.active(s, 'ach:first-ripple').xp, 10);
  assert.equal(P.reconcile(s).ok, true);
});

test('achievements that are still earned are never taken back', () => {
  const s = mk(); doTask(s, task('a')); doTask(s, task('b')); A.evaluate(s, NOW);
  P.undoTask(s, 'b'); assert.deepEqual(A.revoke(s, NOW), []); assert.ok(s.achievements['first-ripple']);
});

test('completing and undoing over and over can never farm XP, levels or "XP in one day" achievements', () => {
  const s = mk(); const big = task('big', { est: 120, tag: 0 });     // 100 base + 100 priority bonus per completion
  for (let i = 0; i < 30; i++) {
    doTask(s, big);
    P.award(s, { key: 'task:' + i, src: 'task', ref: 'big', xp: 100, date: '2026-12-29' }); s.xp += 100; P.award(s, { key: 'prio:' + i, src: 'priority', ref: 'big', xp: 100, date: '2026-12-29' }); s.xp += 100;
    A.evaluate(s, NOW);
    P.undoTask(s, 'big'); for (const k of ['task:' + i, 'prio:' + i]) { const tx = P.reverse(s, k, { date: '2026-12-29' }); if (tx) s.xp += tx.xp; }
    A.revoke(s, NOW);
  }
  assert.equal(s.xp, 0, 'every point was taken back'); assert.deepEqual(Object.keys(s.achievements), []); assert.equal(sumXp(s), 0);
  assert.equal(P.metrics(s, NOW).baseXpBestDay, 0, 'reversed XP no longer counts toward the best day');
  assert.equal(P.levelOf(s.xp), 1);
});

test('"base XP in one day" drops when an award is reversed, even if the reversal happens on a later day', () => {
  const s = mk(); P.award(s, { key: 'task:x', src: 'task', ref: 'x', xp: 60, date: '2026-12-28' }); s.xp += 60;
  assert.equal(P.metrics(s, NOW).baseXpBestDay, 60);
  const tx = P.reverse(s, 'task:x', { date: '2026-12-29', ts: +NOW }); s.xp += tx.xp;
  assert.equal(P.metrics(s, NOW).baseXpBestDay, 0);
});

test('retroactive unlocks from legacy history are flagged, paid once and dated today (not backfilled)', () => {
  const hist = []; for (let i = 0; i < 12; i++) hist.push({ date: P.shift('2026-12-01', i), done: new Array(10).fill('x'), xp: 100, cleared: i < 8, left: 0 });
  const s = mk({ history: hist, cleared: hist.filter(h => h.cleared).map(h => h.date) });
  const u = A.evaluate(s, NOW, { retro: true });
  const got = ids(u);
  for (const id of ['first-ripple', 'little-guppy', 'growing-koi', 'koi-keeper', 'busy-little-frog', 'flowing-waters', 'a-calm-morning', 'three-lily-pads', 'lotus-bloom'])
    assert.ok(got.includes(id), 'expected ' + id + ' in ' + got.join(','));
  assert.ok(!got.includes('guardian-of-the-pond'));
  assert.ok(u.every(x => x.retro) && Object.values(s.achievements).every(a => a.retro));
  assert.ok(s.ledger.every(t => t.date === '2026-12-29' && t.meta && t.meta.retro), 'rewards are dated today, history untouched');
  assert.equal(s.history[0].xp, 100, 'historical daily XP unchanged');
  assert.deepEqual(A.evaluate(s, NOW, { retro: true }), [], 'second pass finds nothing');
});

test('achievement/quest XP never chains into XP-based milestones (base task+habit XP only)', () => {
  const s = mk(); const d = '2026-12-29';
  P.award(s, { key: 'task:a:base', src: 'task', xp: 50, date: d });
  P.award(s, { key: 'ach:x', src: 'achievement', xp: 250, date: d });
  P.award(s, { key: 'quest:q', src: 'quest', xp: 35, date: d });
  assert.equal(P.metrics(s, NOW).baseXpBestDay, 50);
  P.award(s, { key: 'habit:h:1', src: 'habit', xp: 15, date: d }); P.award(s, { key: 'task:b:base', src: 'task', xp: 40, date: d });
  assert.equal(P.metrics(s, NOW).baseXpBestDay, 105);
  assert.ok(A.evaluate(s, NOW).some(x => x.id === 'golden-scales'));
});

test('streak, habit and special achievements unlock at their thresholds', () => {
  const days = []; for (let i = 0; i < 7; i++) days.push(P.shift('2026-12-20', i));
  const s = mk({ cleared: days, habits: [{ id: 'h', name: 'W', days }] });
  const got = ids(A.evaluate(s, NOW));
  for (const id of ['a-calm-morning', 'three-lily-pads', 'lotus-bloom', 'perfect-pond', 'new-seed', 'sprouting-bamboo', 'garden-keeper']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('steady-current'));
});

test('focus, study and legend achievements', () => {
  const s = mk({ xp: P.need(20) });
  s.sessions.push({ id: 'a', kind: 'focus', date: '2026-12-01', seconds: 300 * 60, completed: true, courseId: 'c' });
  s.sessions.push({ id: 'b', kind: 'focus', date: '2026-12-02', seconds: 300, completed: true, justStart: true });
  const got = ids(A.evaluate(s, NOW));
  for (const id of ['still-waters', 'a-single-drop', 'bamboo-grove', 'legend-of-the-pond']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('deep-waters'));
});

test('progressAll reports value, target and percentage', () => {
  const s = mk(); for (let i = 0; i < 5; i++) doTask(s, task('t' + i));
  const p = A.progressAll(s, NOW).find(x => x.id === 'little-guppy');
  assert.deepEqual([p.value, p.target, p.pct, p.unlocked], [5, 10, 50, false]);
});

/* ================= quests ================= */
test('generation: one quest per tier, with the spec rewards, deterministic for a day', () => {
  const s = mk({ tasks: [task('a'), task('b')], habits: [{ id: 'h', name: 'W', days: [] }] });
  const a = Q.generate(Q.context(s, NOW), {}), b = Q.generate(Q.context(s, NOW), {});
  assert.deepEqual(a, b);
  assert.deepEqual(a.map(q => q.tier), ['easy', 'medium', 'challenging']);
  assert.deepEqual(a.map(q => q.xp), [10, 20, 35]);
  assert.equal(new Set(a.map(q => q.metric)).size, 3);
});

test('empty planner still gets achievable fallback quests', () => {
  const list = Q.generate(Q.context(mk(), at(2026, 12, 29, 15)), {});
  assert.deepEqual(ids(list), ['first-splash', 'stillness', 'three-ripples']);
});

test('never assigns impossible quests (checked across many seeds)', () => {
  const noOverdue = mk({ tasks: [task('a'), task('b'), task('c')] });
  const withOverdue = mk({ tasks: [task('a', { rolled: 2 }), task('b'), task('c')] });
  const withCourse = mk({ tasks: [task('a')], courses: [{ id: 'c1', name: 'ME 202' }] });
  let sawUpstream = false, sawScholar = false;
  for (let n = 0; n < 60; n++) {
    assert.ok(!ids(Q.generate(Q.context(noOverdue, NOW), { seedN: n })).includes('upstream'), 'upstream without overdue tasks');
    assert.ok(!ids(Q.generate(Q.context(mk({ tasks: [task('a')] }), at(2026, 12, 29, 14)), { seedN: n })).includes('morning-ripple'), 'morning quest after the morning');
    assert.ok(!ids(Q.generate(Q.context(noOverdue, NOW), { seedN: n })).includes('scholars-pond'), 'academic quest without academics');
    assert.ok(!ids(Q.generate(Q.context(mk({ tasks: [task('a')] }), NOW), { seedN: n })).some(i => ['lily-pad-leap', 'golden-current', 'garden-care'].includes(i)), 'needs more tasks/habits than exist');
    if (ids(Q.generate(Q.context(withOverdue, NOW), { seedN: n })).includes('upstream')) sawUpstream = true;
    if (ids(Q.generate(Q.context(withCourse, NOW), { seedN: n })).includes('scholars-pond')) sawScholar = true;
  }
  assert.ok(sawUpstream && sawScholar, 'when possible, those quests do get offered');
});

test('avoiding yesterday\'s quests measurably reduces repeats (perfect variety is not always possible)', () => {
  const s = mk({ tasks: [task('a'), task('b'), task('c'), task('d', { tag: 0 })], habits: [{ id: 'h1', name: 'a', days: [] }, { id: 'h2', name: 'b', days: [] }, { id: 'h3', name: 'c', days: [] }] });
  const day1 = ids(Q.generate(Q.context(s, NOW), {}));
  let withAvoid = 0, without = 0;
  for (let n = 1; n <= 40; n++) {
    withAvoid += Q.generate(Q.context(s, NOW), { seedN: n, avoid: day1 }).filter(q => day1.includes(q.id)).length;
    without += Q.generate(Q.context(s, NOW), { seedN: n }).filter(q => day1.includes(q.id)).length;
  }
  assert.ok(withAvoid < without, `with avoid ${withAvoid} should be below ${without}`);
});

test('every tier always gets a quest, whatever the planner looks like', () => {
  for (const hour of [6, 10, 14, 22]) for (const extra of [{}, { tasks: [task('a', { rolled: 3 })] }, { courses: [{ id: 'c', name: 'x' }] }, { habits: [{ id: 'h', name: 'h', days: [] }] }])
    for (let n = 0; n < 25; n++) { const l = Q.generate(Q.context(mk(extra), at(2026, 12, 29, hour)), { seedN: n }); assert.equal(l.length, 3); assert.ok(l.every(q => q && q.id)); }
});

test('quests persist for the day, and a new day starts fresh (no carry-over)', () => {
  const s = mk({ tasks: [task('a'), task('b'), task('c')] });
  const a = Q.ensure(s, NOW), again = Q.ensure(s, at(2026, 12, 29, 20));
  assert.equal(a, again);
  const next = Q.ensure(s, at(2026, 12, 30, 9));
  assert.notEqual(next, a); assert.equal(Object.keys(s.quests).length, 2);
  assert.equal(s.quests['2026-12-29'].list.length, 3, 'yesterday kept for statistics');
});

const fixed = (s, list) => { s.quests = { '2026-12-29': { list, rerolled: false, done: {}, bonus: false } }; };
const QD = id => { const q = Q.byId[id]; return { id: q.id, tier: q.tier, name: q.name, desc: q.desc, metric: q.metric, target: q.target, xp: Q.REWARD[q.tier] }; };

test('sync pays a quest once, reverses it on undo, restores it on redo, no duplicates', () => {
  const s = mk({ xp: 100 }); fixed(s, [QD('morning-ripple'), QD('stillness'), QD('golden-current')]);
  const t = task('a'); doTask(s, t, at(2026, 12, 29, 9));
  let r = Q.sync(s, NOW); assert.deepEqual(r.changes.map(c => c.type), ['done']); assert.equal(s.xp, 110);
  assert.equal(Q.sync(s, NOW).changes.length, 0, 'second sync pays nothing');
  P.undoTask(s, 'a');
  r = Q.sync(s, NOW); assert.deepEqual(r.changes.map(c => c.type), ['undone']); assert.equal(s.xp, 100);
  doTask(s, t, at(2026, 12, 29, 9));
  r = Q.sync(s, NOW); assert.equal(r.changes.length, 1); assert.equal(s.xp, 110);
  assert.equal(P.sum(s), 10, 'ledger agrees with the balance change');
});

test('completing all three pays the 15 XP bonus once; undoing one removes the bonus', () => {
  const s = mk({ xp: 0 }); fixed(s, [QD('morning-ripple'), QD('stillness'), QD('first-splash')]);
  doTask(s, task('a'), at(2026, 12, 29, 9));
  s.sessions.push({ id: 'f', kind: 'focus', date: '2026-12-29', seconds: 1800, completed: true }, { id: 'j', kind: 'focus', date: '2026-12-29', seconds: 300, completed: true, justStart: true });
  Q.sync(s, NOW);
  assert.equal(s.xp, 10 + 20 + 10 + 15);
  assert.equal(s.quests['2026-12-29'].bonus, true);
  assert.equal(Q.sync(s, NOW).delta, 0);
  s.sessions = s.sessions.filter(x => x.id !== 'f');                                // focus minutes no longer satisfy "stillness"
  const r = Q.sync(s, NOW);
  assert.equal(s.xp, 10 + 10, 'stillness (20) and the bonus (15) were taken back'); assert.ok(r.changes.some(c => c.type === 'bonus-undone'));
  assert.equal(s.quests['2026-12-29'].bonus, false);
});

test('reroll: once per day, only replaces unfinished quests, keeps completed ones', () => {
  const s = mk({ tasks: [task('a'), task('b'), task('c')], habits: [{ id: 'h', name: 'x', days: [] }] });
  fixed(s, [QD('morning-ripple'), QD('stillness'), QD('deep-meditation')]);
  doTask(s, task('z'), at(2026, 12, 29, 9));
  Q.sync(s, NOW);
  const r = Q.reroll(s, NOW);
  assert.equal(r.ok, true);
  assert.equal(r.list[0].id, 'morning-ripple', 'completed quest kept');
  assert.notEqual(r.list[1].id + r.list[2].id, 'stillnessdeep-meditation');
  assert.equal(Q.reroll(s, NOW).ok, false, 'only one reroll per day');
  assert.ok(Math.abs(P.sum(s) - 10) < 1e-9, 'reroll does not pay or remove completed rewards');
});

test('reroll refused when everything is already complete', () => {
  const s = mk(); fixed(s, [QD('first-splash'), QD('stillness'), QD('deep-meditation')]);
  s.sessions.push({ id: 'j', kind: 'focus', date: '2026-12-29', seconds: 6000, completed: true, justStart: true });
  assert.equal(Q.reroll(s, NOW).ok, false);
});

test('quest progress for the UI', () => {
  const s = mk(); fixed(s, [QD('first-splash'), QD('stillness'), QD('deep-meditation')]);
  s.sessions.push({ id: 'f', kind: 'focus', date: '2026-12-29', seconds: 900, completed: true });
  const t = Q.today(s, NOW);
  assert.deepEqual(t.map(q => [q.value, q.target, q.complete]), [[0, 1, false], [15, 30, false], [15, 90, false]]);
});
