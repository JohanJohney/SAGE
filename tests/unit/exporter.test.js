const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../src/core/exporter.js');
const M = require('../../src/core/migrate.js');

const base = () => M.migrate({
  setup: true, day: '2026-12-28', started: true, xp: 500, dayXp: 20, cleared: ['2026-12-20'], bonus: false, nudge: '08:00', sent: {}, gen: {}, rolls: [], updated: 1,
  tasks: [{ id: 't1', title: 'Report', est: 60, tag: 0, rolled: 1, done: false }, { id: 't2', title: '=HYPERLINK("http://evil","x")', est: 15, tag: 2, rolled: 0, done: true }],
  habits: [{ id: 'h1', name: 'Workout', days: ['2026-12-26'] }], exams: [{ id: 'e1', course: 'ME 202', date: '2027-01-10' }],
  history: [{ date: '2026-12-27', done: ['A, with comma', 'B "quoted"'], xp: 40, cleared: false, left: 1 }],
}).data;

test('full export wraps the data with version + timestamp and parses back identically', () => {
  const s = base();
  const ex = E.buildExport(s, { appVersion: '1.2.3', now: new Date('2026-12-29T10:00:00Z') });
  assert.equal(ex.format, 'sage-export'); assert.equal(ex.appVersion, '1.2.3'); assert.equal(ex.exportedAt, '2026-12-29T10:00:00.000Z'); assert.equal(ex.schemaVersion, 2);
  const p = E.parseFile(JSON.stringify(ex));
  assert.equal(p.ok, true);
  assert.deepEqual(p.data, s);
});

test('CSV neutralises spreadsheet formulas but leaves numbers alone', () => {
  assert.equal(E.cell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(E.cell('+1'), "'+1");
  assert.equal(E.cell('-2'), "'-2");
  assert.equal(E.cell('@cmd'), "'@cmd");
  assert.equal(E.cell('\tx'), "'\tx");
  assert.equal(E.cell(-5), '-5');
  assert.equal(E.cell(12.5), '12.5');
  assert.equal(E.cell('safe'), 'safe');
  assert.equal(E.cell('a,b'), '"a,b"');
  assert.equal(E.cell('say "hi"'), '"say ""hi"""');
  assert.equal(E.cell(null), '');
});

test('tasks CSV: header, BOM, formula-safe, includes history rows with commas/quotes', () => {
  const csv = E.tasksCsv(base());
  assert.ok(csv.startsWith('﻿Source,Date,Title'));
  assert.ok(csv.includes(`'=HYPERLINK`), 'formula task title must be defused');
  assert.ok(!/(^|,)=HYPERLINK/m.test(csv));
  assert.ok(csv.includes('"A, with comma"'));
  assert.ok(csv.includes('"B ""quoted"""'));
  assert.ok(csv.includes('\r\n'));
});

test('habit / stats / session CSVs have the expected rows', () => {
  const s = base();
  assert.match(E.habitsCsv(s), /Workout,2026-12-26,done/);
  assert.match(E.statsCsv(s), /2026-12-27,2,1,40,no/);
  assert.equal(E.sessionsCsv(s).trim().split('\r\n').length, 1, 'header only when there are no sessions');
});

test('parseFile rejects bad files safely', () => {
  assert.equal(E.parseFile('nope').ok, false);
  assert.equal(E.parseFile('{"a":1}').ok, false);
  assert.equal(E.parseFile(JSON.stringify({ format: 'sage-export', data: { tasks: 'x' } })).ok, false);
  assert.equal(E.parseFile(JSON.stringify({ format: 'sage-export', data: { v: 99, tasks: [] } })).ok, false);
  assert.match(E.parseFile('nope').error, /not valid JSON/);
});

test('plan (merge): counts adds, skips and conflicts without changing anything', () => {
  const cur = base(); const before = JSON.stringify(cur);
  const inc = base();
  inc.tasks.push({ id: 't9', title: 'New one', est: 15, tag: 1, rolled: 0, done: false, cat: null, desc: '', notes: '', subs: [], deadline: null, course: null });
  inc.tasks[0].title = 'Report (edited elsewhere)';
  inc.habits[0].days.push('2026-12-27');
  inc.history.push({ date: '2026-12-26', done: ['Z'], xp: 10, cleared: false, left: 0 });
  const p = E.plan(cur, inc, 'merge');
  assert.equal(p.lists.tasks.add, 1); assert.equal(p.lists.tasks.conflict, 1); assert.equal(p.lists.tasks.skip, 1);
  assert.equal(p.lists.habits.merged, 1);
  assert.equal(p.history.add, 1); assert.equal(p.history.skip, 1);
  assert.deepEqual(p.conflicts.map(c => c.id), ['t1']);
  assert.equal(JSON.stringify(cur), before, 'plan must not mutate');
});

test('merge never changes XP and never duplicates records; running it twice adds nothing', () => {
  const cur = base(); const inc = base();
  inc.xp = 99999; inc.xpBase = 99999; inc.ledger = [{ id: 'L1', xp: 500 }]; inc.achievements = { first: { at: 'x', xp: 10 } };
  inc.tasks.push({ id: 't9', title: 'New', est: 15, tag: 1, rolled: 0, done: false, cat: null, desc: '', notes: '', subs: [], deadline: null, course: null });
  const once = E.apply(cur, inc, 'merge');
  assert.equal(once.xp, 500); assert.equal(once.xpBase, 500); assert.deepEqual(once.ledger, []); assert.deepEqual(once.achievements, {});
  assert.equal(once.tasks.length, 3);
  const twice = E.apply(once, inc, 'merge');
  assert.equal(twice.tasks.length, 3);
  assert.equal(twice.history.length, once.history.length);
});

test('merge keeps the current record on conflict unless told to use the imported one', () => {
  const cur = base(); const inc = base(); inc.tasks[0].title = 'Edited';
  assert.equal(E.apply(cur, inc, 'merge').tasks[0].title, 'Report');
  assert.equal(E.apply(cur, inc, 'merge', { t1: 'useImported' }).tasks[0].title, 'Edited');
});

test('merge unions habit days', () => {
  const cur = base(); const inc = base(); inc.habits[0].days = ['2026-12-25', '2026-12-26', '2026-12-27'];
  assert.deepEqual(E.apply(cur, inc, 'merge').habits[0].days, ['2026-12-25', '2026-12-26', '2026-12-27']);
});

test('replace takes everything from the file, including XP', () => {
  const cur = base(); const inc = base(); inc.xp = 42; inc.tasks = [];
  const out = E.apply(cur, inc, 'replace');
  assert.equal(out.xp, 42); assert.equal(out.tasks.length, 0);
  assert.equal(E.plan(cur, inc, 'replace').replaceSummary.incomingXp, 42);
});

test('autoExportDue honours the schedule and never fires twice in a day', () => {
  assert.equal(E.autoExportDue('off', null, '2026-12-29'), false);
  assert.equal(E.autoExportDue('daily', null, '2026-12-29'), true);
  assert.equal(E.autoExportDue('daily', '2026-12-29', '2026-12-29'), false);
  assert.equal(E.autoExportDue('daily', '2026-12-28', '2026-12-29'), true);
  assert.equal(E.autoExportDue('weekly', '2026-12-23', '2026-12-29'), false);
  assert.equal(E.autoExportDue('weekly', '2026-12-22', '2026-12-29'), true);
  assert.equal(E.autoExportDue('monthly', '2026-12-01', '2026-12-29'), false);
  assert.equal(E.autoExportDue('monthly', '2026-11-30', '2026-12-01'), true);
  assert.equal(E.autoExportDue('bogus', null, '2026-12-29'), false);
});

test('importing a v1 file works (it is migrated first)', () => {
  const v1 = { setup: true, tasks: [{ id: 'q', title: 'old', est: 15, tag: 1, done: false }], habits: [], exams: [], xp: 77 };
  const p = E.parseFile(JSON.stringify({ format: 'sage-export', formatVersion: 1, data: v1 }));
  assert.equal(p.ok, true); assert.equal(p.data.v, 2); assert.equal(p.data.xp, 77);
});
