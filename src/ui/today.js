/* Today extras, task details, Add Task form, celebrations. Uses SageUI (page helpers) and SageApp (tested data layer). */
(function () {
  const { h, btn, ico } = SageUI; const S = () => SageUI.read();
  const settings = () => (S().settings || {});

  /* ---------------- safe links: only http(s) becomes clickable; everything else stays plain text ---------------- */
  function linkify(text) {
    const out = []; const re = /\bhttps?:\/\/[^\s<>"']+/gi; let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      const url = m[0].replace(/[.,;:!?)]+$/, '');
      out.push(h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, url));
      last = m.index + url.length; re.lastIndex = last;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  SageUI.linkify = linkify;

  /* ---------------- task details panel (inside the expanded task row) ---------------- */
  SageUI.taskDetails = function (t) {
    const s = S(); const box = h('div', { class: 'details', 'data-task': t.id });
    const status = h('span', { class: 'mute' }, '');
    const flash = (ok, msg) => { status.textContent = msg; status.className = 'mute' + (ok ? ' ok' : ' red'); };
    const save = patch => { const r = SageApp.tasks.update(t.id, patch, { silent: true }); r.ok ? flash(true, 'Saved') : flash(false, r.error); return r; };
    let timer; const later = patch => { flash(true, 'Saving...'); clearTimeout(timer); timer = setTimeout(() => save(patch), 500); };
    const field = (label, el) => h('div', { class: 'field' }, h('label', null, label), el);

    const title = h('input', { type: 'text', value: t.title, maxlength: 120, 'aria-label': 'Task title' }); title.oninput = () => later({ title: title.value });
    const cat = h('select', { 'aria-label': 'Category' }, h('option', { value: '' }, 'Uncategorized'), ...s.categories.map(c => h('option', { value: c.id }, c.name)));
    cat.value = t.cat || ''; cat.onchange = () => { save({ cat: cat.value || null }); SageUI.refresh(); };
    const course = h('select', { 'aria-label': 'Course' }, h('option', { value: '' }, 'No course'), ...(s.courses || []).filter(c => !c.archived).map(c => h('option', { value: c.id }, c.code ? `${c.code} - ${c.name}` : c.name)));
    course.value = t.course || ''; course.onchange = () => { save({ course: course.value || null }); SageUI.refresh(); };
    const dDate = h('input', { type: 'date', value: (t.deadline && t.deadline.date) || '', 'aria-label': 'Deadline date' });
    const dTime = h('input', { type: 'time', value: (t.deadline && t.deadline.time) || '', 'aria-label': 'Deadline time (optional)' });
    const dl = () => { const r = save({ deadline: dDate.value ? { date: dDate.value, time: dTime.value || null } : null }); if (r.ok) SageUI.refresh(); };
    dDate.onchange = dl; dTime.onchange = dl;
    const dClear = btn('Clear', () => { dDate.value = ''; dTime.value = ''; dl(); });
    const desc = h('textarea', { rows: 2, placeholder: 'What needs to be done', 'aria-label': 'Description' }); desc.value = t.desc || ''; desc.oninput = () => later({ desc: desc.value });
    const notes = h('textarea', { rows: 3, placeholder: 'Progress, reminders, ideas', 'aria-label': 'Personal notes' }); notes.value = t.notes || '';
    const links = h('div', { class: 'linkified mute' }); const paint = () => { links.replaceChildren(...(/\bhttps?:\/\//i.test(notes.value) ? [h('span', null, 'Links: '), ...linkify(notes.value).filter(x => typeof x !== 'string')] : [])); };
    notes.oninput = () => { later({ notes: notes.value }); paint(); }; paint();

    /* subtasks */
    const subs = h('div', { class: 'sublist' }); const prog = SageTasks.progress(t);
    for (const [i, sb] of (t.subs || []).entries()) {
      const cb = h('button', { type: 'button', class: 'cbx' + (sb.done ? ' on' : ''), 'aria-label': (sb.done ? 'Uncheck ' : 'Check ') + sb.title, 'aria-pressed': String(sb.done), onclick: () => {
        const r = SageApp.tasks.toggleSub(t.id, sb.id);
        if (r.ok && r.allDone) SageUI.toast('All steps are done. Finish the task when you are ready.');
      } }, sb.done ? ico('check') : null);
      const nm = h('input', { type: 'text', value: sb.title, maxlength: 160, 'aria-label': 'Step name' }); nm.onchange = () => { if (nm.value.trim()) SageApp.tasks.renameSub(t.id, sb.id, nm.value); };
      subs.append(h('div', { class: 'subrow' }, cb, nm,
        btn('↑', () => SageApp.tasks.moveSub(t.id, sb.id, i - 1), 'x', { 'aria-label': 'Move up', disabled: i === 0 }),
        btn('↓', () => SageApp.tasks.moveSub(t.id, sb.id, i + 1), 'x', { 'aria-label': 'Move down', disabled: i === t.subs.length - 1 }),
        btn('✕', () => SageApp.tasks.removeSub(t.id, sb.id), 'x', { 'aria-label': 'Delete step' })));
    }
    const nw = h('input', { type: 'text', placeholder: 'Add a step', maxlength: 160, 'aria-label': 'New step' });
    const add = () => { const v = nw.value.trim(); if (!v) return; SageApp.tasks.addSub(t.id, v); requestAnimationFrame(() => { const el = document.querySelector(`.details[data-task="${t.id}"] .subadd input`); if (el) el.focus(); }); };
    nw.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    const finish = prog.total && prog.done === prog.total && !t.done ? h('div', { class: 'row wrap' }, h('span', { class: 'ok' }, 'Every step is done.'), btn('Finish Task', () => { if (!__sageBridge.completeTask(t.id)) SageUI.toast(S().started ? 'Finish the tasks above first' : 'Start your day first'); }, 'go')) : null;

    box.append(
      h('div', { class: 'fgrid' }, field('Title', title), field('Category', cat), field('Course', course)),
      h('div', { class: 'fgrid' }, field('Deadline date', dDate), field('Time (optional)', dTime), h('div', { class: 'field' }, h('label', null, ' '), dClear)),
      field('Description', desc), field('Notes', notes), links,
      h('div', { class: 'field' }, h('div', { class: 'row' }, h('label', { class: 'grow' }, prog.total ? `Steps: ${prog.done} of ${prog.total}` : 'Steps'), prog.total ? h('div', { class: 'bar', style: 'flex:0 0 100px' }, h('i', { style: `width:${100 * prog.done / prog.total}%` })) : null), subs, h('div', { class: 'row subadd' }, nw, btn('Add', add))),
      finish, h('div', { class: 'row' }, status));
    return box;
  };

  /* ---------------- celebrations (non-blocking corner card; plain toast during a focus session) ---------------- */
  SageUI.celebrate = function (ev) {
    const set = settings().gamification || {}; const inFocus = document.body.classList.contains('in-focus');
    const text = ev.type === 'achievement' ? `Achievement unlocked: ${ev.def.name} (+${ev.def.xp} XP)` : ev.type === 'quest' ? `Quest complete: ${ev.name} +${ev.xp} XP` : ev.type === 'quest-all' ? `All quests complete! +${ev.xp} XP` : `New personal record: ${ev.rec.name}: ${ev.rec.value} ${ev.rec.unit}`;
    if (ev.type === 'record' && set.recordCelebrations === false) return;
    if (ev.type === 'achievement' && (settings().notifications || {}).achievements === false) return;
    if (inFocus || set.celebrations === false || ev.type === 'quest' || ev.type === 'quest-all') return SageUI.notify(text);
    const card = h('div', { class: 'celebrate' + (ev.type === 'record' ? ' rec2' : ''), role: 'status' });
    for (let i = 0; i < 6; i++) card.append(h('i', { class: 'spark', style: `left:${20 + i * 14}%;bottom:8px;animation-delay:${i * .35}s` }));
    card.append(h('div', { class: 'rp' }));
    if (ev.type === 'achievement') { card.append(SageUI.badge(ev.def.group, ev.def.rarity, false, 52), h('div', null, h('h4', null, ev.def.name), h('p', null, ev.def.desc), h('p', null, h('span', { class: 'rar ' + ev.def.rarity }, ev.def.rarity), ` +${ev.def.xp} XP`))); }
    else card.append(h('div', { class: 'badge-r' }, ico('trophy')), h('div', null, h('h4', null, 'New Personal Record!'), h('p', null, `${ev.rec.name}: ${ev.rec.value} ${ev.rec.unit}`), h('p', null, `Previous record: ${ev.rec.previous}`)));
    card.onclick = () => card.remove(); document.body.append(card); setTimeout(() => card.remove(), 6500);
  };
  /** Achievement badge: a coordinated vector glyph in a rarity-coloured ring. */
  const GLYPH = { Tasks: 'check', Streaks: 'flame', Focus: 'target', Academics: 'book', Habits: 'leaf', Recovery: 'wave', Special: 'star' };
  SageUI.badge = (group, rarity, locked, size) => { const d = h('div', { class: 'badge', style: `width:${size || 58}px;height:${size || 58}px;border-radius:50%;display:grid;place-items:center;flex:none;border:2px solid var(--r-${rarity});color:var(--r-${rarity});background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.14),rgba(0,0,0,.18));${locked ? '' : 'box-shadow:0 0 18px color-mix(in srgb,var(--r-' + rarity + ') 40%,transparent)'}` }, ico(GLYPH[group] || 'star')); d.firstChild.style.cssText = 'width:55%;height:55%'; return d; };

  /* ---------------- Today: quote, quests, deadlines, semester ---------------- */
  let questOpen = false, dlOpen = false;
  function fold(id, title, summary, body, open, onToggle) {
    const d = h('details', { class: 'card fold flat', id }); if (open) d.open = true;
    d.append(h('summary', null, h('span', null, title), h('span', { class: 'row' }, h('span', { class: 'mute' }, summary), ico('chev'))), h('div', { class: 'inner' }, body));
    d.querySelector('.ico:last-child').classList.add('chev'); d.ontoggle = () => onToggle(d.open); return d;
  }
  function renderToday() {
    const host = document.getElementById('tx-top'); if (!host || !S().setup) return;
    const s = S(), set = s.settings || {}; const kids = [];
    // quote
    const qs = set.quotes || {};
    if (qs.on !== false) {
      const q = SageApp.quotes.today(); const fav = SageApp.quotes.favorites().some(x => x.id === q.id);
      kids.push(h('div', { class: 'card quote flat', id: 'tx-quote' }, h('q', null, q.text),
        btn('', () => { SageApp.quotes.favorite(q.id); renderToday(); }, 'icobtn plain fav' + (fav ? ' on' : ''), { 'aria-label': fav ? 'Remove from saved quotes' : 'Save this quote', 'aria-pressed': String(fav) }), ));
      kids[kids.length - 1].querySelector('.fav').append(ico('heart'));
      const more = btn('', () => { SageApp.quotes.another(); renderToday(); }, 'icobtn plain', { 'aria-label': 'Show another quote' }); more.append(ico('refresh')); kids[kids.length - 1].append(more);
    }
    // quests
    if ((set.gamification || {}).showQuests !== false) {
      const quests = SageApp.quests.today(); const done = quests.filter(x => x.complete).length;
      const list = h('div', null, ...quests.map(q => h('div', { class: 'quest' + (q.complete ? ' done' : '') }, h('div', { class: 'qi' }, q.complete ? ico('check') : null),
        h('div', { class: 'grow' }, h('div', { class: 'tier' }, q.tier), h('b', { style: 'color:var(--h)' }, q.name), h('div', { class: 'mute' }, q.desc)),
        h('div', { class: 'bar' }, h('i', { style: `width:${100 * q.value / q.target}%` })), h('span', { class: 'pill xp2' }, `+${q.xp} XP`))));
      const rr = s.quests[SageUI.today()].rerolled;
      list.append(h('div', { class: 'row wrap', style: 'margin-top:10px' }, h('span', { class: 'mute grow' }, done === 3 ? 'All three done. Bonus +15 XP earned.' : 'Optional. They never affect Day Cleared.'),
        btn('Reroll', () => { const r = SageApp.quests.reroll(); if (!r.ok) SageUI.toast(r.error); renderToday(); }, '', { disabled: rr, title: rr ? 'You already rerolled today' : 'Swap the unfinished quests (once per day)' }),
        btn('All Achievements', () => SageUI.go('achievements'), 'lnk')));
      kids.push(fold('tx-quests', 'Daily Quests', `${done} of 3`, list, questOpen, o => { questOpen = o; }));
    }
    // upcoming deadlines
    if ((set.academics || {}).showDeadlinesToday !== false) {
      const up = SageApp.deadlines.upcoming(5);
      if (up.length) kids.push(fold('tx-deadlines', 'Upcoming Deadlines', `${up.length}`, h('div', null, ...up.map(d => h('div', { class: 'row', style: 'padding:6px 0' }, h('span', { class: 'grow' }, d.title), h('span', { class: 'pill d-' + d.state }, ico('clock'), d.label))), btn('Open Courses', () => SageUI.go('courses'), 'lnk')), dlOpen, o => { dlOpen = o; }));
    }
    // semester
    if ((set.academics || {}).showSemesterCard !== false) {
      const cur = SageApp.semesters.current();
      if (cur && cur.info.status !== 'completed') kids.push(SageUI.semesterCard(cur, true));
    }
    host.replaceChildren(...kids);
  }
  SageUI.semesterCard = function (cur, compact) {
    const i = cur.info; const bits = [i.status === 'upcoming' ? `Starts in ${i.daysUntilStart} days` : `Week ${i.week} of ${i.totalWeeks}`, `${i.percent}% done`, `${i.daysRemaining} days left`];
    if (i.daysUntilFinals != null) bits.push(`${i.daysUntilFinals} days until finals`); else if (i.finalsActive) bits.push('Finals are on');
    return h('div', { class: 'card semcard' + (compact ? ' flat' : ''), onclick: compact ? () => SageUI.go('courses') : null, style: compact ? 'cursor:pointer' : '' },
      h('div', { class: 'chead' }, h('h2', null, cur.semester.name), h('span', { class: 'pill d-teal' }, i.status)), h('div', { class: 'bar' }, h('i', { style: `width:${i.percent}%` })), h('div', { class: 'row wrap mute', style: 'margin-top:8px;gap:16px' }, ...bits.map(b => h('span', null, b))));
  };
  SageUI.onRender(() => { if (SageUI.view() === 'today') renderToday(); });

  /* ---------------- Add Task: full form (the brain dump above stays the quick way) ---------------- */
  let addSig = '';
  function renderAdd(el) {
    const s = S(); const sig = JSON.stringify([s.categories.map(c => c.id + c.name), (s.courses || []).map(c => c.id + c.archived)]);
    if (el.querySelector('#newtask') && sig === addSig) return; addSig = sig;
    el.querySelector('#newtask') && el.querySelector('#newtask').remove();
    const f = (label, ctl) => h('div', { class: 'field' }, h('label', null, label), ctl);
    const title = h('input', { type: 'text', placeholder: 'What do you need to do?', maxlength: 120, required: true, 'aria-label': 'Task title' });
    const pri = h('select', { 'aria-label': 'Priority' }, ...SageUI.TAGS.map((l, i) => h('option', { value: i }, l))); pri.value = (s.settings.tasks || {}).defaultPriority ?? 1;
    const est = h('select', { 'aria-label': 'Duration' }, ...SageUI.EST.map(v => h('option', { value: v }, SageUI.ESTL[v]))); est.value = (s.settings.tasks || {}).defaultMinutes ?? 30;
    const cat = h('select', { 'aria-label': 'Category' }, h('option', { value: '' }, 'Uncategorized'), ...s.categories.map(c => h('option', { value: c.id }, c.name)));
    const course = h('select', { 'aria-label': 'Course' }, h('option', { value: '' }, 'No course'), ...(s.courses || []).filter(c => !c.archived).map(c => h('option', { value: c.id }, c.code ? `${c.code} - ${c.name}` : c.name)));
    const dd = h('input', { type: 'date', 'aria-label': 'Deadline date' }), dt = h('input', { type: 'time', 'aria-label': 'Deadline time' });
    const desc = h('textarea', { rows: 2, placeholder: 'Description (optional)', 'aria-label': 'Description' });
    const msg = h('div', { class: 'mute' });
    const form = h('form', { class: 'card stack', id: 'newtask' }, h('h2', { class: 'sm' }, 'New Task'), f('Title', title),
      h('div', { class: 'fgrid' }, f('Priority', pri), f('Duration', est), f('Category', cat), f('Course', course)),
      h('div', { class: 'fgrid' }, f('Deadline date (optional)', dd), f('Time (optional)', dt)), f('Description', desc), btn('Add Task', null, 'go big', { type: 'submit' }), msg);
    form.onsubmit = e => {
      e.preventDefault();
      const r = SageApp.tasks.add({ title: title.value, tag: +pri.value, est: +est.value, cat: cat.value || null, course: course.value || null, desc: desc.value, deadline: dd.value ? { date: dd.value, time: dt.value || null } : null });
      if (!r.ok) { msg.textContent = r.error; msg.className = 'mute red'; return; }
      SageUI.toast('Task added'); form.reset(); pri.value = (S().settings.tasks || {}).defaultPriority ?? 1; est.value = (S().settings.tasks || {}).defaultMinutes ?? 30; msg.textContent = '';
    };
    el.prepend(form);
  }
  SageUI.registerView({ id: 'add', render: renderAdd });
})();
