const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../src/core/academics.js');
const P = require('../../src/core/progress.js');
const M = require('../../src/core/migrate.js');

const mk = (extra = {}) => M.migrate({ setup: true, day: '2026-12-29', tasks: [], habits: [], exams: [], xp: 0, dayXp: 0, cleared: [], history: [], ...extra }).data;
const at = (y, m, d, h = 10, mi = 0) => new Date(y, m - 1, d, h, mi);
const NOW = at(2026, 12, 29, 18);

/* ---- courses ---- */
test('course: validation and sensible defaults', () => {
  assert.equal(A.addCourse(mk(), { name: '  ' }).ok, false);
  assert.equal(A.addCourse(mk(), { name: 'X', credits: -1 }).ok, false);
  assert.equal(A.addCourse(mk(), { name: 'X', credits: 'abc' }).ok, false);
  assert.equal(A.addCourse(mk(), { name: 'X', weeklyGoalMin: 0 }).ok, false);
  assert.equal(A.addCourse(mk(), { name: 'X', schedule: [{ day: 1, start: '10:00', end: '09:00' }] }).ok, false);
  const r = A.addCourse(mk(), { name: 'Engineering Materials', code: 'ME 202', professor: 'Dr. A', credits: 3, color: '#abc', weeklyGoalMin: 600, schedule: [{ day: 1, start: '09:00', end: '10:15' }] });
  assert.equal(r.ok, true); assert.equal(r.course.archived, false); assert.ok(r.course.id); assert.equal(r.state.courses.length, 1);
  assert.equal(A.courseName(r.state, r.course.id), 'ME 202 — Engineering Materials');
});

test('editing and archiving keep everything else', () => {
  let s = A.addCourse(mk(), { name: 'Statics', code: 'ME 230' }).state; const id = s.courses[0].id;
  s = A.editCourse(s, id, { professor: 'Prof. B', credits: 4 }).state;
  assert.deepEqual([s.courses[0].name, s.courses[0].code, s.courses[0].professor, s.courses[0].credits], ['Statics', 'ME 230', 'Prof. B', 4]);
  s = A.archiveCourse(s, id).state; assert.equal(s.courses[0].archived, true); assert.equal(s.courses[0].name, 'Statics');
  assert.equal(A.editCourse(s, 'nope', {}).ok, false);
});

test('deleting a course detaches its tasks, exams and study history; nothing is deleted', () => {
  let s = A.addCourse(mk(), { name: 'Statics', code: 'ME 230' }).state; const id = s.courses[0].id;
  s.tasks.push({ id: 't1', title: 'HW', course: id }, { id: 't2', title: 'Other', course: null }); s.exams.push({ id: 'e1', course: 'ME 230', date: '2027-01-10', course_id: id });
  s.sessions.push({ id: 'x', kind: 'focus', date: '2026-12-01', seconds: 3600, courseId: id });
  s.history.push({ date: '2026-12-02', done: ['Quiz'], xp: 10, left: 0, items: [{ id: 'h', title: 'Quiz', course: id }] });
  const r = A.deleteCourse(s, id);
  assert.equal(r.ok, true); assert.deepEqual(r.detached, { tasks: 1, exams: 1, sessions: 1 });
  const o = r.state;
  assert.equal(o.tasks.length, 2); assert.equal(o.tasks[0].course, null); assert.equal(o.tasks[0].courseName, 'ME 230 — Statics');
  assert.equal(o.exams.length, 1); assert.equal(o.exams[0].course_id, null);
  assert.equal(o.sessions.length, 1); assert.equal(o.sessions[0].courseName, 'ME 230 — Statics');
  assert.equal(o.history[0].items[0].courseName, 'ME 230 — Statics');
  assert.equal(o.courses.length, 0);
  assert.equal(A.studyStats(o, NOW).mostStudied.name, 'ME 230 — Statics', 'deleted course still named in statistics');
  assert.equal(s.courses.length, 1, 'input untouched');
  assert.equal(A.deleteCourse(s, 'nope').ok, false);
});

/* ---- semesters ---- */
test('semester validation catches bad dates', () => {
  const ok = { name: 'Spring', start: '2027-01-11', end: '2027-04-30', finalsStart: '2027-04-19', finalsEnd: '2027-04-30' };
  assert.equal(A.addSemester(mk(), ok).ok, true);
  assert.equal(A.addSemester(mk(), { ...ok, end: '2027-01-11' }).ok, false, 'end must be after start');
  assert.equal(A.addSemester(mk(), { ...ok, start: '2027-02-31' }).ok, false, 'impossible date');
  assert.equal(A.addSemester(mk(), { ...ok, finalsStart: '2027-05-01', finalsEnd: '2027-05-05' }).ok, false, 'finals outside the semester');
  assert.equal(A.addSemester(mk(), { ...ok, finalsEnd: null }).ok, false, 'finals need both dates');
  assert.equal(A.addSemester(mk(), { name: '', start: '2027-01-01', end: '2027-02-01' }).ok, false);
  assert.equal(A.addSemester(mk(), { name: 'No finals', start: '2027-01-01', end: '2027-05-01' }).ok, true);
});

test('semester countdown: week, percent, days left, days until finals', () => {
  const sem = { start: '2026-09-01', end: '2027-01-15', finalsStart: '2027-01-04', finalsEnd: '2027-01-15' };       // 137 days, 20 weeks
  const i = A.semesterInfo(sem, NOW);                                                                                // Dec 29 = day 120
  assert.equal(i.status, 'active'); assert.equal(i.totalWeeks, 20); assert.equal(i.week, 18); assert.equal(i.percent, 88);
  assert.equal(i.daysRemaining, 17); assert.equal(i.daysUntilFinals, 6); assert.equal(i.weeksRemaining, 2); assert.equal(i.finalsActive, false);
  assert.equal(A.semesterInfo(sem, at(2027, 1, 5)).finalsActive, true);
  const first = A.semesterInfo(sem, at(2026, 9, 1)); assert.equal(first.week, 1); assert.equal(first.percent, 1);
});

test('future and finished semesters behave sensibly', () => {
  const future = { start: '2027-01-11', end: '2027-04-30', finalsStart: null, finalsEnd: null };
  const f = A.semesterInfo(future, NOW); assert.equal(f.status, 'upcoming'); assert.equal(f.week, 0); assert.equal(f.percent, 0); assert.equal(f.daysUntilStart, 13); assert.equal(f.daysUntilFinals, null);
  const done = A.semesterInfo({ start: '2026-01-12', end: '2026-05-01' }, NOW); assert.equal(done.status, 'completed'); assert.equal(done.percent, 100); assert.equal(done.daysRemaining, 0); assert.equal(done.week, done.totalWeeks);
});

test('current semester: active first, then next upcoming, then latest finished; archived ignored', () => {
  const s = mk({ semesters: [{ id: 'a', name: 'Old', start: '2026-01-12', end: '2026-05-01' }, { id: 'b', name: 'Next', start: '2027-01-11', end: '2027-04-30' }, { id: 'c', name: 'Now', start: '2026-09-01', end: '2027-01-15', archived: true }] });
  assert.equal(A.currentSemester(s, NOW).id, 'b', 'archived "Now" is skipped; upcoming wins over finished');
  s.semesters[2].archived = false; assert.equal(A.currentSemester(s, NOW).id, 'c');
  assert.equal(A.currentSemester(mk(), NOW), null);
});

/* ---- study sessions ---- */
const courseState = () => A.addCourse(mk(), { name: 'Statics', code: 'ME 230', weeklyGoalMin: 600 }).state;

test('manual study session: validation', () => {
  const s = courseState(); const cid = s.courses[0].id;
  const ok = { start: at(2026, 12, 29, 9).toISOString(), end: at(2026, 12, 29, 10, 30).toISOString(), courseId: cid, type: 'Homework' };
  assert.equal(A.addManualSession(s, { ...ok, end: ok.start }, NOW).ok, false);
  assert.equal(A.addManualSession(s, { ...ok, start: 'nope' }, NOW).ok, false);
  assert.equal(A.addManualSession(s, { ...ok, end: at(2026, 12, 30, 9).toISOString() }, NOW).ok, false, 'future');
  assert.equal(A.addManualSession(s, { ...ok, start: at(2026, 12, 28, 1).toISOString() }, NOW).ok, false, 'longer than 16 hours');
  assert.equal(A.addManualSession(s, { ...ok, courseId: 'ghost' }, NOW).ok, false);
  assert.equal(A.addManualSession(s, { ...ok, type: 'Napping' }, NOW).ok, false);
  const r = A.addManualSession(s, ok, NOW);
  assert.equal(r.ok, true); assert.equal(r.session.seconds, 5400); assert.equal(r.session.manual, true); assert.equal(r.session.cat, 'academics'); assert.equal(r.session.date, '2026-12-29');
});

test('overlapping or duplicate sessions are refused so study time is never counted twice', () => {
  let s = courseState(); const cid = s.courses[0].id;
  s.sessions.push({ id: 'f1', kind: 'focus', date: '2026-12-29', start: at(2026, 12, 29, 9).toISOString(), end: at(2026, 12, 29, 10).toISOString(), seconds: 3600, courseId: cid });
  const base = { courseId: cid };
  assert.equal(A.addManualSession(s, { ...base, start: at(2026, 12, 29, 9, 30).toISOString(), end: at(2026, 12, 29, 10, 30).toISOString() }, NOW).ok, false, 'partial overlap');
  assert.equal(A.addManualSession(s, { ...base, start: at(2026, 12, 29, 9).toISOString(), end: at(2026, 12, 29, 10).toISOString() }, NOW).ok, false, 'exact duplicate');
  assert.equal(A.addManualSession(s, { ...base, start: at(2026, 12, 29, 9, 10).toISOString(), end: at(2026, 12, 29, 9, 40).toISOString() }, NOW).ok, false, 'inside another session');
  assert.equal(A.addManualSession(s, { ...base, start: at(2026, 12, 29, 10).toISOString(), end: at(2026, 12, 29, 11).toISOString() }, NOW).ok, true, 'back-to-back is fine');
  const n = A.addManualSession(s, { ...base, start: at(2026, 12, 29, 10).toISOString(), end: at(2026, 12, 29, 11).toISOString() }, NOW).state;
  assert.equal(A.studyStats(n, NOW).todayMin, 120);
});

test('edit and delete: only hand-logged sessions are editable; edits are re-checked for overlap', () => {
  let s = courseState(); const cid = s.courses[0].id;
  s = A.addManualSession(s, { start: at(2026, 12, 29, 9).toISOString(), end: at(2026, 12, 29, 10).toISOString(), courseId: cid }, NOW).state;
  s = A.addManualSession(s, { start: at(2026, 12, 29, 11).toISOString(), end: at(2026, 12, 29, 12).toISOString(), courseId: cid }, NOW).state;
  const [a, b] = s.sessions;
  const e = A.editManualSession(s, a.id, { end: at(2026, 12, 29, 10, 30).toISOString(), notes: 'longer' }, NOW);
  assert.equal(e.ok, true); assert.equal(e.state.sessions.find(x => x.id === a.id).seconds, 5400); assert.equal(e.state.sessions.length, 2);
  assert.equal(A.editManualSession(s, a.id, { end: at(2026, 12, 29, 11, 30).toISOString() }, NOW).ok, false, 'would overlap the second session');
  s.sessions.push({ id: 'timer', kind: 'focus', date: '2026-12-28', start: at(2026, 12, 28, 9).toISOString(), end: at(2026, 12, 28, 10).toISOString(), seconds: 3600, courseId: cid });
  assert.equal(A.editManualSession(s, 'timer', { notes: 'x' }, NOW).ok, false, 'timed sessions are not editable');
  const d = A.deleteSession(s, 'timer'); assert.equal(d.ok, true); assert.equal(d.state.sessions.length, 2); assert.equal(A.deleteSession(s, 'zzz').ok, false);
});

test('study statistics: periods, by course, averages; breaks and non-study focus excluded', () => {
  const s = courseState(); const cid = s.courses[0].id;
  s.sessions.push(
    { id: '1', kind: 'focus', date: '2026-12-29', seconds: 3600, courseId: cid }, { id: '2', kind: 'focus', date: '2026-12-28', seconds: 1800, courseId: cid },
    { id: '3', kind: 'focus', date: '2026-12-10', seconds: 7200, courseId: cid }, { id: '4', kind: 'focus', date: '2026-12-29', seconds: 1200, cat: 'career' },
    { id: '5', kind: 'break', date: '2026-12-29', seconds: 600, courseId: cid }, { id: '6', kind: 'focus', date: '2026-11-15', seconds: 600, courseId: cid });
  const st = A.studyStats(s, NOW, { start: '2026-12-01', end: '2027-01-15' });
  assert.equal(st.todayMin, 60); assert.equal(st.weekMin, 90, 'Mon Dec 28 and Tue Dec 29'); assert.equal(st.monthMin, 210); assert.equal(st.semesterMin, 210); assert.equal(st.totalMin, 220);
  assert.equal(st.sessions, 4); assert.equal(st.avgSessionMin, 55); assert.equal(st.longestMin, 120);
  assert.equal(st.byCourse[cid], 220); assert.equal(st.mostStudied.name, 'ME 230 — Statics');
  assert.equal(A.studyStats(mk(), NOW).mostStudied, null);
});

test('weekly goal progress', () => {
  const s = courseState(); const c = s.courses[0];
  s.sessions.push({ id: '1', kind: 'focus', date: '2026-12-29', seconds: 3900 * 60 / 60 * 6, courseId: c.id });   // 390 minutes
  assert.deepEqual(A.weeklyGoal(s, c, NOW), { doneMin: 390, goalMin: 600, percent: 65 });
  assert.deepEqual(A.weeklyGoal(s, { id: c.id, weeklyGoalMin: null }, NOW), { doneMin: 390, goalMin: null, percent: null });
});

/* ---- course dashboard ---- */
test('upcoming deadlines are ordered and labelled; course summary adds it all up', () => {
  const s = courseState(); const cid = s.courses[0].id;
  s.tasks.push({ id: 'a', title: 'Late', course: cid, done: false, deadline: { date: '2026-12-31', time: null } }, { id: 'b', title: 'Sooner', course: cid, done: false, deadline: { date: '2026-12-30', time: '09:00' } },
    { id: 'c', title: 'Missed', course: cid, done: false, deadline: { date: '2026-12-27', time: null } }, { id: 'd', title: 'Done', course: cid, done: true, deadline: { date: '2026-12-29', time: null } }, { id: 'e', title: 'No date', course: cid, done: false });
  s.exams.push({ id: 'x', course: 'ME 230', date: '2027-01-10', course_id: cid });
  P.recordTask(s, { id: 'z', title: 'z', tag: 1, est: 15, course: cid }, { now: NOW });
  const d = A.upcomingDeadlines(s, NOW);
  assert.deepEqual(d.map(x => x.title), ['Missed', 'Sooner', 'Late']); assert.equal(d[0].overdue, true); assert.equal(d[1].label, 'Due in 15 hours');
  const c = A.courseSummary(s, cid, NOW);
  assert.equal(c.upcomingAssignments, 4); assert.equal(c.upcomingExams, 1); assert.equal(c.completedTasks, 1); assert.equal(c.overdueAssignments, 1); assert.equal(c.nextDeadline.title, 'Missed');
});
