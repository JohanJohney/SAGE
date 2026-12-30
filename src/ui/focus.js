/* Focus screen: timer, Just Start, breaks, recovery. The timer itself lives in the main process (it keeps running when the
 * window is minimized); this screen only shows it and sends commands. */
(function () {
  const { h, btn, ico } = SageUI; const S = () => SageUI.read(); const host = () => window.sageHost;
  let snap = null, minimal = false, full = false, pick = { min: 25, stop: false, custom: '', taskId: null, type: 'General Study' }, breakTip = 0;
  const DURS = [15, 25, 30, 45, 50, 60, 90];
  const TIPS = ['Drink some water.', 'Stretch your shoulders and back.', 'Rest your eyes: look at something far away.', 'Take a short walk.', 'Stand up and move around.'];
  const fmt = ms => { ms = Math.max(0, Math.round(ms / 1000)); const hh = Math.floor(ms / 3600), mm = Math.floor(ms % 3600 / 60), ss = ms % 60; const p = n => String(n).padStart(2, '0'); return hh ? `${hh}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`; };
  const hash = s => { let n = 0; for (const c of s) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; };
  const taskOf = a => a && a.taskId ? S().tasks.find(t => t.id === a.taskId) : null;
  const openTasks = () => SageUI.order().filter(t => !t.done);

  async function call(name, arg) { const r = await host().focus[name](arg); if (r && r.ok === false) SageUI.toast(r.error || 'That did not work.'); return r; }
  async function startSession(opts) {
    const t = pick.taskId ? S().tasks.find(x => x.id === pick.taskId) : null;
    // starting work on the first task also begins the planned day, so XP and unlocking behave exactly as they do from the Today page
    if (t && !S().started && openTasks()[0] && openTasks()[0].id === t.id) SageApp.day.start();
    const o = Object.assign({ taskId: t ? t.id : null, taskTitle: t ? t.title : '', courseId: t && t.course || null, cat: t && t.cat || null, type: pick.type }, opts);
    return call('start', o);
  }

  /* ---------------- pieces ---------------- */
  function ring(progress, big, small, extra) {
    const C = 2 * Math.PI * 140, off = progress == null ? 0 : C * (1 - Math.min(1, Math.max(0, progress)));
    const el = h('div', { class: 'ring-timer' }, h('div', { class: 'ripple' }), h('div', { class: 'ripple' }), h('div', { class: 'ripple' }));
    el.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 300 300" aria-hidden="true"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00C5FD"/><stop offset="1" stop-color="#46D1B8"/></linearGradient></defs><circle class="bg" cx="150" cy="150" r="140"/><circle class="fg" cx="150" cy="150" r="140" stroke-dasharray="${C}" stroke-dashoffset="${off}"/></svg>`);
    el.append(h('div', { class: 't' }, h('div', { class: 'big-t', role: 'timer', 'aria-live': 'off' }, big), h('div', { class: 'sm-t' }, small), extra || null));
    return el;
  }
  function chipsRow() {
    const row = h('div', { class: 'durs', role: 'group', 'aria-label': 'Session length' });
    for (const m of DURS) row.append(btn(`${m} min`, () => { pick.min = m; pick.stop = false; pick.custom = ''; paint(); }, '', { 'aria-pressed': String(!pick.stop && !pick.custom && pick.min === m) }));
    const cu = h('input', { type: 'number', min: 1, max: 600, placeholder: 'Custom minutes', value: pick.custom, style: 'width:150px', 'aria-label': 'Custom minutes' });
    cu.onchange = () => { pick.custom = cu.value; pick.stop = false; paint(); };
    row.append(cu, btn('Stopwatch', () => { pick.stop = true; paint(); }, '', { 'aria-pressed': String(pick.stop) }));
    return row;
  }
  /** Break length picker: 5, 10, 15, 20, 30 minutes or any custom number. Starts the break straight away. */
  function breakRow(suggest) {
    const row = h('div', { class: 'stack', style: 'align-items:center;gap:8px' }, h('div', { class: 'mute' }, suggest ? `Suggested: ${suggest.minutes} minutes${suggest.long ? ' (long break)' : ''}` : 'Take a break'));
    const chips = h('div', { class: 'durs', role: 'group', 'aria-label': 'Break length' }, ...[5, 10, 15, 20, 30].map(m => btn(`${m} min break`, () => call('startBreak', { minutes: m }), suggest && suggest.minutes === m ? 'go' : '')));
    const cu = h('input', { type: 'number', min: 1, max: 120, placeholder: 'Custom minutes', 'aria-label': 'Custom break minutes', style: 'width:150px' });
    cu.onkeydown = e => { if (e.key === 'Enter') { const v = Number(cu.value); if (v > 0) call('startBreak', { minutes: v }); } };
    chips.append(cu, btn('Start', () => { const v = Number(cu.value); if (v > 0 && v <= 120) call('startBreak', { minutes: v }); else SageUI.toast('Enter 1 to 120 minutes'); }));
    row.append(chips); return row;
  }
  function subtasks(t) {
    if (!t || !(t.subs || []).length) return null;
    const p = SageTasks.progress(t);
    return h('div', { class: 'card flat' }, h('div', { class: 'row' }, h('h2', { class: 'sm grow' }, 'Steps'), h('span', { class: 'mute' }, `${p.done} of ${p.total}`)),
      h('div', { class: 'sublist' }, ...t.subs.map(sb => h('div', { class: 'subrow' }, h('button', { type: 'button', class: 'cbx' + (sb.done ? ' on' : ''), 'aria-pressed': String(sb.done), 'aria-label': sb.title, onclick: () => { const r = SageApp.tasks.toggleSub(t.id, sb.id); if (r.ok && r.allDone) SageUI.toast('Every step is done. Complete Task when you are ready.'); } }, sb.done ? ico('check') : null), h('span', { class: 'grow', style: sb.done ? 'text-decoration:line-through;color:var(--dis)' : '' }, sb.title)))));
  }
  function notesBox(t) {
    if (!t) return null;
    const ta = h('textarea', { rows: 4, placeholder: 'Notes for this task', 'aria-label': 'Notes' }); ta.value = t.notes || '';
    const st = h('span', { class: 'mute' }, ''); let tm; ta.oninput = () => { st.textContent = 'Saving...'; clearTimeout(tm); tm = setTimeout(() => { const r = SageApp.tasks.update(t.id, { notes: ta.value }, { silent: true }); st.textContent = r.ok ? 'Saved' : r.error; }, 500); };
    return h('details', { class: 'card fold flat' }, h('summary', null, h('span', null, 'Notes'), ico('chev')), h('div', { class: 'inner stack' }, ta, st));
  }
  const taskHeader = (a, t) => h('div', { class: 'stack', style: 'align-items:center;gap:8px' }, h('div', { class: 'focus-task' }, (t && t.title) || a.taskTitle || 'Free focus'),
    t ? h('div', { class: 'meta', style: 'justify-content:center' }, t.course ? h('span', { class: 'pill d-teal' }, (S().courses.find(c => c.id === t.course) || {}).code || 'Course') : null, t.cat ? h('span', { class: 'pill d-neutral' }, (S().categories.find(c => c.id === t.cat) || {}).name || '') : null, h('span', { class: 'pill p' + t.tag }, ico(['bolt', 'star', 'clock', 'dot'][t.tag]), SageUI.TAGS[t.tag]), h('span', null, SageUI.ESTL[t.est] + ' estimated')) : null);

  /* ---------------- states ---------------- */
  function viewRecovery() {
    const r = snap.recovery;
    return h('div', { class: 'card stack', style: 'max-width:640px;margin:auto' }, h('h2', null, 'A Session Was Interrupted'),
      h('p', null, `S.A.G.E. closed while a ${r.kind === 'break' ? 'break' : 'focus session'}${r.taskTitle ? ` on "${r.taskTitle}"` : ''} was running. ${fmt(r.countedMs)} had been recorded before it stopped.`),
      h('p', { class: 'mute' }, 'Time while the app was closed is never counted. What would you like to do?'),
      h('div', { class: 'ctrls' }, btn('Keep The Recorded Time', () => call('resolve', 'keep'), 'go'), btn('Resume The Session', () => call('resolve', 'resume')), btn('Discard It', () => call('resolve', 'discard'), 'dng')));
  }
  function viewIdle() {
    const list = openTasks(); if (!pick.taskId || !list.some(t => t.id === pick.taskId)) pick.taskId = list[0] ? list[0].id : null;
    const sel = h('select', { 'aria-label': 'Task to focus on' }, h('option', { value: '' }, 'No task (free focus)'), ...list.map(t => h('option', { value: t.id }, t.title))); sel.value = pick.taskId || '';
    sel.onchange = () => { pick.taskId = sel.value || null; };
    const type = h('select', { 'aria-label': 'Session type' }, ...SageApp.sessions.types.map(x => h('option', { value: x }, x))); type.value = pick.type; type.onchange = () => { pick.type = type.value; };
    const minutes = () => (pick.custom ? Number(pick.custom) : pick.min);
    const first = list[0], notStarted = !S().started;
    const note = notStarted && pick.taskId && first && first.id === pick.taskId ? h('p', { class: 'mute' }, 'Your day has not started. Starting this task also starts your day, exactly like Start My Day.') : null;
    const today = SageApp.stats.focus('today');
    return h('div', { class: 'focus-wrap' },
      h('div', { class: 'card stack', style: 'width:min(720px,100%);text-align:left' }, h('h2', null, 'Start Focusing'),
        h('div', { class: 'fgrid' }, h('div', { class: 'field' }, h('label', null, 'Task'), sel), h('div', { class: 'field' }, h('label', null, 'Session type'), type)),
        chipsRow(), note,
        h('div', { class: 'ctrls' }, btn('Start Focus', () => { const m = minutes(); if (!pick.stop && !(m > 0)) return SageUI.toast('Enter a number of minutes.'); startSession(pick.stop ? { stopwatch: true } : { minutes: m }); }, 'pri'),
          btn('Just Start (5 min)', () => startSession({ justStart: true }), 'pri alt', { title: 'Commit to only five minutes. Stop whenever you like, with no penalty.' })),
        h('p', { class: 'focus-msg', style: 'text-align:center;margin:0' }, 'Just five minutes. That is all you need to begin.')),
      h('div', { class: 'card flat', style: 'width:min(720px,100%)' }, breakRow(null)),
      h('div', { class: 'stats', style: 'width:min(720px,100%)' }, tile('Focused Today', `${today.totalMin} min`), tile('Sessions Today', today.sessions), tile('Just Start Today', today.justStart)));
  }
  const tile = (l, v) => h('div', { class: 'card stat flat' }, h('div', { class: 'lab' }, l), h('div', { class: 'num' }, String(v)));
  function viewRunning(a) {
    const t = taskOf(a); const stop = a.plannedMs == null; const paused = a.status === 'paused';
    const big = stop ? fmt(a.elapsedMs) : fmt(a.remainingMs); const prog = stop ? null : a.elapsedMs / a.plannedMs;
    const small = paused ? 'Paused' : stop ? 'Stopwatch' : a.flavor === 'justStart' ? 'Just Start' : `of ${Math.round(a.plannedMs / 60000)} min`;
    const msg = a.flavor === 'justStart' ? SageFocus.JUST_START_LINES[hash(a.id) % SageFocus.JUST_START_LINES.length] : '';
    return h('div', { class: 'focus-wrap' + (minimal ? ' minimal' : '') }, taskHeader(a, t), msg ? h('div', { class: 'focus-msg' }, msg) : null, ring(prog, big, small),
      h('div', { class: 'ctrls' }, paused ? btn('Resume', () => call('resume'), 'pri') : btn('Pause', () => call('pause'), 'pri alt'),
        t ? btn('Complete Task', async () => { await call('end', { completed: true }); if (!__sageBridge.completeTask(t.id)) SageUI.toast(S().started ? 'Finish the tasks above first' : 'Start your day first'); }, 'go') : null,
        btn('End Session', () => call('end', {}), 'dng')),
      h('div', { class: 'ctrls' }, btn(minimal ? 'Show Details' : 'Minimal', () => { minimal = !minimal; paint(); }, 'ghost'), btn(full ? 'Exit Fullscreen' : 'Fullscreen', toggleFull, 'ghost'), btn('Exit Focus Mode', () => SageUI.go('today'), 'ghost')),
      h('div', { class: 'extras stack' }, subtasks(t), notesBox(t)));
  }
  function viewFinished(a) {
    const t = taskOf(a); const js = a.flavor === 'justStart';
    const sug = a.suggestion; const done = h('div', { class: 'ctrls' });
    if (js) done.append(btn('Continue 15 min', () => call('continueJustStart', { minutes: 15 }), 'go'), btn('Continue 25 min', () => call('continueJustStart', { minutes: 25 }), 'go'), btn('Continue 45 min', () => call('continueJustStart', { minutes: 45 }), 'go'), btn('Continue With A Stopwatch', () => call('continueJustStart', { stopwatch: true })));
    else done.append(btn('Another Session', () => { call('dismiss'); }, 'go'));
    if (t) done.append(btn('Finish Task', async () => { await call('dismiss'); if (!__sageBridge.completeTask(t.id)) SageUI.toast(S().started ? 'Finish the tasks above first' : 'Start your day first'); }));
    done.append(btn(js ? 'End Session' : 'Done', () => call('dismiss'), 'ghost'));
    return h('div', { class: 'focus-wrap' }, taskHeader(a, t), ring(1, js ? '5:00' : fmt(a.plannedMs), 'Complete'), h('div', { class: 'focus-msg' }, js ? "You've already started. Keep the momentum going?" : 'Session complete. Nicely done.'), done, breakRow(sug),
      sug ? h('p', { class: 'mute' }, sug.long ? 'You have finished a full cycle. A longer break is suggested.' : 'A short break helps the next session.') : null);
  }
  function viewBreak(a) {
    const over = a.overdueMs > 0; const next = openTasks()[0];
    const big = over ? '+' + fmt(a.overdueMs) : fmt(a.remainingMs ?? Math.max(0, a.plannedMs + a.extendedMs - a.elapsedMs));
    const prog = a.plannedMs ? Math.min(1, a.elapsedMs / (a.plannedMs + a.extendedMs)) : 1;
    return h('div', { class: 'focus-wrap' }, h('h2', { style: 'color:var(--acc)' }, over ? 'Your Break Is Over' : 'Break Time'),
      ring(prog, big, over ? 'Over by' : 'Remaining'), h('div', { class: 'focus-msg' }, over ? 'Ready to get back to it?' : TIPS[breakTip % TIPS.length]),
      next ? h('p', { class: 'mute' }, 'Next up: ' + next.title) : null,
      h('div', { class: 'ctrls' }, btn('Return To Focus', () => call('returnToFocus', { minutes: S().settings.focus.defaultMinutes || 25 }), 'pri'), btn('Extend Break (+5 min)', () => call('extendBreak', 5)), btn('End Break', () => call('end', {}), 'dng')));
  }
  function toggleFull() { full = !full; document.body.classList.toggle('focus-full', full); host().window.setFullscreen(full); paint(); }

  /* ---------------- paint ---------------- */
  let el = null;
  function paint() {
    el = el || document.getElementById('v-focus'); if (!el || el.hidden) return;
    const keep = document.activeElement && el.contains(document.activeElement) && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');
    if (keep && snap && snap.active && snap.active.status === 'running') { updateTimerOnly(); return; }            // never rebuild under a typing cursor
    const a = snap && snap.active; let body;
    if (!snap) body = h('div', { class: 'empty' }, 'Loading...');
    else if (snap.recovery) body = viewRecovery();
    else if (!a || a.status === 'ended') body = viewIdle();
    else if (a.kind === 'break') body = viewBreak(a);
    else if (a.status === 'finished') body = viewFinished(a);
    else body = viewRunning(a);
    el.replaceChildren(h('div', { class: 'pagehead' }, h('div', null, h('h1', null, 'Focus'), h('div', { class: 'mute' }, 'One thing at a time. The timer keeps running even if you minimize the app.'))), body);
  }
  function updateTimerOnly() { const a = snap.active, t = el.querySelector('.big-t'); if (!t || !a) return; t.textContent = a.plannedMs == null ? fmt(a.elapsedMs) : fmt(a.remainingMs); const fg = el.querySelector('.fg'); if (fg && a.plannedMs) fg.setAttribute('stroke-dashoffset', 2 * Math.PI * 140 * (1 - Math.min(1, a.elapsedMs / a.plannedMs))); }
  function onState(s) {
    const prev = snap && snap.active && snap.active.id; snap = s; const a = s.active; const live = !!(a && (a.status === 'running' || a.status === 'paused'));
    document.body.classList.toggle('in-focus', !!(a && a.kind === 'focus' && live)); SageUI.setLive('focus', live);
    if (a && a.kind === 'break' && a.id !== prev) breakTip = Math.floor(Math.random() * TIPS.length);
    if (!live && full) { full = false; document.body.classList.remove('focus-full'); host().window.setFullscreen(false); }
    if (SageUI.view() === 'focus') paint();
  }
  SageUI.registerView({ id: 'focus', label: 'Focus', icon: 'target', group: 'Daily', order: 2, render: e => { el = e; paint(); } });
  SageUI.focusState = () => snap;
  if (host() && host().focus) { host().focus.onState(onState); host().focus.get().then(onState).catch(() => {}); }
})();
