/* Courses screen: semester countdown, course cards, study log, upcoming deadlines. */
(function () {
  const { h, btn, ico, modal, field, fmtMin } = SageUI; const S = () => SageUI.read();
  let showArchived = false, el = null;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const COURSE_ICONS = ['book', 'cap', 'target', 'chart', 'leaf', 'bolt', 'star', 'flame'];
  const COLORS = ['#46D1B8', '#00C5FD', '#2E95FF', '#3A9B6A', '#B39CF0', '#EBC25F', '#F28C7E', '#93ADC4'];
  const label = c => (c.code ? `${c.code} - ${c.name}` : c.name);

  /* ---------------- forms ---------------- */
  function courseForm(existing) {
    modal(existing ? 'Edit Course' : 'Add Course', (body, close) => {
      const s = S(); const e = existing || {};
      const name = h('input', { type: 'text', value: e.name || '', maxlength: 80, placeholder: 'e.g. Engineering Materials', 'aria-label': 'Course name' });
      const code = h('input', { type: 'text', value: e.code || '', maxlength: 30, placeholder: 'e.g. ME 202', 'aria-label': 'Course code' });
      const prof = h('input', { type: 'text', value: e.professor || '', maxlength: 80, 'aria-label': 'Professor' });
      const cred = h('input', { type: 'number', min: 0, max: 30, step: '0.5', value: e.credits ?? '', 'aria-label': 'Credit hours' });
      const sem = h('select', { 'aria-label': 'Semester' }, h('option', { value: '' }, 'No semester'), ...(s.semesters || []).map(x => h('option', { value: x.id }, x.name))); sem.value = e.semesterId || '';
      const goal = h('input', { type: 'number', min: 0, step: '0.5', value: e.weeklyGoalMin ? e.weeklyGoalMin / 60 : '', placeholder: 'Hours per week', 'aria-label': 'Weekly study goal in hours' });
      const notes = h('textarea', { rows: 3, 'aria-label': 'Notes' }); notes.value = e.notes || '';
      let color = e.color || COLORS[0], icon = e.icon || 'book';
      const colors = h('div', { class: 'row wrap' }), icons = h('div', { class: 'row wrap' });
      const drawPick = () => { colors.replaceChildren(...COLORS.map(c => h('button', { type: 'button', 'aria-label': 'Colour ' + c, 'aria-pressed': String(c === color), style: `width:34px;height:34px;min-height:0;padding:0;border-radius:50%;background:${c};border:3px solid ${c === color ? 'var(--h)' : 'transparent'}`, onclick: () => { color = c; drawPick(); } })));
        icons.replaceChildren(...COURSE_ICONS.map(i => h('button', { type: 'button', 'aria-label': 'Icon ' + i, 'aria-pressed': String(i === icon), class: i === icon ? 'on' : '', style: `width:42px;min-height:42px;padding:0;display:grid;place-items:center;${i === icon ? 'border-color:var(--acc);background:var(--sel-a)' : ''}`, onclick: () => { icon = i; drawPick(); } }, ico(i)))); };
      drawPick();
      const sched = h('div', { class: 'stack' }); let rows = (e.schedule || []).map(x => ({ ...x }));
      const drawSched = () => sched.replaceChildren(...rows.map((r, i) => { const d = h('select', { 'aria-label': 'Day' }, ...DAYS.map((n, k) => h('option', { value: k }, n))); d.value = r.day; d.onchange = () => { r.day = +d.value; };
        const a = h('input', { type: 'time', value: r.start, 'aria-label': 'Start' }), b = h('input', { type: 'time', value: r.end, 'aria-label': 'End' }); a.onchange = () => { r.start = a.value; }; b.onchange = () => { r.end = b.value; };
        return h('div', { class: 'row' }, d, a, b, btn('✕', () => { rows.splice(i, 1); drawSched(); }, 'icobtn plain', { 'aria-label': 'Remove class time' })); }), btn('+ Add class time', () => { rows.push({ day: 1, start: '09:00', end: '10:00' }); drawSched(); }, 'lnk'));
      drawSched();
      const err = h('div', { class: 'mute red' });
      body.append(field('Course name', name), h('div', { class: 'fgrid' }, field('Code', code), field('Professor', prof), field('Credit hours', cred), field('Semester', sem), field('Weekly study goal (hours)', goal)),
        field('Colour', colors), field('Icon', icons), field('Class schedule (optional)', sched), field('Notes', notes), err,
        h('div', { class: 'row wrap', style: 'justify-content:flex-end' }, btn('Cancel', close), btn(existing ? 'Save' : 'Add Course', () => {
          const f = { name: name.value, code: code.value, professor: prof.value, credits: cred.value, semesterId: sem.value || null, color, icon, schedule: rows, notes: notes.value, weeklyGoalMin: goal.value ? Math.round(Number(goal.value) * 60) : null };
          const r = existing ? SageApp.courses.edit(existing.id, f) : SageApp.courses.add(f);
          if (!r.ok) { err.textContent = r.error; return; } close(); SageUI.toast(existing ? 'Course saved' : 'Course added');
        }, 'go')));
    }, { wide: true });
  }
  function semesterForm(existing) {
    modal(existing ? 'Edit Semester' : 'Add Semester', (body, close) => {
      const e = existing || {};
      const name = h('input', { type: 'text', value: e.name || '', maxlength: 60, placeholder: 'e.g. Spring 2027', 'aria-label': 'Semester name' });
      const d = (v, l) => h('input', { type: 'date', value: v || '', 'aria-label': l });
      const st = d(e.start, 'Start date'), en = d(e.end, 'End date'), fs = d(e.finalsStart, 'Finals start'), fe = d(e.finalsEnd, 'Finals end'); const err = h('div', { class: 'mute red' });
      body.append(field('Name', name), h('div', { class: 'fgrid' }, field('Start', st), field('End', en), field('Finals start (optional)', fs), field('Finals end (optional)', fe)), err,
        h('div', { class: 'row wrap', style: 'justify-content:flex-end' }, existing ? btn(e.archived ? 'Unarchive' : 'Archive', () => { SageApp.semesters.edit(existing.id, { archived: !e.archived }); close(); }) : null, btn('Cancel', close),
          btn('Save', () => { const f = { name: name.value, start: st.value, end: en.value, finalsStart: fs.value || null, finalsEnd: fe.value || null }; const r = existing ? SageApp.semesters.edit(existing.id, f) : SageApp.semesters.add(f); if (!r.ok) { err.textContent = r.error; return; } close(); }, 'go')));
    });
  }
  function sessionForm(existing) {
    modal(existing ? 'Edit Study Session' : 'Log A Study Session', (body, close) => {
      const s = S(); const e = existing || {}; const pad = n => String(n).padStart(2, '0');
      const loc = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
      const now = new Date(), ago = new Date(now - 3600e3);
      const st = h('input', { type: 'datetime-local', value: loc(e.start || ago), 'aria-label': 'Start' }), en = h('input', { type: 'datetime-local', value: loc(e.end || now), 'aria-label': 'End' });
      const course = h('select', { 'aria-label': 'Course' }, h('option', { value: '' }, 'No course'), ...(s.courses || []).filter(c => !c.archived).map(c => h('option', { value: c.id }, label(c)))); course.value = e.courseId || '';
      const type = h('select', { 'aria-label': 'Session type' }, ...SageApp.sessions.types.map(x => h('option', { value: x }, x))); type.value = e.type || 'General Study';
      const task = h('select', { 'aria-label': 'Related task' }, h('option', { value: '' }, 'No task'), ...s.tasks.filter(t => !t.done).map(t => h('option', { value: t.id }, t.title))); task.value = e.taskId || '';
      const notes = h('textarea', { rows: 2, 'aria-label': 'Notes' }); notes.value = e.notes || ''; const err = h('div', { class: 'mute red' });
      body.append(h('div', { class: 'fgrid' }, field('Start', st), field('End', en), field('Course', course), field('Type', type), field('Task (optional)', task)), field('Notes', notes), err,
        h('div', { class: 'row wrap', style: 'justify-content:flex-end' }, btn('Cancel', close), btn('Save', () => {
          const f = { start: new Date(st.value).toISOString(), end: new Date(en.value).toISOString(), courseId: course.value || null, type: type.value, taskId: task.value || null, notes: notes.value };
          const r = existing ? SageApp.sessions.editManual(existing.id, f) : SageApp.sessions.addManual(f); if (!r.ok) { err.textContent = r.error; return; } close(); SageUI.toast('Session saved');
        }, 'go')));
    });
  }
  async function removeCourse(c) {
    const r = await SageUI.confirm('Delete This Course?', `"${label(c)}" will be removed from your course list. Its tasks, exams and study history are NOT deleted: they stay, detached from the course, and keep its name.`, [{ label: 'Delete Course', value: true, cls: 'dng' }]);
    if (r) { const x = SageApp.courses.remove(c.id); if (x.ok) SageUI.toast(`Course deleted. Kept ${x.detached.tasks} tasks and ${x.detached.sessions} study sessions.`); }
  }
  function studyNow(c) {
    const task = SageUI.order().find(t => !t.done && t.course === c.id);
    window.sageHost.focus.start({ minutes: S().settings.focus.defaultMinutes || 25, taskId: task ? task.id : null, taskTitle: task ? task.title : label(c), courseId: c.id, cat: 'academics', type: 'General Study' }).then(r => { if (r && r.ok === false) SageUI.toast(r.error); else SageUI.go('focus'); });
  }

  /* ---------------- cards ---------------- */
  function courseCard(c) {
    const sum = SageApp.courses.summary(c.id), g = SageApp.courses.weeklyGoal(c.id);
    const n = (l, v) => h('div', null, l, h('b', null, v));
    return h('div', { class: 'card course', style: `--cc:${c.color || 'var(--acc)'}` },
      h('div', { class: 'row' }, h('div', { style: `color:${c.color || 'var(--acc)'}` }, ico(c.icon || 'book')), h('div', { class: 'grow' }, h('h3', null, c.name), h('div', { class: 'mute' }, [c.code, c.professor, c.credits != null ? `${c.credits} credits` : ''].filter(Boolean).join(' · '))),
        c.archived ? h('span', { class: 'pill d-neutral' }, 'Archived') : null),
      h('div', { class: 'nums' }, n('Upcoming Assignments', sum.upcomingAssignments), n('Upcoming Exams', sum.upcomingExams), n('Completed Tasks', sum.completedTasks), n('Overdue', sum.overdueAssignments), n('Total Study', fmtMin(sum.totalStudyMin)), n('This Week', fmtMin(sum.weeklyStudyMin))),
      sum.nextDeadline ? h('div', { class: 'row wrap' }, h('span', { class: 'mute' }, 'Next deadline: ' + sum.nextDeadline.title), h('span', { class: 'pill d-' + sum.nextDeadline.state }, ico('clock'), sum.nextDeadline.label)) : h('div', { class: 'mute' }, 'No upcoming deadlines'),
      g.goalMin ? h('div', null, h('div', { class: 'row mute' }, h('span', { class: 'grow' }, `Weekly goal: ${fmtMin(g.doneMin)} of ${fmtMin(g.goalMin)}`), h('span', null, g.percent + '%')), h('div', { class: 'bar' }, h('i', { style: `width:${g.percent}%` }))) : null,
      h('div', { class: 'row wrap' }, c.archived ? null : btn('Study Now', () => studyNow(c), 'go'), btn('Tasks', () => { SageUI.historyPreset = { course: c.id }; SageUI.go('history'); }), btn('Edit', () => courseForm(c)),
        btn(c.archived ? 'Unarchive' : 'Archive', () => SageApp.courses.archive(c.id, !c.archived)), btn('Delete', () => removeCourse(c), 'dng')));
  }
  function render(root) {
    el = root; const s = S(); const sems = s.semesters || [], cur = SageApp.semesters.current(); const courses = (s.courses || []).filter(c => showArchived || !c.archived);
    const study = SageApp.sessions.study(); const dls = SageApp.deadlines.upcoming(10);
    const kids = [h('div', { class: 'pagehead' }, h('div', null, h('h1', null, 'Courses'), h('div', { class: 'mute' }, 'Your classes, semester and study time in one place.')),
      h('div', { class: 'row wrap' }, btn('Add Semester', () => semesterForm()), btn('Log Study Time', () => sessionForm()), btn('Add Course', () => courseForm(), 'go')))];
    // semester
    kids.push(cur ? h('div', { class: 'stack' }, SageUI.semesterCard(cur, false), h('div', { class: 'row wrap' }, ...sems.map(x => btn('Edit ' + x.name + (x.archived ? ' (archived)' : ''), () => semesterForm(x), 'ghost')))) : h('div', { class: 'card empty' }, ico('calendar'), h('div', null, 'No semester yet. Add one to see a countdown to finals.')));
    // study tiles
    kids.push(h('div', { class: 'stats' }, ...[['Today', fmtMin(study.todayMin)], ['This Week', fmtMin(study.weekMin)], ['This Month', fmtMin(study.monthMin)], ['This Semester', study.semesterMin == null ? 'No semester' : fmtMin(study.semesterMin)], ['All Time', fmtMin(study.totalMin)], ['Average Session', study.avgSessionMin == null ? 'None yet' : fmtMin(study.avgSessionMin)], ['Longest Session', fmtMin(study.longestMin)], ['Most Studied', study.mostStudied ? study.mostStudied.name : 'None yet']].map(([l, v]) => h('div', { class: 'card stat flat' }, h('div', { class: 'lab' }, l), h('div', { class: 'num', style: 'font-size:22px' }, v)))));
    // courses
    kids.push(h('div', { class: 'chead' }, h('h2', null, 'Your Courses'), h('label', { class: 'row', style: 'cursor:pointer' }, h('span', { class: 'switch' }, Object.assign(h('input', { type: 'checkbox', 'aria-label': 'Show archived courses' }), { checked: showArchived, onchange: e => { showArchived = e.target.checked; render(el); } }), h('i')), h('span', null, 'Show Archived'))));
    kids.push(courses.length ? h('div', { class: 'tile-grid' }, ...courses.map(courseCard)) : h('div', { class: 'card empty' }, ico('book'), h('div', null, 'No courses yet. Add your first course to track assignments, exams and study time.')));
    // deadlines + sessions
    kids.push(h('div', { class: 'split' },
      h('div', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Upcoming Deadlines')), dls.length ? h('div', null, ...dls.map(d => { const c = (s.courses || []).find(x => x.id === d.courseId); return h('div', { class: 'row', style: 'padding:8px 0;border-top:1px solid var(--line)' }, h('div', { class: 'grow' }, h('b', { style: 'color:var(--h)' }, d.title), c ? h('div', { class: 'mute' }, label(c)) : null), h('span', { class: 'pill d-' + d.state }, ico('clock'), d.label)); })) : h('div', { class: 'mute' }, 'Nothing due. Set a deadline on any task to see it here.')),
      h('div', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Study Log')), sessionList(s))));
    root.replaceChildren(...kids);
  }
  function sessionList(s) {
    const list = (s.sessions || []).filter(x => x.kind === 'focus' && (x.courseId || x.cat === 'academics')).sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, 12);
    if (!list.length) return h('div', { class: 'mute' }, 'No study sessions yet. Start a Focus session from a course, or log time by hand.');
    return h('div', null, ...list.map(x => { const c = (s.courses || []).find(k => k.id === x.courseId); return h('div', { class: 'row', style: 'padding:8px 0;border-top:1px solid var(--line)' },
      h('div', { class: 'grow' }, h('b', { style: 'color:var(--h)' }, fmtMin((x.seconds || 0) / 60)), h('div', { class: 'mute' }, `${x.date} · ${x.type || 'Study'}${c ? ' · ' + (c.code || c.name) : ''}${x.manual ? ' · logged by hand' : ''}`)),
      x.manual ? btn('Edit', () => sessionForm(x), 'lnk') : null, btn('Delete', async () => { if (await SageUI.confirm('Delete This Session?', 'It will be removed from your study time.', [{ label: 'Delete', value: true, cls: 'dng' }])) SageApp.sessions.remove(x.id); }, 'lnk dng')); }));
  }
  /* the exam form gets a course picker (kept in step with your courses) */
  SageUI.onRender(() => {
    const form = document.getElementById('examform'); if (!form) return; const list = (S().courses || []).filter(c => !c.archived);
    let sel = document.getElementById('excourse'); const sig = list.map(c => c.id).join();
    if (sel && sel.dataset.sig === sig) return;
    const keep = sel ? sel.value : ''; if (sel) sel.parentElement.remove();
    sel = h('select', { id: 'excourse', 'aria-label': 'Course (optional)', 'data-sig': sig }, h('option', { value: '' }, list.length ? 'Link to a course (optional)' : 'No courses yet'), ...list.map(c => h('option', { value: c.id }, label(c)))); sel.value = list.some(c => c.id === keep) ? keep : '';
    const wrap = h('div', null, sel); form.insertBefore(wrap, document.getElementById('edate'));
  });
  SageUI.registerView({ id: 'courses', label: 'Courses', icon: 'book', group: 'Academics', order: 0, render });
})();
