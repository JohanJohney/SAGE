/* First-run setup and the replayable tour.
 *
 *  Setup:  Welcome (name) -> Habits -> First Tasks -> Tour (6 slides) -> Last Touches -> Build.
 *  Tour:   the same six slides, replayable any time from Settings > About.
 *
 * The wizard collects answers only. The page decides how to store them (SageUI.onboard receives a `finish` callback),
 * so nothing is written until the person presses the last button, and "Skip Setup" still produces a working planner.
 */
(function () {
  const { h, btn, ico } = SageUI;
  const sheet = () => document.getElementById('sheet'), body = () => document.getElementById('sheetbody');

  const HABIT_IDEAS = ['Workout', 'Study 1 Hour', 'Read 20 Minutes', 'Drink Water', 'Walk Outside', 'Meditate', 'No Phone First 30 Minutes', 'Sleep By 11'];
  const EST = [[15, '15 Min'], [30, '30 Min'], [60, '1 Hour'], [120, '2+ Hours']];
  const PRI = ['Urgent & Important', 'Important', 'Urgent', 'Neither'];

  /* The tour. Everything stated here is something the app really does. */
  const SLIDES = [
    { icon: 'calendar', title: 'Your Day, On One Page', lines: [
      'Today is home. Add what you want to get done, press Start My Day, and work through the list from the top.',
      'Unfinished tasks roll over to tomorrow. If one rolls over three days in a row, S.A.G.E. helps you shrink it or reschedule it.',
      'Check off Daily Habits once a day. Streaks grow when you clear your day.'] },
    { icon: 'star', title: 'Tasks That Know What Matters', lines: [
      'Every task has a priority (Urgent & Important, Important, Urgent, Neither) and a size from 15 minutes to 2+ hours.',
      'Open a task to add notes, a description, subtasks, a category, a course and a deadline. Deadlines show a countdown and turn warmer as they get close.',
      'Drag the handle on a task to reorder your day.'] },
    { icon: 'target', title: 'Focus Mode', lines: [
      'Pick 15, 25, 45 minutes or a stopwatch, or press Just Start to commit to just five minutes.',
      'Take timed breaks, pause, and keep the timer running in the tray. Finishing a timer never checks off a task for you.',
      'The floating widget shows your countdown too.'] },
    { icon: 'book', title: 'Courses & Exams', lines: [
      'Add your courses and a semester to see weeks left and days until finals.',
      'Log study sessions and see time per course against your weekly goal.',
      'Add an exam and S.A.G.E. builds study tasks that lead up to it.'] },
    { icon: 'trophy', title: 'XP, Levels & Achievements', lines: [
      'Finishing tasks earns XP: bigger tasks earn more, and Urgent & Important tasks earn double. Clearing your whole day adds a bonus.',
      'Level up from Rookie to Legend, unlock 40 achievements and complete three small daily quests.',
      'Stats shows records, an XP graph and a year heatmap. History lets you search everything you have finished.'] },
    { icon: 'shield', title: 'Yours, On This Computer', lines: [
      'Everything is stored locally. There is no account and nothing is uploaded.',
      'S.A.G.E. makes automatic backups. Export or restore your data any time in Settings > Data & Backups.',
      'Make it yours in Settings: light or dark, glass strength, text size, and a floating widget (Ctrl+Alt+W).'] },
  ];

  function slide(s, i, total) {
    return h('div', { class: 'stack ob-slide', style: 'gap:12px' },
      h('div', { class: 'ob-badge' }, ico(s.icon)), h('h3', { style: 'text-align:center;margin:0' }, s.title),
      h('div', { class: 'mute', style: 'text-align:center' }, `Tour ${i + 1} Of ${total}`),
      h('ul', { class: 'ob-list' }, ...s.lines.map(l => h('li', null, l))));
  }

  function run(opts) {
    const tour = opts.mode === 'tour', welcome = opts.mode === 'welcome';      // welcome: for an existing install that never gave a name: name + tour, nothing else is touched
    const data = { name: '', habits: ['Workout', 'Study 1 Hour', 'No Phone First 30 Minutes'], tasks: [{ title: '', est: 30, tag: 1 }, { title: '', est: 30, tag: 1 }, { title: '', est: 30, tag: 1 }], exams: [{ course: '', date: '' }], nudge: '08:00' };
    const steps = tour ? SLIDES.map((_, i) => ({ kind: 'slide', i })) : welcome ? [{ kind: 'name' }, ...SLIDES.map((_, i) => ({ kind: 'slide', i }))] : [{ kind: 'name' }, { kind: 'habits' }, { kind: 'tasks' }, ...SLIDES.map((_, i) => ({ kind: 'slide', i })), { kind: 'last' }];
    let at = 0;
    const close = () => { sheet().hidden = true; sheet().classList.remove('ob'); };
    const lastStep = steps.length - 1;

    function frame(content, { next, nextLabel, back = at > 0, skipTour, skipAll, err }) {
      const pct = Math.round((at + 1) / steps.length * 100);
      const nav = h('div', { class: 'row wrap', style: 'justify-content:space-between;margin-top:6px;gap:8px' },
        h('div', { class: 'row', style: 'gap:8px' }, back ? btn('Back', () => { at--; draw(); }) : null, skipTour ? btn('Skip Tour', () => { if (welcome) opts.finish({ name: data.name }); else { at = lastStep; draw(); } }, 'lnk') : null, skipAll ? btn(welcome ? 'Not Now' : 'Skip Setup', () => opts.finish({ skipped: true }), 'lnk') : null),
        btn(nextLabel || 'Continue', next, 'go'));
      return [h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': 'Setup progress' }, h('i', { style: `width:${pct}%` })), ...content, err ? h('div', { class: 'red', role: 'alert' }, err) : null, nav];
    }

    function draw(err) {
      const st = steps[at]; sheet().classList.add('ob'); sheet().hidden = false; let nodes;
      const go = () => { at++; draw(); };
      if (st.kind === 'name') {
        const name = h('input', { type: 'text', maxlength: 30, placeholder: 'Your first name', 'aria-label': 'Your name', autocomplete: 'given-name' }); name.value = data.name;
        const next = () => { const v = name.value.trim(); if (!v) { draw('Please enter your name so S.A.G.E. knows what to call you.'); return; } data.name = v; go(); };
        name.onkeydown = e => { if (e.key === 'Enter') next(); };
        nodes = frame([h('img', { class: 'welcome', alt: '', src: opts.logo }), h('h3', { style: 'text-align:center;margin:0' }, 'Welcome To S.A.G.E.'), h('div', { class: 'mute', style: 'text-align:center' }, welcome ? 'Your planner is ready. Tell us what to call you, then take a one-minute tour of what S.A.G.E. can do. Nothing you have saved is changed.' : 'Smart Assistant for Guidance & Efficiency. A planner that turns your day into progress. Setup takes about two minutes.'),
          h('label', { for: 'ob-name' }, 'What Should We Call You?'), (name.id = 'ob-name', name)], { next, nextLabel: welcome ? 'Show Me Around' : 'Get Started', back: false, skipAll: true, err });
        setTimeout(() => name.focus(), 30);
      } else if (st.kind === 'habits') {
        const list = h('div', { class: 'stack', style: 'gap:8px' });
        const sync = () => { data.habits = [...list.querySelectorAll('input')].map(i => i.value); };
        const addRow = (v = '') => { const inp = h('input', { type: 'text', maxlength: 60, placeholder: 'e.g. Workout', 'aria-label': 'Habit', style: 'flex:1' }); inp.value = v; inp.oninput = sync; const row = h('div', { class: 'row', style: 'gap:8px' }, inp, btn('Remove', () => { row.remove(); sync(); }, 'lnk dng')); list.append(row); return inp; };
        data.habits.forEach(v => addRow(v)); if (!data.habits.length) addRow();
        const ideas = h('div', { class: 'chips', role: 'group', 'aria-label': 'Habit ideas' }, ...HABIT_IDEAS.map(v => btn('+ ' + v, () => { sync(); if (data.habits.some(x => x.trim().toLowerCase() === v.toLowerCase())) return; const empty = [...list.querySelectorAll('input')].find(i => !i.value.trim()); if (empty) { empty.value = v; } else if (list.children.length < 8) addRow(v); else return; sync(); })));
        nodes = frame([h('h3', { style: 'margin:0' }, 'Daily Habits'), h('div', { class: 'mute' }, 'Small things you want to do every day. Check them off on Today. You can change these any time.'), list, btn('Add Another Habit', () => { if (list.children.length < 8) addRow().focus(); }), h('div', { class: 'mute' }, 'Ideas'), ideas], { next: () => { sync(); data.habits = data.habits.map(x => x.trim()).filter(Boolean); go(); } });
      } else if (st.kind === 'tasks') {
        const rows = data.tasks.map(t => { const title = h('input', { type: 'text', maxlength: 120, placeholder: 'A task for today', 'aria-label': 'Task title', }); title.value = t.title; title.oninput = () => { t.title = title.value; };
          const est = h('select', { 'aria-label': 'Time needed' }, ...EST.map(([v, l]) => h('option', { value: v }, l))); est.value = t.est; est.onchange = () => { t.est = Number(est.value); };
          const pri = h('select', { 'aria-label': 'Priority' }, ...PRI.map((l, i) => h('option', { value: i }, l))); pri.value = t.tag; pri.onchange = () => { t.tag = Number(pri.value); };
          return h('div', { class: 'ob-task' }, title, est, pri); });
        nodes = frame([h('h3', { style: 'margin:0' }, 'Your First Tasks'), h('div', { class: 'mute' }, 'Add a few things for today. Leave them blank and S.A.G.E. will add three small sample tasks you can delete.'), h('div', { class: 'stack', style: 'gap:10px' }, ...rows)], { next: go });
      } else if (st.kind === 'slide') {
        const isLast = (tour || welcome) && at === lastStep;      // in setup the last step is "Last Touches", never a slide
        nodes = frame([slide(SLIDES[st.i], st.i, SLIDES.length)], { next: isLast ? (welcome ? () => opts.finish({ name: data.name }) : close) : go, nextLabel: isLast ? 'Done' : 'Next', skipTour: !tour, back: at > 0 });
      } else {
        const time = h('input', { type: 'time', value: data.nudge, id: 'ob-time', 'aria-label': 'Morning nudge time' }); time.onchange = () => { data.nudge = time.value || '08:00'; };
        const exRows = h('div', { class: 'stack', style: 'gap:8px' });
        const addEx = (e = { course: '', date: '' }) => { const c = h('input', { type: 'text', placeholder: 'Course, e.g. ME 101', maxlength: 40, 'aria-label': 'Course' }); c.value = e.course; const d = h('input', { type: 'date', 'aria-label': 'Exam date' }); d.value = e.date; const rec = { c, d }; exRows.append(h('div', { class: 'row wrap', style: 'gap:8px' }, c, d)); exRows._r = (exRows._r || []).concat(rec); };
        data.exams.forEach(addEx);
        nodes = frame([h('h3', { style: 'margin:0' }, 'Last Touches'), h('label', { for: 'ob-time' }, 'When Should Your Morning Nudge Arrive?'), time, h('div', null, 'Upcoming Exams (Optional)'), h('div', { class: 'mute' }, 'S.A.G.E. builds study tasks that lead up to each exam.'), exRows, btn('Add Another Exam', () => addEx())],
          { next: () => { const exams = (exRows._r || []).map(r => ({ course: r.c.value.trim(), date: r.d.value })).filter(x => x.course && x.date); data.nudge = time.value || '08:00'; opts.finish({ name: data.name, habits: data.habits, tasks: data.tasks.map(t => ({ ...t, title: t.title.trim() })).filter(t => t.title), exams, nudge: data.nudge }); }, nextLabel: 'Build My Planner' });
      }
      body().replaceChildren(...nodes.filter(Boolean));
      body().parentElement.scrollTop = 0;
    }
    draw();
  }

  SageUI.onboard = opts => run({ ...opts, mode: 'setup' });
  SageUI.tour = () => run({ mode: 'tour' });
  SageUI.welcome = opts => run({ ...opts, mode: 'welcome' });
})();
