const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../src/core/progress.js');
const S = require('../../src/core/stats.js');
const M = require('../../src/core/migrate.js');

const mk = (extra = {}) => M.migrate({ setup: true, day: '2026-12-29', tasks: [], habits: [], exams: [], xp: 0, dayXp: 0, cleared: [], history: [], ...extra }).data;
const at = (y, m, d, h = 10) => new Date(y, m - 1, d, h);
const NOW = at(2026, 12, 29);
const hist = (date, done, left, xp = 10, cleared = false) => ({ date, done: new Array(done).fill('t'), left, xp, cleared });

test('ranges', () => {
  assert.deepEqual(S.rangeFor('today', NOW), { key: 'today', from: '2026-12-29', to: '2026-12-29' });
  assert.deepEqual([S.rangeFor('7d', NOW).from, S.rangeFor('7d', NOW).to], ['2026-12-23', '2026-12-29']);
  assert.equal(S.rangeFor('week', NOW).from, '2026-12-28');                    // Monday
  assert.equal(S.rangeFor('month', NOW).from, '2026-12-01');
  assert.equal(S.rangeFor('year', NOW).from, '2026-01-01');
  assert.equal(S.rangeFor('semester', NOW), null);
  assert.equal(S.rangeFor('semester', NOW, { semester: { start: '2026-09-01', end: '2027-01-15' } }).to, '2026-12-29');
  assert.equal(S.rangeFor('custom', NOW, { custom: { from: '2026-12-02', to: '2026-12-01' } }), null, 'reversed custom range is invalid');
  assert.deepEqual(S.previousRange({ from: '2026-12-23', to: '2026-12-29' }), { key: 'prev', from: '2026-12-16', to: '2026-12-22' });
});

test('empty data: every statistic is safe (zeros / null, no crashes, nothing invented)', () => {
  const s = mk(); const r = S.rangeFor('30d', NOW);
  const o = S.overview(s, r, NOW);
  assert.equal(o.tasks, 0); assert.equal(o.completionRate, null); assert.equal(o.rolloverRate, null); assert.deepEqual(o.vsPrevious, { tasks: null, xp: null, focusMin: null, habits: null });
  assert.ok(S.records(s, NOW).every(x => x.value === 0));
  assert.deepEqual(S.xpSeries(s, 'daily').points, []);
  assert.equal(S.heatmap(s, 'tasks', 2026, NOW).cells.every(c => c.value === 0 && c.level === 0), true);
  assert.equal(S.taskAnalytics(s, r, NOW).mostProductiveWeekday, null);
  assert.deepEqual(S.habitStats(s, r, NOW), []); assert.equal(S.focusStats(s, r).avgMin, null);
});

test('completion rate and rollover rate follow the documented definitions', () => {
  // 20 eligible task-day instances, 5 rolled over  => rollover rate 25%, completion 75%
  const s = mk({ history: [hist('2026-12-20', 8, 2), hist('2026-12-21', 7, 3)] });
  const o = S.overview(s, { from: '2026-12-20', to: '2026-12-29' }, NOW);
  assert.equal(o.plannedInstances, 20); assert.equal(o.rolloverEvents, 5);
  assert.equal(o.rolloverRate, 25); assert.equal(o.completionRate, 75);
});

test('the current unfinished day is excluded from rates', () => {
  const s = mk({ history: [hist('2026-12-28', 5, 5)], tasks: [{ id: 'a', title: 'a', done: true }, { id: 'b', title: 'b', done: false }] });
  const o = S.overview(s, { from: '2026-12-28', to: '2026-12-29' }, NOW);
  assert.equal(o.plannedInstances, 10); assert.equal(o.rolloverRate, 50);
});

test('one task rolled over three days is three rollover events but one unique task', () => {
  const s = mk({ history: [hist('2026-12-25', 0, 1), hist('2026-12-26', 0, 1), hist('2026-12-27', 0, 1)], rolls: [{ id: 'x', title: 'Report', date: '2026-12-27', days: 3 }] });
  const a = S.taskAnalytics(s, { from: '2026-12-25', to: '2026-12-29' }, NOW);
  assert.equal(a.rolloverEvents, 3); assert.equal(a.mostPostponed.filter(x => x.title === 'Report').length, 1); assert.equal(a.mostPostponed[0].days, 3);
});

test('comparison against the previous equal period', () => {
  const s = mk({ history: [hist('2026-12-10', 10, 0), hist('2026-12-26', 14, 0)] });
  const o = S.overview(s, { from: '2026-12-23', to: '2026-12-29' }, NOW);
  assert.equal(o.tasks, 14); assert.equal(o.vsPrevious.tasks, null, 'previous period had no tasks: no percentage');
  const s2 = mk({ history: [hist('2026-12-18', 10, 0), hist('2026-12-26', 14, 0)] });
  assert.equal(S.overview(s2, { from: '2026-12-23', to: '2026-12-29' }, NOW).vsPrevious.tasks, 40);
});

test('records: best day/week/month, streaks, focus and study, with the date achieved', () => {
  const s = mk({ history: [hist('2026-12-01', 3, 0, 30), hist('2026-12-02', 9, 0, 80), hist('2026-12-03', 4, 0, 40), hist('2026-11-30', 2, 0, 20)], cleared: ['2026-12-01', '2026-12-02', '2026-12-03'] });
  s.sessions.push({ id: 'a', kind: 'focus', date: '2026-12-02', seconds: 3000, completed: true, courseId: 'c1' }, { id: 'b', kind: 'focus', date: '2026-12-03', seconds: 600, completed: true });
  s.courses.push({ id: 'c1', name: 'ME 202' });
  const R = Object.fromEntries(S.records(s, NOW).map(r => [r.id, r]));
  assert.deepEqual([R['tasks-day'].value, R['tasks-day'].at], [9, '2026-12-02']);
  assert.equal(R['tasks-week'].value, 18);                                   // Mon Nov 30 .. Sun Dec 6: 2+3+9+4
  assert.equal(R['tasks-month'].value, 16);                                  // December only: 3+9+4
  assert.equal(R['xp-day'].value, 80);
  assert.equal(R['streak-cleared'].value, 3);
  assert.equal(R['focus-longest'].value, 50); assert.equal(R['focus-day'].value, 50);
  assert.equal(R['streak-focus'].value, 2);
  assert.equal(R['course-most'].detail, 'ME 202'); assert.equal(R['course-most'].value, 50);
  assert.equal(R['study-day'].value, 50);
});

test('records celebrate real improvements only: baseline first, then once per improvement', () => {
  const s = mk({ history: [hist('2026-12-01', 5, 0, 50)] });
  assert.deepEqual(S.detectNewRecords(s, NOW), [], 'first run sets a baseline silently');
  assert.deepEqual(S.detectNewRecords(s, NOW), [], 'restarting the app does not celebrate again');
  s.history.push(hist('2026-12-05', 8, 0, 90));
  const imp = S.detectNewRecords(s, NOW);
  assert.ok(imp.some(r => r.id === 'tasks-day' && r.value === 8 && r.previous === 5));
  assert.deepEqual(S.detectNewRecords(s, NOW), [], 'same value is not a new record');
  s.history = s.history.filter(h => h.date !== '2026-12-05');                // history corrected downwards
  assert.deepEqual(S.detectNewRecords(s, NOW), []); assert.equal(s.records['tasks-day'].value, 5, 'stored best follows the corrected data');
});

test('the first value of a record (from zero) is a starting point, never a celebration', () => {
  const s = mk(); assert.deepEqual(S.detectNewRecords(s, NOW), []);
  s.history.push(hist('2026-12-05', 3, 0, 30));
  assert.deepEqual(S.detectNewRecords(s, NOW), [], 'going from nothing to something is not breaking a record');
  s.history.push(hist('2026-12-06', 7, 0, 70));
  assert.ok(S.detectNewRecords(s, NOW).some(r => r.id === 'tasks-day' && r.previous === 3), 'beating a real earlier best is');
});

test('XP series reconciles with the live balance, nets reversals per source and marks level-ups', () => {
  const s = mk({ xp: 90 }); s.xpBase = 90;
  P.award(s, { key: 'a', src: 'task', xp: 10, date: '2026-12-27' }); P.award(s, { key: 'b', src: 'priority', xp: 10, date: '2026-12-27' });
  P.award(s, { key: 'c', src: 'habit', xp: 15, date: '2026-12-28' }); P.reverse(s, 'c', { date: '2026-12-28' }); P.award(s, { key: 'h2', src: 'habit', xp: 15, date: '2026-12-28' });
  P.award(s, { key: 'q', src: 'quest', xp: 20, date: '2026-12-29' }); P.award(s, { key: 'x', src: 'achievement', xp: 50, date: '2026-12-29' });
  s.xp = 90 + 10 + 10 + 15 + 20 + 50;
  const r = S.xpSeries(s, 'daily');
  assert.equal(r.reconciles, true); assert.equal(r.endBalance, s.xp); assert.equal(r.startingBalance, 90);
  assert.deepEqual(r.points.map(p => p.period), ['2026-12-27', '2026-12-28', '2026-12-29']);
  assert.equal(r.points[0].bySource.Tasks, 10); assert.equal(r.points[0].bySource['Priority bonuses'], 10, 'priority bonus is its own series, never counted twice');
  assert.equal(r.points[1].bySource.Habits, 15, 'habit reversed then re-awarded nets to 15');
  assert.equal(r.points[2].cumulative, 195);
  assert.deepEqual(r.levelUps.map(l => l.level), [2], 'crossed 100 XP on the 27th');
  assert.equal(S.xpSeries(s, 'weekly').points.length, 2, 'Sun 27th and Mon 28th are in different weeks'); assert.equal(S.xpSeries(s, 'monthly').points[0].total, 105);
  assert.equal(S.xpSeries(s, 'daily', { from: '2026-12-28', to: '2026-12-29' }).reconciles, false, 'a filtered range does not claim to reconcile');
});

test('heatmap: levels, no-data vs confirmed-zero, future days, year switching', () => {
  const s = mk({ history: [hist('2026-12-20', 1, 0), hist('2026-12-21', 4, 0), hist('2026-12-22', 8, 0), hist('2026-12-24', 12, 0)] });
  const h = S.heatmap(s, 'tasks', 2026, NOW); const c = d => h.cells.find(x => x.date === d);
  assert.equal(h.cells.length, 365);
  assert.equal(c('2026-12-24').level, 4); assert.equal(c('2026-12-20').level, 1);
  assert.equal(c('2026-12-23').state, 'zero', 'inside the tracked period with nothing recorded = confirmed zero');
  assert.equal(c('2026-06-01').state, 'nodata', 'before tracking began = no data');
  assert.equal(c('2026-12-30').state, 'future');
  assert.equal(c('2026-12-24').detail.tasks, 12);
  assert.ok(S.heatmap(s, 'tasks', 2024, NOW).cells.length === 366, '2024 is a leap year');
  assert.ok(h.years.includes(2026));
  assert.equal(S.heatmap(s, 'cleared', 2026, NOW).cells.every(x => x.value === 0), true);
});

test('habit stats only count the days a habit existed', () => {
  const s = mk({ habits: [{ id: 'h', name: 'Read', days: ['2026-12-20', '2026-12-21', '2026-12-23'] }, { id: 'old', name: 'Old', days: ['2026-11-01', '2026-11-02'], archived: true, archivedAt: '2026-11-04' }] });
  const [r, old] = S.habitStats(s, { from: '2026-11-01', to: '2026-12-29' }, NOW);
  assert.equal(r.eligibleDays, 10, 'counted from the first check-in (creation date unknown), not from November');
  assert.equal(r.done, 3); assert.equal(r.percent, 30);
  assert.equal(old.eligibleDays, 4, 'stops at the archive date'); assert.equal(old.percent, 50);
  s.habits[0].created = '2026-12-15';
  assert.equal(S.habitStats(s, { from: '2026-11-01', to: '2026-12-29' }, NOW)[0].eligibleDays, 15, 'a known creation date wins');
  const c = S.consistency(S.habitStats(s, { from: '2026-11-01', to: '2026-12-29' }, NOW)); assert.equal(c.most.name, 'Old');
});

test('task analytics: unavailable (null) when it was never recorded; real values when it was', () => {
  const s = mk(); P.recordTask(s, { id: 'a', title: 'A', tag: 0, est: 15, cat: 'academics' }, { now: at(2026, 12, 29, 9) }); P.recordTask(s, { id: 'b', title: 'B', tag: 2, est: 15 }, { now: at(2026, 12, 28, 9) });
  const r = { from: '2026-12-01', to: '2026-12-29' };
  let a = S.taskAnalytics(s, r, NOW);
  assert.equal(a.created, null); assert.equal(a.deleted, null);
  assert.equal(a.byPriority['Urgent & Important'], 1); assert.equal(a.byCategory.Academics, 1); assert.equal(a.byCategory.Uncategorized, 1);
  assert.equal(a.mostProductiveWeekday, 'Monday'); assert.equal(a.mostProductiveHour, 9);
  s.activity.push({ type: 'task-added', date: '2026-12-29' }, { type: 'task-added', date: '2026-12-29' }, { type: 'task-deleted', date: '2026-12-29' });
  a = S.taskAnalytics(s, r, NOW); assert.equal(a.created, 2); assert.equal(a.deleted, 1);
});

test('focus analytics exclude breaks from focus time and compute Just Start continuation', () => {
  const s = mk(); s.categories = M.DEFAULT_CATEGORIES;
  s.sessions.push(
    { id: '1', kind: 'focus', date: '2026-12-28', start: at(2026, 12, 28, 9).toISOString(), seconds: 1500, completed: true, cat: 'academics' },
    { id: '2', kind: 'focus', date: '2026-12-28', start: at(2026, 12, 28, 14).toISOString(), seconds: 300, justStart: true, continued: true, completed: true },
    { id: '3', kind: 'focus', date: '2026-12-29', start: at(2026, 12, 29, 9).toISOString(), seconds: 300, justStart: true, continued: false, completed: false, interrupted: true },
    { id: '4', kind: 'break', date: '2026-12-28', seconds: 300, overdueSeconds: 120 }, { id: '5', kind: 'break', date: '2026-12-28', seconds: 600, overdueSeconds: 0 });
  const f = S.focusStats(s, { from: '2026-12-01', to: '2026-12-29' });
  assert.equal(f.totalMin, 35); assert.equal(f.sessions, 3); assert.equal(f.completed, 2); assert.equal(f.interrupted, 1);
  assert.equal(f.justStart, 2); assert.equal(f.justStartContinueRate, 50);
  assert.equal(f.avgBreakMin, 7.5); assert.equal(f.avgOverdueBreakMin, 2);
  assert.equal(f.byCategory.Academics, 25); assert.equal(f.byWeekday.Monday, 30); assert.equal(f.byHour['9'], 30);
});
