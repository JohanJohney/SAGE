const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../src/core/progress.js');
const M = require('../../src/core/migrate.js');

const fresh = (extra = {}) => M.migrate({ setup: true, tasks: [], habits: [], exams: [], xp: 100, dayXp: 0, cleared: [], history: [], ...extra }).data;
const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h);

test('levels follow the existing thresholds', () => {
  assert.equal(P.levelOf(0), 1); assert.equal(P.levelOf(99), 1); assert.equal(P.levelOf(100), 2);
  assert.equal(P.levelOf(299), 2); assert.equal(P.levelOf(300), 3); assert.equal(P.levelOf(1000), 5);
});

test('ledger: an award is paid once per key', () => {
  const s = fresh();
  assert.ok(P.award(s, { key: 'task:a:base', src: 'task', xp: 10 }));
  assert.equal(P.award(s, { key: 'task:a:base', src: 'task', xp: 10 }), null);
  assert.equal(s.ledger.length, 1);
  assert.equal(P.award(s, { key: 'x', src: 'task', xp: 0 }), null, 'zero is not recorded');
});

test('ledger: undo appends a reversal, never edits history, and re-awarding works once', () => {
  const s = fresh({ xp: 100 });
  P.award(s, { key: 'task:a:base', src: 'task', xp: 10 });
  const snapshot = JSON.stringify(s.ledger[0]);
  const rev = P.reverse(s, 'task:a:base');
  assert.equal(rev.xp, -10); assert.equal(rev.reverses, s.ledger[0].id);
  assert.equal(JSON.stringify(s.ledger[0]), snapshot, 'original entry untouched');
  assert.equal(P.reverse(s, 'task:a:base'), null, 'cannot reverse twice');
  assert.equal(P.sum(s), 0);
  assert.ok(P.award(s, { key: 'task:a:base', src: 'task', xp: 10 }), 'redo after undo pays again');
  assert.equal(P.award(s, { key: 'task:a:base', src: 'task', xp: 10 }), null, '...but only once');
  assert.equal(P.sum(s), 10); assert.equal(s.ledger.length, 3);
});

test('undo/redo 50 times never inflates XP', () => {
  const s = fresh({ xp: 100 });
  for (let i = 0; i < 50; i++) { P.award(s, { key: 'k', src: 'task', xp: 25 }); P.reverse(s, 'k'); }
  P.award(s, { key: 'k', src: 'task', xp: 25 });
  assert.equal(P.sum(s), 25);
});

test('balance and reconcile use the starting balance', () => {
  const s = fresh({ xp: 100 });                     // migrate sets xpBase = 100
  assert.equal(s.xpBase, 100);
  P.award(s, { key: 'a', src: 'task', xp: 20 }); P.award(s, { key: 'b', src: 'habit', xp: 15 });
  s.xp += 35;
  assert.deepEqual(P.reconcile(s), { ok: true, balance: 135, live: 135, diff: 0 });
  s.xp += 5;                                         // someone changed XP outside the ledger
  assert.equal(P.reconcile(s).ok, false); assert.equal(P.reconcile(s).diff, 5);
});

test('events: undo marks the latest matching completion only', () => {
  const s = fresh();
  const t = { id: 't1', title: 'A', tag: 0, est: 30, rolled: 0 };
  P.recordTask(s, t, { now: at(2026, 12, 29, 8) }); P.undoTask(s, 't1'); P.recordTask(s, t, { now: at(2026, 12, 29, 9) });
  assert.equal(s.activity.filter(e => !e.undone).length, 1);
  assert.equal(s.activity.filter(e => e.undone).length, 1);
  assert.equal(P.undoTask(s, 'nope'), null);
});

test('streak helpers', () => {
  const d = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11'];
  assert.deepEqual(P.runs(d).map(r => r.length), [3, 2]);
  assert.equal(P.longestRun(d).length, 3);
  assert.equal(P.currentRun(d, '2026-12-11'), 2);
  assert.equal(P.currentRun(d, '2026-12-12'), 2, 'yesterday still counts until today ends');
  assert.equal(P.currentRun(d, '2026-12-13'), 0);
  assert.equal(P.longestRun([]).length, 0);
  assert.equal(P.runs(['2026-12-31', '2027-01-01']).length, 1, 'crosses year boundary');
});

test('dayTable merges legacy history, events, habits, cleared, sessions without double counting', () => {
  const s = fresh({
    history: [{ date: '2026-12-27', done: ['a', 'b', 'c'], xp: 70, cleared: true, left: 1 }, { date: '2026-12-28', done: ['x'], xp: 10, cleared: false, left: 2 }],
    cleared: ['2026-12-27'], habits: [{ id: 'h1', name: 'W', days: ['2026-12-27', '2026-12-28'] }],
  });
  P.recordTask(s, { id: 't', title: 'T', tag: 0, est: 15, rolled: 2, course: 'c1' }, { now: at(2026, 12, 29, 8) });
  s.sessions.push({ id: 's1', kind: 'focus', date: '2026-12-29', seconds: 1800, completed: true, courseId: 'c1' }, { id: 's2', kind: 'break', date: '2026-12-29', seconds: 300 }, { id: 's3', kind: 'focus', date: '2026-12-29', seconds: 300, justStart: true, completed: true });
  const T = P.dayTable(s, '2026-12-29');
  assert.equal(T['2026-12-27'].tasks, 3); assert.equal(T['2026-12-27'].cleared, true); assert.equal(T['2026-12-27'].habits, 1); assert.equal(T['2026-12-27'].planned, 4);
  assert.equal(T['2026-12-28'].left, 2);
  const t = T['2026-12-29'];
  assert.equal(t.tasks, 1); assert.equal(t.academic, 1); assert.equal(t.overdueDone, 1); assert.equal(t.important, 1); assert.equal(t.early, 1);
  assert.equal(t.focusMin, 35, 'breaks are excluded'); assert.equal(t.studyMin, 30); assert.equal(t.justStart, 1); assert.equal(t.focusSessions, 2);
});

test('dayTable does not count fewer tasks than are actually ticked today (pre-upgrade completions)', () => {
  const s = fresh({ tasks: [{ id: 'a', title: 'a', done: true }, { id: 'b', title: 'b', done: true }] });
  assert.equal(P.dayTable(s, '2026-12-29')['2026-12-29'].tasks, 2);
});

test('metrics: totals, streaks, no-rollover run, habit streaks, garden keeper', () => {
  const hist = []; for (let i = 1; i <= 8; i++) hist.push({ date: `2026-12-${String(i).padStart(2, '0')}`, done: ['a', 'b'], xp: 30, cleared: i !== 4, left: i === 4 ? 1 : 0 });
  const cleared = hist.filter(h => h.cleared).map(h => h.date);
  const days = hist.map(h => h.date);
  const s = fresh({ history: hist, cleared, xp: 1000, habits: [{ id: 'h', name: 'W', days }, { id: 'g', name: 'R', days: days.filter(d => d !== '2026-12-02') }] });
  const m = P.metrics(s, at(2026, 12, 9));
  assert.equal(m.tasksTotal, 16);
  assert.equal(m.clearedTotal, 7); assert.equal(m.clearedStreakBest, 4); assert.equal(m.clearedStreak, 4);
  assert.equal(m.noRolloverRun, 4, 'days 5-8 had no leftovers (day 4 had one)');
  assert.equal(m.habitStreakMax, 8);
  assert.equal(m.gardenKeeper, 6, 'both habits done on 3..8');
  assert.equal(m.level, 5);
});

test('metrics: focus, study, just-start totals and exam guardian', () => {
  const s = fresh({ examPrep: { e1: { examDate: '2026-12-20', days: { '2026-12-17': { done: true }, '2026-12-18': { done: true } } }, e2: { examDate: '2026-12-21', days: { '2026-12-19': { done: true }, '2026-12-20': { done: false } } }, e3: { examDate: '2027-02-01', days: { '2026-12-28': { done: true } } } } });
  s.sessions.push({ id: 'a', kind: 'focus', date: '2026-12-01', seconds: 3600, completed: true, courseId: 'c' }, { id: 'b', kind: 'focus', date: '2026-12-02', seconds: 300, completed: true, justStart: true });
  const m = P.metrics(s, at(2026, 12, 29));
  assert.equal(m.focusMinutes, 65); assert.equal(m.studyMinutes, 60); assert.equal(m.justStartSessions, 1); assert.equal(m.focusSessions, 2);
  assert.equal(m.examsGuarded, 1, 'only e1: finished, all prep done. e2 missed a day, e3 is still upcoming');
});
