/* Courses, semesters and study tracking (pure).
 * Deleting or archiving a course never deletes its tasks, exams or study history: they are detached
 * and keep a snapshot of the course name. Study time lives in ONE place (state.sessions), so a session can
 * never be counted twice just because it shows up in both Focus and Courses.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tasks.js'), require('./progress.js'));
  else root.SageAcademics = factory(root.SageTasks, root.SageProgress);
})(typeof self !== 'undefined' ? self : this, function (Tasks, P) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const err = error => ({ ok: false, error });
  const DAY = 864e5;
  const SESSION_TYPES = ['Homework', 'Exam Preparation', 'Reading', 'Research', 'Lab Report', 'Project', 'Practice Problems', 'General Study', 'Other'];
  const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(+new Date(d + 'T12:00:00')) && P.dstr(new Date(d + 'T12:00:00')) === d;

  /* ================= courses ================= */
  function cleanCourse(f, existing = {}) {
    const name = String(f.name !== undefined ? f.name : existing.name || '').trim().slice(0, 80);
    if (!name) return err('Give the course a name.');
    const credits = f.credits === undefined || f.credits === '' || f.credits === null ? (existing.credits ?? null) : Number(f.credits);
    if (credits !== null && !(Number.isFinite(credits) && credits >= 0 && credits <= 30)) return err('Credit hours must be a number from 0 to 30.');
    const goal = f.weeklyGoalMin === undefined ? (existing.weeklyGoalMin ?? null) : (f.weeklyGoalMin === null || f.weeklyGoalMin === '' ? null : Number(f.weeklyGoalMin));
    if (goal !== null && !(Number.isFinite(goal) && goal > 0 && goal <= 7 * 24 * 60)) return err('The weekly study goal must be a positive number of minutes.');
    const schedule = (f.schedule !== undefined ? f.schedule : existing.schedule || []).map(x => ({ day: +x.day, start: x.start, end: x.end }));
    for (const x of schedule) if (!(x.day >= 0 && x.day <= 6) || !/^\d{2}:\d{2}$/.test(x.start || '') || !/^\d{2}:\d{2}$/.test(x.end || '') || x.end <= x.start) return err('A class time is not valid (the end must be after the start).');
    const pick = k => (f[k] !== undefined ? f[k] : existing[k] ?? null);
    return { ok: true, course: { ...existing, id: existing.id || uid(), name, code: String(pick('code') || '').trim().slice(0, 30), professor: String(pick('professor') || '').trim().slice(0, 80), credits, semesterId: pick('semesterId'), color: pick('color'), icon: pick('icon'), schedule, notes: String(pick('notes') || '').slice(0, 4000), weeklyGoalMin: goal, archived: !!(f.archived !== undefined ? f.archived : existing.archived) } };
  }
  function addCourse(state, fields) { const c = cleanCourse(fields); if (!c.ok) return c; const s = clone(state); (s.courses = s.courses || []).push(c.course); return { ok: true, state: s, course: c.course }; }
  function editCourse(state, id, fields) {
    const s = clone(state); const i = (s.courses || []).findIndex(c => c.id === id); if (i < 0) return err('Course not found.');
    const c = cleanCourse(fields, s.courses[i]); if (!c.ok) return c; s.courses[i] = c.course; return { ok: true, state: s, course: c.course };
  }
  const archiveCourse = (state, id, archived = true) => editCourse(state, id, { archived });
  const courseName = (s, id) => { const c = (s.courses || []).find(x => x.id === id); return c ? (c.code ? `${c.code} — ${c.name}` : c.name) : ''; };
  /** Delete = detach. Nothing that belongs to the course is deleted; each keeps a snapshot of the name. */
  function deleteCourse(state, id) {
    const s = clone(state); const c = (s.courses || []).find(x => x.id === id); if (!c) return err('Course not found.');
    const label = courseName(s, id); let tasks = 0, exams = 0, sessions = 0;
    for (const t of s.tasks || []) if (t.course === id) { t.course = null; t.courseName = label; tasks++; }
    for (const e of s.exams || []) if (e.course_id === id) { e.course_id = null; e.courseName = label; exams++; }
    for (const x of s.sessions || []) if (x.courseId === id) { x.courseName = label; sessions++; }   // keeps courseId so study totals still add up
    for (const h of s.history || []) for (const it of h.items || []) if (it.course === id) it.courseName = label;
    s.courses = s.courses.filter(x => x.id !== id);
    s.deletedCourses = [...(s.deletedCourses || []), { id, name: label }];
    return { ok: true, state: s, detached: { tasks, exams, sessions } };
  }
  const nameOfAny = (s, id) => courseName(s, id) || ((s.deletedCourses || []).find(c => c.id === id) || {}).name || '';

  /* ================= semesters ================= */
  function cleanSemester(f, existing = {}) {
    const name = String(f.name !== undefined ? f.name : existing.name || '').trim().slice(0, 60); if (!name) return err('Give the semester a name.');
    const g = k => (f[k] !== undefined ? f[k] : existing[k] ?? null);
    const start = g('start'), end = g('end'), fs = g('finalsStart') || null, fe = g('finalsEnd') || null;
    if (!validDate(start) || !validDate(end)) return err('Choose valid start and end dates.');
    if (end <= start) return err('The end date must be after the start date.');
    if ((fs && !validDate(fs)) || (fe && !validDate(fe))) return err('The finals dates are not valid.');
    if ((fs && !fe) || (!fs && fe)) return err('Give both a start and an end date for finals, or neither.');
    if (fs && (fs < start || fe > end || fe < fs)) return err('Finals must fall inside the semester, and finish after they start.');
    return { ok: true, semester: { ...existing, id: existing.id || uid(), name, start, end, finalsStart: fs, finalsEnd: fe, archived: !!(f.archived !== undefined ? f.archived : existing.archived) } };
  }
  function addSemester(state, f) { const c = cleanSemester(f); if (!c.ok) return c; const s = clone(state); (s.semesters = s.semesters || []).push(c.semester); return { ok: true, state: s, semester: c.semester }; }
  function editSemester(state, id, f) { const s = clone(state); const i = (s.semesters || []).findIndex(x => x.id === id); if (i < 0) return err('Semester not found.'); const c = cleanSemester(f, s.semesters[i]); if (!c.ok) return c; s.semesters[i] = c.semester; return { ok: true, state: s, semester: c.semester }; }
  const noon = d => new Date(d + 'T12:00:00');
  function semesterInfo(sem, now = new Date()) {
    const today = P.dstr(now); const total = P.diff(sem.start, sem.end) + 1; const totalWeeks = Math.ceil(total / 7);
    const status = today < sem.start ? 'upcoming' : today > sem.end ? 'completed' : 'active';
    const elapsed = status === 'upcoming' ? 0 : status === 'completed' ? total : P.diff(sem.start, today) + 1;
    const week = status === 'upcoming' ? 0 : status === 'completed' ? totalWeeks : Math.floor((elapsed - 1) / 7) + 1;
    return { status, week, totalWeeks, weeksRemaining: status === 'active' ? Math.max(0, totalWeeks - week) : status === 'upcoming' ? totalWeeks : 0,
      percent: Math.round(100 * elapsed / total), daysRemaining: status === 'completed' ? 0 : status === 'upcoming' ? total : P.diff(today, sem.end),
      daysUntilStart: status === 'upcoming' ? P.diff(today, sem.start) : 0,
      daysUntilFinals: sem.finalsStart && today < sem.finalsStart ? P.diff(today, sem.finalsStart) : null,
      finalsActive: !!(sem.finalsStart && today >= sem.finalsStart && today <= sem.finalsEnd) };
  }
  /** The semester to show by default: the active one, else the next upcoming, else the latest finished. */
  function currentSemester(s, now = new Date()) {
    const list = (s.semesters || []).filter(x => !x.archived).map(x => ({ x, i: semesterInfo(x, now) }));
    return (list.find(a => a.i.status === 'active') || list.filter(a => a.i.status === 'upcoming').sort((a, b) => a.x.start.localeCompare(b.x.start))[0] || list.sort((a, b) => b.x.end.localeCompare(a.x.end))[0] || {}).x || null;
  }

  /* ================= study sessions ================= */
  const iv = x => [+new Date(x.start), +new Date(x.end || x.start)];
  const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1];
  function addManualSession(state, f, now = new Date()) {
    const start = new Date(f.start), end = new Date(f.end);
    if (Number.isNaN(+start) || Number.isNaN(+end)) return err('Enter a valid start and end time.');
    if (end <= start) return err('The end must be after the start.');
    if (end - start > 16 * 3600e3) return err('A single session cannot be longer than 16 hours.');
    if (end > new Date(+now + 60e3)) return err('A session cannot end in the future.');
    if (f.courseId && !(state.courses || []).some(c => c.id === f.courseId)) return err('Choose one of your courses.');
    if (f.type && !SESSION_TYPES.includes(f.type)) return err('Unknown session type.');
    const mine = [+start, +end];
    const clash = (state.sessions || []).find(x => x.kind === 'focus' && overlaps(iv(x), mine));
    if (clash) return err(`That time overlaps another session (${new Date(clash.start).toLocaleString()}). Adjust the times so study time is not counted twice.`);
    const s = clone(state); const rec = { id: uid(), kind: 'focus', date: P.dstr(start), start: start.toISOString(), end: end.toISOString(), seconds: Math.round((end - start) / 1000), plannedSeconds: null,
      taskId: f.taskId || null, courseId: f.courseId || null, cat: f.cat || (f.courseId ? 'academics' : null), type: f.type || 'General Study', justStart: false, continued: false, completed: true, interrupted: false, overdueSeconds: 0, gapSeconds: 0, manual: true, notes: String(f.notes || '').slice(0, 2000) };
    (s.sessions = s.sessions || []).push(rec); return { ok: true, state: s, session: rec };
  }
  function editManualSession(state, id, f, now = new Date()) {
    const i = (state.sessions || []).findIndex(x => x.id === id); if (i < 0) return err('Session not found.'); if (!state.sessions[i].manual) return err('Only sessions you logged by hand can be edited. Timed sessions can be deleted.');
    const without = clone(state); without.sessions.splice(i, 1);
    const old = state.sessions[i];
    const r = addManualSession(without, { start: f.start || old.start, end: f.end || old.end, courseId: f.courseId !== undefined ? f.courseId : old.courseId, taskId: f.taskId !== undefined ? f.taskId : old.taskId, type: f.type || old.type, notes: f.notes !== undefined ? f.notes : old.notes, cat: old.cat }, now);
    if (!r.ok) return r; r.session.id = id; r.state.sessions[r.state.sessions.length - 1].id = id; return r;
  }
  function deleteSession(state, id) { const s = clone(state); const n = (s.sessions || []).length; s.sessions = (s.sessions || []).filter(x => x.id !== id); return s.sessions.length === n ? err('Session not found.') : { ok: true, state: s }; }

  /* ================= study statistics ================= */
  const isStudy = x => x.kind === 'focus' && (x.courseId || x.type && x.type !== 'General Study' && x.cat === 'academics' || x.cat === 'academics');
  const minutes = x => (x.seconds || 0) / 60;
  const weekStart = d => P.shift(d, -((P.parse(d).getDay() + 6) % 7));
  function studyStats(s, now = new Date(), semester = null) {
    const today = P.dstr(now); const wk = weekStart(today), mo = today.slice(0, 7);
    const list = (s.sessions || []).filter(isStudy); const sum = f => Math.round(list.filter(f).reduce((n, x) => n + minutes(x), 0));
    const byCourse = {}; for (const x of list) { const k = x.courseId || '__none'; byCourse[k] = (byCourse[k] || 0) + minutes(x); }
    const top = Object.entries(byCourse).filter(([k]) => k !== '__none').sort((a, b) => b[1] - a[1])[0];
    return { todayMin: sum(x => x.date === today), weekMin: sum(x => x.date >= wk && x.date <= today), monthMin: sum(x => x.date.startsWith(mo)),
      semesterMin: semester ? sum(x => x.date >= semester.start && x.date <= semester.end) : null, totalMin: sum(() => true),
      byCourse: Object.fromEntries(Object.entries(byCourse).map(([k, v]) => [k, Math.round(v)])),
      avgSessionMin: list.length ? Math.round(10 * list.reduce((n, x) => n + minutes(x), 0) / list.length) / 10 : null, longestMin: list.length ? Math.round(Math.max(...list.map(minutes))) : 0,
      mostStudied: top ? { courseId: top[0], name: nameOfAny(s, top[0]), minutes: Math.round(top[1]) } : null, sessions: list.length };
  }
  function weeklyGoal(s, course, now = new Date()) {
    const today = P.dstr(now), wk = weekStart(today);
    const done = Math.round((s.sessions || []).filter(x => x.kind === 'focus' && x.courseId === course.id && x.date >= wk && x.date <= today).reduce((n, x) => n + minutes(x), 0));
    return course.weeklyGoalMin ? { doneMin: done, goalMin: course.weeklyGoalMin, percent: Math.min(100, Math.round(100 * done / course.weeklyGoalMin)) } : { doneMin: done, goalMin: null, percent: null };
  }

  /* ================= course dashboard ================= */
  function upcomingDeadlines(s, now = new Date(), limit = 20) {
    return (s.tasks || []).filter(t => !t.done && t.deadline).map(t => ({ task: t, due: Tasks.deadlineMoment(t.deadline), info: Tasks.describe(t.deadline, now) })).filter(x => x.due)
      .sort((a, b) => a.due - b.due).slice(0, limit).map(x => ({ taskId: x.task.id, title: x.task.title, courseId: x.task.course || null, dueAt: x.due.toISOString(), ...x.info }));
  }
  function courseSummary(s, id, now = new Date()) {
    const open = (s.tasks || []).filter(t => t.course === id && !t.done);
    const exams = (s.exams || []).filter(e => e.course_id === id && e.date >= P.dstr(now));
    const completed = P.events(s).filter(e => e.type === 'task' && !e.undone && e.course === id).length;
    const dl = upcomingDeadlines({ ...s, tasks: open }, now, 1)[0] || null;
    const mins = (s.sessions || []).filter(x => x.kind === 'focus' && x.courseId === id); const today = P.dstr(now), wk = weekStart(today);
    return { upcomingAssignments: open.length, upcomingExams: exams.length, completedTasks: completed, overdueAssignments: open.filter(t => Tasks.missedDeadline(t, now)).length,
      totalStudyMin: Math.round(mins.reduce((n, x) => n + minutes(x), 0)), weeklyStudyMin: Math.round(mins.filter(x => x.date >= wk).reduce((n, x) => n + minutes(x), 0)), nextDeadline: dl };
  }

  return { SESSION_TYPES, addCourse, editCourse, archiveCourse, deleteCourse, courseName, addSemester, editSemester, semesterInfo, currentSemester, validDate,
    addManualSession, editManualSession, deleteSession, studyStats, weeklyGoal, upcomingDeadlines, courseSummary };
});
