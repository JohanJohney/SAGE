const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../../src/core/history.js');
const P = require('../../src/core/progress.js');
const Q = require('../../src/core/quests.js');
const M = require('../../src/core/migrate.js');

const NOW = new Date(2026, 11, 29, 18);
const item = (id, title, extra = {}) => ({ id, title, tag: 1, est: 30, cat: null, course: null, exam: null, rolled: 0, desc: '', notes: '', subs: [], deadline: null, xp: 25, ...extra });
const mk = (extra = {}) => M.migrate({ setup: true, day: '2026-12-29', tasks: [], habits: [], exams: [], xp: 1000, dayXp: 0, cleared: [], history: [], ...extra }).data;
const sample = () => mk({
  courses: [{ id: 'c1', name: 'Statics', code: 'ME 230' }],
  history: [
    { date: '2026-12-28', done: ['Write lab report', 'Email advisor'], xp: 75, cleared: true, left: 0, items: [item('a', 'Write lab report', { tag: 0, xp: 50, cat: 'academics', course: 'c1', desc: 'Beam deflection', notes: 'Use the new rubric https://example.edu', subs: [{ id: 's1', title: 'Plot graphs', done: true }], rolled: 3 }), item('b', 'Email advisor', { xp: 25 })] },
    { date: '2026-12-27', done: ['Laundry'], xp: 25, cleared: false, left: 1, items: [item('c', 'Laundry', { cat: 'household', tag: 3 })] },
    { date: '2026-12-20', done: ['Old task one', 'Old task two'], xp: 40, cleared: true, left: 0 },                // legacy: titles only
  ],
  cleared: ['2026-12-28', '2026-12-20'],
  tasks: [{ id: 'cur1', title: 'Write lab report', est: 60, tag: 0, rolled: 2, done: false, deadline: { date: '2026-12-27', time: null } }, { id: 'cur2', title: 'Done today', est: 15, tag: 1, rolled: 0, done: true }],
  hiddenHistory: [],
});

test('rows: history items, legacy titles and current tasks all appear; each completed task once', () => {
  const r = H.rows(sample(), NOW);
  assert.equal(r.filter(x => x.source === 'history').length, 5);
  assert.equal(r.filter(x => x.legacy).length, 2);
  assert.equal(r.filter(x => x.source === 'current').length, 2);
  assert.equal(r.filter(x => x.title === 'Write lab report').length, 2, 'the past record and the still-open task are separate rows');
  assert.equal(r.find(x => x.id === 'a').courseName, 'Statics');
});

test('search: matches titles, descriptions, notes, subtasks, course and category; all words must match', () => {
  const s = sample();
  const ids = q => H.search(s, { q }, 'newest', NOW).map(x => x.id || x.title);
  assert.deepEqual(ids('deflection'), ['a'], 'description');
  assert.deepEqual(ids('rubric'), ['a'], 'notes');
  assert.deepEqual(ids('plot'), ['a'], 'subtask');
  assert.deepEqual(ids('statics'), ['a'], 'course name');
  assert.deepEqual(ids('household'), ['c'], 'category name');
  assert.deepEqual(ids('LAB report'), ['cur1', 'a'].filter(x => ids('LAB report').includes(x)), 'case-insensitive');
  assert.ok(ids('lab report').includes('a') && ids('lab report').includes('cur1'));
  assert.deepEqual(ids('lab zebra'), [], 'every word has to match');
  assert.ok(ids('old task').includes('Old task one'));
  assert.equal(H.search(s, { q: '' }, 'newest', NOW).length, 7);
});

test('search results carry highlight ranges', () => {
  const r = H.search(sample(), { q: 'lab rep' }, 'newest', NOW).find(x => x.id === 'a');
  assert.deepEqual(r.marks.title, [[6, 9], [10, 13]]);
  assert.deepEqual(H.highlight('aaa aaa', ['aa']), [[0, 2], [4, 6]]);
  assert.deepEqual(H.highlight('abcabc', ['abc', 'bca']), [[0, 6]], 'overlaps merge');
});

test('filters: date range, status, priority, category, course, cleared days', () => {
  const s = sample(); const n = f => H.search(s, f, 'newest', NOW).length;
  assert.equal(n({ from: '2026-12-27', to: '2026-12-28' }), 3);
  assert.equal(n({ status: 'completed' }), 6); assert.equal(n({ status: 'unfinished' }), 1);
  assert.equal(n({ status: 'rolled' }), 2, 'rolled over: the old record and the open task');
  assert.equal(n({ status: 'missed' }), 1, 'only the open task whose deadline has passed');
  assert.equal(n({ tag: 0 }), 2); assert.equal(n({ tag: 3 }), 1);
  assert.equal(n({ cat: 'academics' }), 1); assert.equal(n({ cat: 'none' }), 5);
  assert.equal(n({ course: 'c1' }), 1);
  assert.equal(n({ dayCleared: 'yes' }), 4); assert.equal(n({ dayCleared: 'no' }), 3);
  assert.equal(n({ status: 'completed', tag: 0, course: 'c1', q: 'graphs' }), 1, 'filters combine');
});

test('sorting: newest, oldest, highest XP, priority, most rollovers', () => {
  const s = sample(); const t = k => H.search(s, {}, k, NOW).map(x => x.title);
  assert.equal(H.search(s, {}, 'newest', NOW)[0].date, '2026-12-29'); assert.equal(H.search(s, {}, 'oldest', NOW)[0].date, '2026-12-20');
  assert.equal(t('xp')[0], 'Write lab report'); assert.equal(H.search(s, {}, 'xp', NOW)[0].xp, 50);
  assert.equal(H.search(s, {}, 'priority', NOW)[0].tag, 0);
  assert.equal(H.search(s, {}, 'rollovers', NOW)[0].rolled, 3);
  assert.deepEqual(t('nonsense'), t('newest'), 'unknown sort falls back to newest');
});

test('hide removes it from the list but keeps XP, streaks and statistics; restore brings it back', () => {
  const s = sample(); const before = JSON.stringify({ xp: s.xp, cleared: s.cleared, h: s.history });
  const r = H.hide(s, '2026-12-28#a'); assert.equal(r.ok, true);
  assert.equal(H.search(r.state, {}, 'newest', NOW).some(x => x.id === 'a'), false);
  assert.equal(H.hiddenList(r.state, NOW).length, 1);
  assert.equal(JSON.stringify({ xp: r.state.xp, cleared: r.state.cleared, h: r.state.history }), before, 'nothing earned is touched');
  assert.equal(P.dayTable(r.state, '2026-12-29')['2026-12-28'].tasks, 2, 'statistics still count it');
  const back = H.restore(r.state, '2026-12-28#a'); assert.equal(back.ok, true); assert.equal(H.search(back.state, {}, 'newest', NOW).some(x => x.id === 'a'), true);
  assert.equal(H.restore(s, 'x').ok, false); assert.equal(H.hide(s, 'current#cur1').ok, false, 'active tasks are not history');
  assert.equal(H.search(r.state, { showHidden: true }, 'newest', NOW).some(x => x.id === 'a'), true);
});

test('permanent delete: preview first (changes nothing), then XP is taken back', () => {
  const s = sample(); const snap = JSON.stringify(s);
  const pv = H.deletePreview(s, '2026-12-28#b', NOW);
  assert.equal(pv.ok, true); assert.equal(pv.report.xpDelta, -25); assert.equal(pv.report.xpKnown, true); assert.equal(pv.report.dayClearedRemoved, false, 'the day still has another done task');
  assert.equal(JSON.stringify(s), snap, 'preview must not change anything');
  const r = H.deletePermanently(s, '2026-12-28#b', NOW);
  assert.equal(r.state.xp, 975);
  assert.equal(r.state.history[0].items.length, 1); assert.deepEqual(r.state.history[0].done, ['Write lab report']); assert.equal(r.state.history[0].xp, 50);
  const adj = r.state.ledger.find(x => x.src === 'adjustment'); assert.equal(adj.xp, -25);
  assert.equal(r.state.cleared.includes('2026-12-28'), true);
});

test('permanent delete: when a cleared day becomes empty, the Day Cleared bonus and streak day are removed too', () => {
  const s = mk({ xp: 1000, history: [{ date: '2026-12-26', done: ['Only task'], xp: 75, cleared: true, left: 0, items: [item('o', 'Only task', { xp: 25 })] }], cleared: ['2026-12-26'] });
  P.award(s, { key: 'cleared:2026-12-26', src: 'day-cleared', xp: 50, date: '2026-12-26' });
  const r = H.deletePermanently(s, '2026-12-26#o', NOW);
  assert.equal(r.report.dayClearedRemoved, true); assert.equal(r.report.clearedBonusReverted, 50);
  assert.equal(r.state.cleared.length, 0); assert.equal(r.state.history[0].cleared, false);
  assert.equal(r.state.xp, 1000 - 25 - 50);
  assert.ok(r.state.ledger.some(x => x.reverses), 'the ledger bonus was reversed, not erased');
  assert.equal(P.metrics(r.state, NOW).clearedStreakBest, 0);
});

test('permanent delete: a cleared day from before the upgrade loses its 50 via an adjustment', () => {
  const s = mk({ xp: 500, history: [{ date: '2026-12-26', done: ['Only'], xp: 75, cleared: true, left: 0, items: [item('o', 'Only', { xp: 25 })] }], cleared: ['2026-12-26'] });
  const r = H.deletePermanently(s, '2026-12-26#o', NOW);
  assert.equal(r.state.xp, 425); assert.equal(r.state.ledger.filter(x => x.src === 'adjustment').length, 2); assert.equal(P.reconcile(r.state).ok, true);
});

test('permanent delete: daily-quest rewards that depended on the task are reversed; achievements stay', () => {
  const s = mk({ xp: 100, history: [{ date: '2026-12-26', done: ['x'], xp: 25, cleared: false, left: 0, items: [item('x', 'x', { xp: 25 })] }] });
  P.recordTask(s, { id: 'x', title: 'x', tag: 1, est: 30 }, { now: new Date(2026, 11, 26, 9) });
  s.quests = { '2026-12-26': { list: [{ id: 'morning-ripple', tier: 'easy', name: 'Morning Ripple', desc: '', metric: 'morningTasks', target: 1, xp: 10 }], rerolled: false, done: {}, bonus: false } };
  Q.sync(s, new Date(2026, 11, 26, 12)); assert.equal(s.xp, 110);
  s.achievements = { 'first-ripple': { at: 'x', xp: 10 } };
  const r = H.deletePermanently(s, '2026-12-26#x', NOW);
  assert.deepEqual(r.report.questChanges.map(c => c.type), ['undone']);
  assert.equal(r.state.xp, 100 - 25 + 10 - 10 + 0, 'task XP and the quest XP both removed');
  assert.ok(r.state.achievements['first-ripple'], 'earned achievements are permanent');
  assert.equal(r.report.eventsRemoved, 1);
});

test('permanent delete never touches active tasks, even with the same title; only that one record goes', () => {
  const s = sample(); const r = H.deletePermanently(s, '2026-12-28#a', NOW);
  assert.equal(r.state.tasks.length, 2); assert.equal(r.state.tasks[0].title, 'Write lab report');
  assert.equal(r.state.history[0].items.map(x => x.id).join(), 'b');
  assert.equal(r.state.history[1].items.length, 1);
});

test('legacy (title-only) records can be deleted, but their XP cannot be recovered, and the report says so', () => {
  const s = sample(); const key = H.rows(s, NOW).find(x => x.title === 'Old task two').key;
  const r = H.deletePermanently(s, key, NOW);
  assert.equal(r.ok, true); assert.equal(r.report.xpKnown, false); assert.equal(r.report.xpDelta, 0); assert.deepEqual(r.state.history[2].done, ['Old task one']);
  assert.equal(r.state.cleared.includes('2026-12-20'), true);
});

test('deleting something that is not in History fails cleanly', () => {
  assert.equal(H.deletePermanently(sample(), 'current#cur1', NOW).ok, false);
  assert.equal(H.deletePermanently(sample(), '2026-12-28#nope', NOW).ok, false);
  assert.equal(H.deletePermanently(sample(), '1999-01-01#a', NOW).ok, false);
});

test('copy and add again', () => {
  const s = sample(); const r = H.rows(s, NOW).find(x => x.id === 'a');
  assert.match(H.copyText(r), /Write lab report\n\nBeam deflection\n\nNotes: Use the new rubric.*\n\n\[x\] Plot graphs/s);
  const a = H.addAgain(s, '2026-12-28#a', NOW);
  assert.equal(a.ok, true); assert.equal(a.state.tasks.length, 3); assert.notEqual(a.task.id, 'a');
  assert.equal(a.task.done, false); assert.equal(a.task.rolled, 0); assert.equal(a.task.course, 'c1'); assert.equal(a.task.subs[0].done, false);
  assert.equal(a.state.history[0].items.length, 2, 'the history record is untouched');
  assert.equal(H.addAgain(s, 'zzz', NOW).ok, false);
});
