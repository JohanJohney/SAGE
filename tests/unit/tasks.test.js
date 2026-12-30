const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../src/core/tasks.js');
const M = require('../../src/core/migrate.js');

const at = (y, m, d, hh = 12, mm = 0) => new Date(y, m - 1, d, hh, mm, 0);
const D = (date, time) => ({ date, time: time || null });

test('date-only deadline means the end of that local day', () => {
  const m = T.deadlineMoment(D('2026-12-30'));
  assert.equal(m.getHours(), 23); assert.equal(m.getMinutes(), 59);
  assert.equal(T.describe(D('2026-12-30'), at(2026, 12, 30, 23, 0)).label, 'Due today');
  assert.equal(T.describe(D('2026-12-30'), at(2026, 12, 31, 0, 1)).overdue, true);
});

test('countdown labels and urgency states', () => {
  const now = at(2026, 12, 29, 10);
  const cases = [
    [D('2027-01-12'), 'Due in 14 days', 'neutral'],
    [D('2027-01-05'), 'Due in 7 days', 'teal'],
    [D('2027-01-01'), 'Due in 3 days', 'teal'],
    [D('2026-12-31'), 'Due in 2 days', 'amber'],
    [D('2026-12-30'), 'Due tomorrow', 'amber'],
    [D('2026-12-29'), 'Due today', 'orange'],
    [D('2026-12-29', '14:00'), 'Due in 4 hours', 'orange'],
    [D('2026-12-29', '10:30'), 'Due in 30 minutes', 'orange'],
    [D('2026-12-30', '09:00'), 'Due in 23 hours', 'orange'],
    [D('2026-12-27'), 'Overdue by 2 days', 'overdue'],
    [D('2026-12-29', '08:00'), 'Overdue by 2 hours', 'overdue'],
  ];
  for (const [dl, label, state] of cases) { const r = T.describe(dl, now); assert.equal(r.label, label, JSON.stringify(dl)); assert.equal(r.state, state, label); }
  assert.equal(T.describe(null, now), null);
});

test('deadline countdown is correct across a daylight-saving change', () => {
  // US spring forward: 2027-03-14
  const now = at(2027, 3, 13, 12);
  assert.equal(T.describe(D('2027-03-15'), now).label, 'Due in 2 days');
  assert.equal(T.describe(D('2027-03-14'), now).label, 'Due tomorrow');
});

test('missed deadline is separate from rollover', () => {
  const now = at(2026, 12, 29, 10);
  assert.equal(T.missedDeadline({ done: false, rolled: 5, deadline: D('2027-01-10') }, now), false, 'rolled over but deadline not passed');
  assert.equal(T.missedDeadline({ done: false, rolled: 0, deadline: D('2026-12-28') }, now), true);
  assert.equal(T.missedDeadline({ done: true, deadline: D('2026-12-28') }, now), false);
  assert.equal(T.missedDeadline({ done: false }, now), false);
});

test('deadline input validation', () => {
  assert.equal(T.validDeadline(null), true);
  assert.equal(T.validDeadline(D('2026-12-31')), true);
  assert.equal(T.validDeadline(D('2026-12-31', '23:59')), true);
  assert.equal(T.validDeadline(D('2026-02-31')), false);
  assert.equal(T.validDeadline(D('2026-12-31', '25:00')), false);
  assert.equal(T.validDeadline({ date: 'soon' }), false);
});

test('reminders: fire once at the tightest reached threshold, never again', () => {
  const t = { id: 'a', title: 'Report', done: false, deadline: D('2027-01-02', '12:00') };
  const offs = ['7d', '3d', '24h', '1h'];
  let r = T.dueReminders([t], at(2026, 12, 29, 10), offs, {});             // 3.1 days away: 7d reached only
  assert.equal(r.length, 1); assert.equal(r[0].offset, '7d');
  const sent = {}; r[0].keys.forEach(k => sent[k] = 1);
  assert.equal(T.dueReminders([t], at(2026, 12, 29, 11), offs, sent).length, 0, 'no duplicate');
  r = T.dueReminders([t], at(2026, 12, 30, 13), offs, sent);               // 2.9 days away: 3d now reached
  assert.equal(r.length, 1); assert.equal(r[0].offset, '3d');
  r.forEach(x => x.keys.forEach(k => sent[k] = 1));
  r = T.dueReminders([t], at(2027, 1, 2, 11, 30), offs, sent);             // 30 min away: 1h reached
  assert.equal(r.length, 1); assert.equal(r[0].offset, '1h');
});

test('reminders: late launch sends one reminder, not a pile; done/past tasks send none', () => {
  const t = { id: 'a', title: 'X', done: false, deadline: D('2027-01-02', '12:00') };
  const r = T.dueReminders([t], at(2027, 1, 2, 11, 30), ['7d', '3d', '24h', '1h'], {});
  assert.equal(r.length, 1); assert.equal(r[0].offset, '1h'); assert.equal(r[0].keys.length, 4);
  assert.equal(T.dueReminders([{ ...t, done: true }], at(2027, 1, 2, 11, 30), ['1h'], {}).length, 0);
  assert.equal(T.dueReminders([t], at(2027, 1, 2, 13, 0), ['1h'], {}).length, 0, 'already past');
  assert.equal(T.dueReminders([{ id: 'b', title: 'no deadline', done: false }], at(2027, 1, 2), ['1h'], {}).length, 0);
});

test('changing a deadline re-arms its reminders', () => {
  const t = { id: 'a', title: 'X', done: false, deadline: D('2027-01-02', '12:00') };
  const sent = {}; T.dueReminders([t], at(2027, 1, 2, 11, 30), ['1h'], sent).forEach(x => x.keys.forEach(k => sent[k] = 1));
  const moved = { ...t, deadline: D('2027-01-05', '12:00') };
  assert.equal(T.dueReminders([moved], at(2027, 1, 5, 11, 30), ['1h'], sent).length, 1);
});

/* ---- subtasks ---- */
test('subtasks: add, rename, toggle, move, delete keep the parent intact and are immutable', () => {
  let t = { id: 't', title: 'Lab', subs: [] }; const orig = JSON.stringify(t);
  for (const n of ['Review', 'Data', 'Graphs']) t = T.addSub(t, n);
  assert.equal(JSON.stringify({ id: 't', title: 'Lab', subs: [] }), orig);
  assert.deepEqual(t.subs.map(s => s.title), ['Review', 'Data', 'Graphs']);
  t = T.addSub(t, '   ');                                  // blank ignored
  assert.equal(t.subs.length, 3);
  const [a, b, c] = t.subs;
  t = T.toggleSub(t, a.id); t = T.toggleSub(t, b.id);
  assert.deepEqual(T.progress(t), { done: 2, total: 3 });
  t = T.toggleSub(t, b.id);
  assert.deepEqual(T.progress(t), { done: 1, total: 3 });
  t = T.moveSub(t, c.id, 0);
  assert.deepEqual(t.subs.map(s => s.title), ['Graphs', 'Review', 'Data']);
  t = T.renameSub(t, c.id, 'Charts'); assert.equal(t.subs[0].title, 'Charts');
  t = T.renameSub(t, c.id, ''); assert.equal(t.subs[0].title, 'Charts', 'empty rename ignored');
  t = T.removeSub(t, a.id); assert.equal(t.subs.length, 2);
});

test('subtask completion never auto-completes the parent; open subtasks need confirmation', () => {
  let t = T.addSub(T.addSub({ id: 't', subs: [], done: false }, 'a'), 'b');
  assert.deepEqual(T.completionCheck(t), { needsConfirm: true, unfinished: 2, allSubsDone: false });
  t = T.toggleSub(T.toggleSub(t, t.subs[0].id), t.subs[1].id);
  const c = T.completionCheck(t);
  assert.equal(c.needsConfirm, false); assert.equal(c.allSubsDone, true);
  assert.equal(t.done, false, 'parent stays open until the user confirms');
  assert.equal(T.completionCheck({ id: 'x' }).needsConfirm, false, 'tasks without subtasks are unaffected');
});

/* ---- categories ---- */
test('categories: create, rename, recolor, duplicates refused', () => {
  const base = M.migrate({ tasks: [], habits: [], exams: [] }).data.categories;
  let r = T.addCategory(base, 'Side Projects', { color: '#abc' }); assert.equal(r.ok, true); assert.equal(r.id, 'side-projects');
  assert.equal(T.addCategory(r.list, 'side projects').ok, false);
  assert.equal(T.addCategory(r.list, '  ').ok, false);
  const r2 = T.addCategory(r.list, 'Side-Projects!'); assert.equal(r2.ok, true); assert.equal(r2.id, 'side-projects-2', 'a different name whose id would clash gets a unique id');
  let list = T.renameCategory(r.list, 'side-projects', 'Hobbies').list; assert.equal(list.find(c => c.id === 'side-projects').name, 'Hobbies');
  assert.equal(T.renameCategory(list, 'side-projects', 'Faith').ok, false);
  list = T.recolorCategory(list, 'side-projects', '#fff', 'star'); assert.equal(list.find(c => c.id === 'side-projects').color, '#fff');
});

test('deleting a category never deletes tasks', () => {
  const s = M.migrate({ tasks: [{ id: 'a', title: 'A', cat: 'fitness' }, { id: 'b', title: 'B', cat: 'faith' }], habits: [], exams: [] }).data;
  const r = T.deleteCategory(s, 'fitness');
  assert.equal(r.ok, true); assert.equal(r.moved, 1);
  assert.equal(r.state.tasks.length, 2); assert.equal(r.state.tasks[0].cat, null); assert.equal(r.state.tasks[0].catName, 'Fitness');
  assert.equal(r.state.tasks[1].cat, 'faith');
  assert.equal(r.state.categories.some(c => c.id === 'fitness'), false);
  assert.equal(s.categories.some(c => c.id === 'fitness'), true, 'input untouched');
  assert.equal(T.deleteCategory(s, 'nope').ok, false);
});

test('course tasks default to Academics unless the user chose another category', () => {
  const cats = M.DEFAULT_CATEGORIES;
  assert.equal(T.defaultCategory({ course: 'c1' }, cats), 'academics');
  assert.equal(T.defaultCategory({ exam: 'e1' }, cats), 'academics');
  assert.equal(T.defaultCategory({ course: 'c1', cat: 'career' }, cats), 'career');
  assert.equal(T.defaultCategory({}, cats), null);
  assert.equal(T.isAcademic({ course: 'c1' }), true); assert.equal(T.isAcademic({ cat: 'fitness' }), false);
});
