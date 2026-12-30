const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../src/core/migrate.js');

// A realistic v1 save (what the app wrote before the upgrade)
const v1 = () => ({
  setup: true, name: 'Alex', day: '2026-12-28', started: true, manual: false,
  tasks: [
    { id: 'a1', title: 'Finish ME 202 research', est: 60, tag: 0, rolled: 1, done: false },
    { id: 'a2', title: 'Reply to email', est: 15, tag: 2, rolled: 0, done: true },
  ],
  habits: [{ id: 'h1', name: 'Workout', days: ['2026-12-26', '2026-12-27'], icon: '🏋' }],
  exams: [{ id: 'e1', course: 'ME 202', date: '2027-01-10' }],
  xp: 340, dayXp: 20, bonus: false, cleared: ['2026-12-20'], history: [{ date: '2026-12-27', done: ['x'], xp: 55, cleared: false, left: 1 }],
  gen: { 'e1:2026-12-28': 1 }, rolls: [], nudge: '08:00', sent: {}, updated: 1766966400000, someFutureField: { keep: 'me' },
});

test('migrates v1 to the current version', () => {
  const r = M.migrate(v1());
  assert.equal(r.ok, true);
  assert.equal(r.from, 1);
  assert.equal(r.data.v, M.CURRENT_VERSION);
  assert.equal(r.changed, true);
});

test('does not mutate the input object', () => {
  const input = v1(); const copy = JSON.stringify(input);
  M.migrate(input);
  assert.equal(JSON.stringify(input), copy);
});

test('keeps every original value exactly as it was', () => {
  const input = v1();
  const out = M.migrate(input).data;
  for (const k of Object.keys(input)) {
    if (k === 'tasks' || k === 'habits' || k === 'exams') continue;
    assert.deepEqual(out[k], input[k], `field ${k} changed`);
  }
  for (const [i, t] of input.tasks.entries()) for (const k of Object.keys(t)) assert.deepEqual(out.tasks[i][k], t[k], `task field ${k}`);
  for (const [i, h] of input.habits.entries()) for (const k of Object.keys(h)) assert.deepEqual(out.habits[i][k], h[k], `habit field ${k}`);
  assert.deepEqual(out.someFutureField, { keep: 'me' });
});

test('existing XP becomes the starting balance, no invented history', () => {
  const out = M.migrate(v1()).data;
  assert.equal(out.xp, 340);
  assert.equal(out.xpBase, 340);
  assert.deepEqual(out.ledger, []);
  assert.deepEqual(out.achievements, {});
  assert.deepEqual(out.activity, []);
});

test('new task fields get safe defaults; habits are not given a made-up creation date', () => {
  const out = M.migrate(v1()).data;
  assert.equal(out.tasks[0].cat, null);
  assert.equal(out.tasks[0].desc, '');
  assert.deepEqual(out.tasks[0].subs, []);
  assert.equal(out.tasks[0].deadline, null);
  assert.equal(out.habits[0].created, undefined);
  assert.equal(out.habits[0].archived, false);
});

test('default categories are added once', () => {
  const out = M.migrate(v1()).data;
  assert.deepEqual(out.categories.map(c => c.id), ['academics', 'career', 'fitness', 'personal', 'faith', 'health', 'finance', 'household', 'other']);
});

test('is idempotent', () => {
  const once = M.migrate(v1()).data;
  const twice = M.migrate(once);
  assert.equal(twice.changed, false);
  const strip = o => { const c = JSON.parse(JSON.stringify(o)); delete c.migrations; return c; };
  assert.deepEqual(strip(twice.data), strip(once));
  assert.equal(M.needsMigration(once), false);
});

test('user settings are never overwritten by defaults', () => {
  const input = v1(); input.settings = { focus: { defaultMinutes: 50 } };
  const out = M.migrate(input).data;
  assert.equal(out.settings.focus.defaultMinutes, 50);
  assert.equal(out.settings.focus.shortBreak, 5);
});

test('refuses data from a newer version instead of downgrading it', () => {
  const r = M.migrate({ v: 99, tasks: [] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'newer');
});

test('rejects garbage without throwing', () => {
  for (const bad of [null, undefined, 5, 'x', [], true]) assert.equal(M.migrate(bad).ok, false);
});

test('missing ids are assigned instead of dropping the record', () => {
  const input = v1(); delete input.tasks[0].id;
  const out = M.migrate(input).data;
  assert.ok(out.tasks[0].id);
  assert.equal(out.tasks.length, 2);
});

test('validate catches structural problems', () => {
  assert.equal(M.validate(M.migrate(v1()).data).ok, true);
  assert.equal(M.validate({ tasks: 'nope' }).ok, false);
  assert.equal(M.validate({ tasks: [{ id: 'a', title: 'x' }, { id: 'a', title: 'y' }] }).ok, false);
  assert.equal(M.validate({ tasks: [{ id: 'a' }] }).ok, false);
  assert.equal(M.validate(null).ok, false);
});
