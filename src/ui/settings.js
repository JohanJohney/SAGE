/* Settings, organised into sections. Every control here is wired to real behaviour (no placeholder switches). */
(function () {
  const { h, btn, ico, modal, field, fmtMin, seg } = SageUI; const S = () => SageUI.read(); const host = () => window.sageHost;
  const TABS = [['general', 'General'], ['appearance', 'Appearance'], ['focus', 'Focus'], ['notifications', 'Notifications'], ['gamification', 'Gamification'], ['academics', 'Academics'], ['tasks', 'Tasks'], ['widget', 'Widget'], ['data', 'Data & Backups'], ['about', 'About']];
  let tab = 'general', root = null;
  const cfg = () => S().settings || {}; const set = patch => SageApp.settings.set(patch);
  const row = (what, desc, ...ctl) => h('div', { class: 'setting' }, h('div', { class: 'what' }, h('b', null, what), desc ? h('span', null, desc) : null), h('div', { class: 'ctl' }, ...ctl));
  const toggle = (checked, onchange, label) => h('label', { class: 'switch' }, Object.assign(h('input', { type: 'checkbox', 'aria-label': label }), { checked: !!checked, onchange: e => onchange(e.target.checked) }), h('i'));
  const select = (value, opts, onchange, label) => { const e = h('select', { 'aria-label': label }, ...opts.map(([v, l]) => h('option', { value: v }, l))); e.value = String(value); e.onchange = () => onchange(e.value); return e; };
  const num = (value, onchange, { min = 1, max = 999, label, step = 1 } = {}) => { const e = h('input', { type: 'number', min, max, step, value, 'aria-label': label, style: 'width:100px' }); e.onchange = () => { const v = Number(e.value); if (Number.isFinite(v) && v >= min && v <= max) onchange(v); else { e.value = value; SageUI.toast(`Enter a number from ${min} to ${max}`); } }; return e; };
  const card = (title, ...kids) => h('div', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, title)), ...kids);
  const sizeOf = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

  /* ---------------- sections ---------------- */
  function general() {
    const box = h('div', { class: 'stack' });
    const name = h('input', { type: 'text', value: SageUI.nm(), maxlength: 30, 'aria-label': 'Display name', style: 'width:200px' }); name.onchange = () => { SageUI.mutate(s => { s.name = name.value.trim(); }); };
    const g = cfg().general || {};
    const startup = h('div', null, h('div', { class: 'mute' }, 'Loading...'));
    host().startup.get().then(({ conf, status }) => {
      const apply = async patch => { const r = await host().startup.set(patch); if (!r.ok) SageUI.toast(r.error || 'Windows would not allow that.'); render(root); };
      startup.replaceChildren(row('Launch S.A.G.E. when Windows starts', status.simulated ? 'Takes effect in the installed or portable app.' : status.ok ? (conf.launch ? 'Registered with Windows.' : 'Off.') : 'Windows reports: ' + status.state, toggle(conf.launch, v => apply({ launch: v }), 'Launch at Windows startup')),
        row('Start minimized to the tray', 'Only when Windows starts it. Reminders and the timer keep working.', toggle(conf.minimized, v => apply({ minimized: v }), 'Start minimized')),
        row('Show the floating widget at startup', null, toggle(conf.showWidget, v => apply({ showWidget: v }), 'Show widget at startup')),
        row('Use the desktop widget at startup', 'Behind your windows instead of floating on top.', toggle(conf.desktopMode, v => apply({ desktopMode: v }), 'Desktop widget at startup')));
    });
    box.append(card('General', row('Display name', 'Shown in your welcome message.', name),
      row('Date format', 'How dates are written in lists.', select(g.dateFormat || 'long', [['long', 'Mon, Dec 28'], ['short', '12/28/26']], v => set({ general: { dateFormat: v } }), 'Date format')),
      row('Morning reminder time', 'When the first coach reminder of the day is sent.', (() => { const t = h('input', { type: 'time', value: S().nudge || '08:00', 'aria-label': 'Morning reminder time', style: 'width:140px' }); t.onchange = () => SageUI.mutate(s => { s.nudge = t.value || '08:00'; }); return t; })())),
      card('Windows Startup', startup));
    return box;
  }
  function appearance() {
    const p = SageAppearance.normalize(cfg().appearance); const box = h('div', { class: 'stack' });
    const save = patch => { const n = SageAppearance.set(Object.assign({}, SageAppearance.current() || p, patch)); SageApp.settings.set({ appearance: n }); return n; };
    const live = patch => { SageAppearance.apply(Object.assign({}, SageAppearance.current() || p, patch)); };   // preview while dragging
    const slider = (key, label, min, max, unit, step = 1) => { const v = h('span', { class: 'mute', style: 'min-width:54px;text-align:right' }, p[key] + unit); const e = h('input', { type: 'range', min, max, step, value: p[key], 'aria-label': label, style: 'width:200px' });
      e.oninput = () => { v.textContent = e.value + unit; live({ [key]: +e.value, preset: 'Custom' }); }; e.onchange = () => save({ [key]: +e.value, preset: 'Custom' }); return [e, v]; };
    const acc = (key, label, desc) => row(label, desc, toggle(p[key], v => save({ [key]: v }), label));
    box.append(
      card('Theme', row('Appearance', 'Light, dark, or match Windows.', seg([['light', 'Light'], ['dark', 'Dark'], ['system', 'Follow System']], p.theme, v => { save({ theme: v }); render(root); }))),
      card('Glass', row('Preset', 'Starting points for the settings below.', select(p.preset, [...Object.keys(SageAppearance.PRESETS), ...(SageAppearance.PRESETS[p.preset] ? [] : ['Custom'])].map(x => [x, x]), v => { if (SageAppearance.PRESETS[v]) { const n = save({ ...SageAppearance.PRESETS[v], preset: v }); render(root); } }, 'Glass preset')),
        row('Glass opacity', 'How see-through the panels are. Text always stays fully opaque.', ...slider('glassOpacity', 'Glass opacity', 10, 100, '%')),
        row('Background blur', 'Frosted-glass blur behind panels.', ...slider('blur', 'Background blur', 0, 40, ' px')),
        row('Card border', 'How visible the edges of cards are.', ...slider('border', 'Card border visibility', 0, 100, '%')),
        row('Background brightness', 'Dim or brighten the pond picture.', ...slider('brightness', 'Background brightness', 50, 120, '%')),
        row('Shadow strength', null, select(p.shadow, [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], v => save({ shadow: v, preset: 'Custom' }), 'Shadow strength')),
        h('div', { class: 'card flat', style: 'margin-top:12px' }, h('b', { style: 'color:var(--h)' }, 'Live preview'), h('div', { class: 'mute' }, 'This panel updates as you change the settings above.'))),
      card('Text Size', row('Interface size', 'Scales everything together so nothing is cut off.', select(p.textScale, [[0.9, 'Small (90%)'], [1, 'Default (100%)'], [1.1, 'Medium (110%)'], [1.25, 'Large (125%)'], [1.5, 'Extra Large (150%)']], v => save({ textScale: +v }), 'Text size')),
        row('Custom size', null, ...slider('textScale', 'Custom text size', 0.9, 1.5, 'x', 0.05))),
      card('Accessibility', acc('reduceMotion', 'Reduce animations', 'Stops ripples and drifting particles. Windows\' own setting is also respected.'), acc('noConfetti', 'Turn off confetti', null), acc('highContrast', 'High contrast', 'Stronger text and borders.'), acc('noSound', 'Turn off sound effects', 'Silences reminder and timer notification sounds.'), acc('largeControls', 'Larger controls', 'Bigger buttons and fields.')),
      h('div', { class: 'row', style: 'justify-content:flex-end' }, btn('Reset Appearance', async () => { if (await SageUI.confirm('Reset Appearance?', 'Theme, glass, text size and accessibility options return to their defaults.', [{ label: 'Reset', value: true, cls: 'go' }])) { const n = SageAppearance.set(SageAppearance.DEFAULTS); SageApp.settings.set({ appearance: n }); render(root); } })));
    return box;
  }
  function focus() {
    const f = cfg().focus || {}, r = cfg().reminders || {}, q = r.quietHours || {};
    const m = (key, label, desc, opts) => row(label, desc, select(f[key], opts, v => set({ focus: { [key]: +v } }), label));
    const mins = [5, 10, 15, 20, 25, 30, 45, 50, 60, 90].map(x => [x, x + ' min']);
    const iv = (r.intervalsMin || [2, 5, 10]); const ivs = h('input', { type: 'text', value: iv.join(', '), 'aria-label': 'Reminder minutes', style: 'width:130px' });
    ivs.onchange = () => { const a = ivs.value.split(/[,\s]+/).map(Number).filter(n => n > 0 && n <= 120).slice(0, 3); if (a.length) set({ reminders: { intervalsMin: a } }); else { ivs.value = iv.join(', '); SageUI.toast('Enter up to three numbers of minutes'); } };
    const qf = h('input', { type: 'time', value: q.from || '22:00', 'aria-label': 'Quiet hours start', style: 'width:130px' }), qt = h('input', { type: 'time', value: q.to || '07:00', 'aria-label': 'Quiet hours end', style: 'width:130px' });
    qf.onchange = () => set({ reminders: { quietHours: { from: qf.value } } }); qt.onchange = () => set({ reminders: { quietHours: { to: qt.value } } });
    return h('div', { class: 'stack' }, card('Timer', m('defaultMinutes', 'Default session length', null, [15, 25, 30, 45, 50, 60, 90].map(x => [x, x + ' min'])), m('shortBreak', 'Short break', null, mins), m('longBreak', 'Long break', 'After a full cycle of sessions.', mins),
      row('Sessions before a long break', null, select(f.sessionsBeforeLong || 4, [2, 3, 4, 5, 6].map(x => [x, String(x)]), v => set({ focus: { sessionsBeforeLong: +v } }), 'Sessions before long break')),
      row('Suggest breaks', 'Offer a break when a session ends.', toggle(f.suggestBreaks !== false, v => set({ focus: { suggestBreaks: v } }), 'Suggest breaks')), row('Timer sounds', 'Play the system sound with timer notifications.', toggle(f.sound !== false, v => set({ focus: { sound: v } }), 'Timer sounds'))),
      card('Break Reminders', row('Follow-up reminders', 'Gentle nudges when a break runs long. They stop after the last one.', toggle(r.breakFollowUps !== false, v => set({ reminders: { breakFollowUps: v } }), 'Break follow-ups')),
        row('Follow-up times', 'Minutes after the break ends (up to three).', ivs), row('Quiet hours', 'No reminders in this window.', toggle(q.on, v => set({ reminders: { quietHours: { on: v } } }), 'Quiet hours'), qf, h('span', null, 'to'), qt)));
  }
  function notifications() {
    const n = cfg().notifications || {}, r = cfg().reminders || {}, d = r.deadline || {}, offs = d.offsets || ['7d', '3d', '24h', '1h'];
    const slot = (k, l, desc) => row(l, desc, toggle(n[k] !== false, v => set({ notifications: { [k]: v } }), l));
    const off = (o, l) => h('label', { class: 'row', style: 'cursor:pointer' }, Object.assign(h('input', { type: 'checkbox', style: 'width:auto;min-height:0' }), { checked: offs.includes(o), onchange: e => set({ reminders: { deadline: { offsets: e.target.checked ? [...new Set([...offs, o])] : offs.filter(x => x !== o) } } }) }), h('span', null, l));
    return h('div', { class: 'stack' }, card('Coach Reminders', slot('morning', 'Morning reminder', 'Your top three for the day.'), slot('midday', 'Midday reminder', 'Around 12:30.'), slot('evening', 'Evening reminder', 'Around 7 PM, before tasks roll over.')),
      card('Deadline Reminders', row('Remind me before deadlines', 'Sent once per step, never repeated.', toggle(d.on, v => set({ reminders: { deadline: { on: v } } }), 'Deadline reminders')),
        h('div', { class: 'row wrap', style: 'padding:10px 0' }, off('7d', '7 days'), off('3d', '3 days'), off('24h', '24 hours'), off('1h', '1 hour'))),
      card('Other', slot('achievements', 'Achievement notifications', 'Pop-ups when you unlock one. Achievements are still earned when this is off.'), h('div', { class: 'mute' }, 'Break reminders and quiet hours are in the Focus section.')));
  }
  function gamification() {
    const g = cfg().gamification || {}, qs = cfg().quotes || {}, p = SageAppearance.normalize(cfg().appearance);
    const favs = SageApp.quotes.favorites();
    const cats = h('div', { class: 'row wrap' }, ...SageApp.quotes.themes.map(t => h('label', { class: 'row', style: 'cursor:pointer' }, Object.assign(h('input', { type: 'checkbox', style: 'width:auto;min-height:0' }), { checked: !(qs.categories || []).length || qs.categories.includes(t), onchange: e => { const cur = (qs.categories || []).length ? qs.categories : SageApp.quotes.themes; const next = e.target.checked ? [...new Set([...cur, t])] : cur.filter(x => x !== t); set({ quotes: { categories: next.length === SageApp.quotes.themes.length ? [] : next } }); } }), h('span', null, t))));
    return h('div', { class: 'stack' }, card('Rewards', row('Show daily quests on Today', null, toggle(g.showQuests !== false, v => set({ gamification: { showQuests: v } }), 'Show quests')), row('Achievement celebrations', 'A small ripple card when you unlock one.', toggle(g.celebrations !== false, v => set({ gamification: { celebrations: v } }), 'Celebrations')),
      row('Personal record celebrations', null, toggle(g.recordCelebrations !== false, v => set({ gamification: { recordCelebrations: v } }), 'Record celebrations')), row('Confetti', null, toggle(!p.noConfetti, v => { const n = SageAppearance.set({ ...p, noConfetti: !v }); set({ appearance: n }); }, 'Confetti'))),
      card('Motivational Quotes', row('Show a daily quote on Today', null, toggle(qs.on !== false, v => set({ quotes: { on: v } }), 'Show quotes')), h('div', { class: 'field', style: 'padding:10px 0' }, h('label', null, 'Themes to include'), cats),
        h('div', null, h('h2', { class: 'sm' }, `Saved Quotes (${favs.length})`), favs.length ? h('div', null, ...favs.map(q => h('div', { class: 'row', style: 'padding:8px 0;border-top:1px solid var(--line)' }, h('span', { class: 'grow', style: 'text-transform:none' }, q.text), btn('Remove', () => { SageApp.quotes.favorite(q.id); render(root); }, 'lnk')))) : h('div', { class: 'mute' }, 'Tap the heart on a quote to save it here.'))));
  }
  function academics() {
    const a = cfg().academics || {}, cur = SageApp.semesters.current();
    return h('div', { class: 'stack' }, card('Semester', cur ? h('div', { class: 'stack' }, h('div', { class: 'kv' }, h('span', null, 'Active semester'), h('b', null, cur.semester.name)), h('div', { class: 'kv' }, h('span', null, 'Dates'), h('span', null, `${cur.semester.start} to ${cur.semester.end}`)), cur.semester.finalsStart ? h('div', { class: 'kv' }, h('span', null, 'Finals'), h('span', null, `${cur.semester.finalsStart} to ${cur.semester.finalsEnd}`)) : null) : h('div', { class: 'mute' }, 'No semester yet.'), h('div', { class: 'row wrap', style: 'margin-top:10px' }, btn('Manage Semesters & Courses', () => SageUI.go('courses'), 'go'))),
      card('Display', row('Semester countdown on Today', null, toggle(a.showSemesterCard !== false, v => set({ academics: { showSemesterCard: v } }), 'Semester card')), row('Upcoming deadlines on Today', null, toggle(a.showDeadlinesToday !== false, v => set({ academics: { showDeadlinesToday: v } }), 'Deadlines on Today'))),
      card('Study Goals', h('div', { class: 'mute' }, 'Set a weekly study goal on each course in the Courses page. Progress shows on the course card.')));
  }
  function tasks() {
    const t = cfg().tasks || {}; const s = S();
    const list = h('div', null, ...s.categories.map(c => { const nm = h('input', { type: 'text', value: c.name, maxlength: 40, 'aria-label': 'Category name' }); nm.onchange = () => { const r = SageApp.categories.rename(c.id, nm.value); if (!r.ok) { SageUI.toast(r.error); nm.value = c.name; } };
      const col = h('input', { type: 'color', value: c.color || '#46d1b8', 'aria-label': 'Colour', style: 'width:46px;padding:2px' }); col.onchange = () => SageApp.categories.recolor(c.id, col.value);
      return h('div', { class: 'row', style: 'padding:6px 0;border-top:1px solid var(--line)' }, col, nm, btn('Delete', async () => { if (await SageUI.confirm('Delete This Category?', `Tasks in "${c.name}" are kept and become Uncategorized.`, [{ label: 'Delete', value: true, cls: 'dng' }])) { SageApp.categories.remove(c.id); render(root); } }, 'lnk dng')); }));
    const nn = h('input', { type: 'text', placeholder: 'New category', maxlength: 40, 'aria-label': 'New category name' }); const add = () => { const r = SageApp.categories.add(nn.value, {}); if (!r.ok) return SageUI.toast(r.error); render(root); };
    nn.onkeydown = e => { if (e.key === 'Enter') add(); };
    return h('div', { class: 'stack' }, card('Defaults For New Tasks', row('Default duration', null, select(t.defaultMinutes ?? 30, SageUI.EST.map(v => [v, SageUI.ESTL[v]]), v => set({ tasks: { defaultMinutes: +v } }), 'Default duration')), row('Default priority', null, select(t.defaultPriority ?? 1, SageUI.TAGS.map((l, i) => [i, l]), v => set({ tasks: { defaultPriority: +v } }), 'Default priority'))),
      card('Categories', list, h('div', { class: 'row', style: 'margin-top:10px' }, nn, btn('Add', add, 'go'))));
  }
  function widget() {
    const p = SageAppearance.normalize(cfg().appearance); const box = h('div', { class: 'stack' }); const body = h('div', null, h('div', { class: 'mute' }, 'Loading...'));
    host().widget.get().then(w => { body.replaceChildren(row('Show the widget', 'Also Ctrl+Alt+W, or the tray icon.', toggle(w.visible, async v => { await host().widget.setVisible(v); render(root); }, 'Show widget')),
      row('Widget mode', 'Floating on top of your windows, or pinned behind them on the desktop.', seg([['island', 'Dynamic Island'], ['desk', 'Desktop Widget']], w.mode, async v => { await host().widget.setMode(v); render(root); })),
      row('Widget opacity', 'Independent of the main window.', (() => { const e = h('input', { type: 'range', min: 30, max: 100, value: p.widgetOpacity, 'aria-label': 'Widget opacity', style: 'width:200px' }); e.onchange = () => { const n = SageAppearance.set({ ...SageAppearance.current(), widgetOpacity: +e.value }); set({ appearance: n }); }; return e; })()),
      h('div', { class: 'mute', style: 'padding-top:8px' }, 'Whether the widget opens when Windows starts is in General.')); });
    box.append(card('Floating Widget', body)); return box;
  }
  function data() {
    const box = h('div', { class: 'stack' }); const status = h('div', { class: 'mute' }, 'Loading backups...'); const list = h('div', null);
    const back = card('Backups', status, list);
    async function paintBackups() {
      const b = await host().backups.list(); const last = b.last;
      status.replaceChildren(h('div', { class: 'kv' }, h('span', null, 'Last successful backup'), h('b', null, last ? new Date(last.createdAt).toLocaleString() : 'None yet')), h('div', { class: 'kv' }, h('span', null, 'Location'), h('span', { style: 'text-transform:none;word-break:break-all;text-align:right' }, b.dir + (b.isDefault ? ' (default)' : ''))),
        h('div', { class: 'row wrap', style: 'margin:12px 0' }, btn('Back Up Now', async () => { const r = await host().backups.create(); SageUI.toast(r.ok ? 'Backup created' : r.error); paintBackups(); }, 'go'), btn('Open Backup Folder', () => host().backups.openFolder()), btn('Change Location', async () => { const r = await host().backups.chooseFolder(); if (r.ok) paintBackups(); else if (r.error) SageUI.toast(r.error); }), b.isDefault ? null : btn('Use Default Location', async () => { await host().backups.resetFolder(); paintBackups(); })),
        row('Automatic daily backup', 'Made once a day while the app runs, or on the next launch.', toggle(b.config.auto, async v => { await host().backups.setConfig({ ...b.config, auto: v }); }, 'Automatic backups')),
        row('Keep daily / weekly / monthly', 'Manual backups are never removed automatically.', num(b.config.keepDaily, v => host().backups.setConfig({ ...b.config, keepDaily: v }), { label: 'Daily backups to keep', min: 1, max: 60 }), num(b.config.keepWeekly, v => host().backups.setConfig({ ...b.config, keepWeekly: v }), { label: 'Weekly backups to keep', min: 1, max: 52 }), num(b.config.keepMonthly, v => host().backups.setConfig({ ...b.config, keepMonthly: v }), { label: 'Monthly backups to keep', min: 1, max: 36 })));
      const TYPE = { daily: 'Automatic', manual: 'Manual', 'pre-migration': 'Before upgrade', 'pre-import': 'Before import', 'pre-restore': 'Before restore', 'pre-delete': 'Before delete', 'pre-reset': 'Before start over' };
      list.replaceChildren(h('h2', { class: 'sm' }, `Restore Points (${b.items.length})`), b.items.length ? h('div', null, ...b.items.slice(0, 30).map(i => h('div', { class: 'row wrap', style: 'padding:8px 0;border-top:1px solid var(--line)' },
        h('div', { class: 'grow' }, h('b', { style: 'color:var(--h)' }, i.invalid ? 'Damaged file' : new Date(i.createdAt).toLocaleString()), h('div', { class: 'mute' }, `${TYPE[i.type] || i.type} · ${sizeOf(i.size)}${i.counts ? ` · ${i.counts.tasks} tasks, ${i.counts.habits} habits` : ''}`)),
        i.invalid ? null : btn('Restore', async () => { const ok = await SageUI.confirm('Restore This Backup?', 'Your current data is backed up first, then replaced by this restore point. The app reloads.', [{ label: 'Restore', value: true, cls: 'go' }]); if (ok) { const r = await host().backups.restore(i.id); if (!r.ok) SageUI.toast(r.error); } }, 'lnk'),
        btn('Delete', async () => { if (await SageUI.confirm('Delete This Backup?', 'This backup file will be permanently removed.', [{ label: 'Delete', value: true, cls: 'dng' }])) { await host().backups.remove(i.id); paintBackups(); } }, 'lnk dng')))) : h('div', { class: 'mute' }, 'No backups yet.'));
    }
    paintBackups();
    const exp = card('Export', h('div', { class: 'row wrap' }, ...[['json', 'Everything (JSON)'], ['tasks', 'Tasks (CSV)'], ['habits', 'Habits (CSV)'], ['sessions', 'Study Sessions (CSV)'], ['stats', 'Statistics (CSV)']].map(([k, l]) => btn(l, async () => { const r = await host().export.save(k); if (r.ok) SageUI.toast('Saved'); else if (!r.canceled) SageUI.toast(r.error); }))));
    const aex = h('div', null, h('div', { class: 'mute' }, 'Loading...')); host().export.getConfig().then(c => {
      const fmts = [['json', 'JSON'], ['tasks', 'Tasks'], ['habits', 'Habits'], ['sessions', 'Sessions'], ['stats', 'Stats']];
      aex.replaceChildren(row('Automatic exports', 'Off by default.', select(c.frequency, [['off', 'Off'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']], async v => { await host().export.setConfig({ frequency: v, formats: c.formats }); }, 'Export frequency')),
        row('What to export', null, ...fmts.map(([k, l]) => h('label', { class: 'row', style: 'cursor:pointer' }, Object.assign(h('input', { type: 'checkbox', style: 'width:auto;min-height:0' }), { checked: c.formats.includes(k), onchange: async e => { const next = e.target.checked ? [...new Set([...c.formats, k])] : c.formats.filter(x => x !== k); c.formats = next; await host().export.setConfig({ frequency: c.frequency, formats: next }); } }), h('span', null, l)))),
        row('Export folder', c.dirResolved, btn('Choose Folder', async () => { const r = await host().export.chooseFolder(); if (r.ok) render(root); }), btn('Run Now', async () => { const r = await host().export.runNow(); SageUI.toast(r.ok ? 'Exported' : r.error); }))); });
    const imp = card('Import', h('div', { class: 'mute' }, 'Bring in a S.A.G.E. export or backup file. You see a preview first, and your current data is backed up before anything changes.'), h('div', { class: 'row wrap', style: 'margin-top:10px' }, btn('Choose A File...', importFlow, 'go')));
    const hid = card('Hidden History', hiddenList());
    box.append(back, exp, card('Automatic Exports', aex), imp, hid); return box;
  }
  function hiddenList() {
    const hidden = SageApp.history.hidden(); if (!hidden.length) return h('div', { class: 'mute' }, 'Nothing is hidden. Records you remove from History (without deleting) can be restored here.');
    return h('div', null, ...hidden.map(r => h('div', { class: 'row', style: 'padding:8px 0;border-top:1px solid var(--line)' }, h('div', { class: 'grow' }, r.title, h('div', { class: 'mute' }, r.date)), btn('Restore', () => { SageApp.history.restore(r.key); render(root); }, 'lnk'))));
  }
  async function importFlow() {
    const p = await host().import.pick(); if (p.canceled) return; if (!p.ok) return SageUI.toast(p.error);
    modal('Import Preview', (body, close) => {
      const m = p.merge, rep = p.replace; const res = {}; const cur = S();
      body.append(h('div', { class: 'card flat stack' }, h('div', { class: 'kv' }, h('span', null, 'File'), h('span', null, p.meta.format === 'sage-backup' ? 'Backup' : 'Export')), h('div', { class: 'kv' }, h('span', null, 'Created'), h('span', null, p.meta.exportedAt ? new Date(p.meta.exportedAt).toLocaleString() : 'Unknown')),
        h('div', { class: 'kv' }, h('span', null, 'Contains'), h('span', null, `${p.incoming.tasks} tasks, ${p.incoming.habits} habits, ${p.incoming.exams} exams, ${p.incoming.history} history days`))),
        h('div', { class: 'card flat stack' }, h('h2', { class: 'sm' }, 'Merge (keeps your XP and rewards)'), h('div', { class: 'mute' }, `${m.totals.add} records would be added, ${m.totals.update} merged, ${m.totals.skip} already present, ${m.totals.conflict} conflicts (your version is kept unless you choose otherwise).`),
          ...m.conflicts.slice(0, 8).map(c => h('label', { class: 'row', style: 'cursor:pointer' }, Object.assign(h('input', { type: 'checkbox', style: 'width:auto;min-height:0' }), { onchange: e => { if (e.target.checked) res[c.id] = 'useImported'; else delete res[c.id]; } }), h('span', null, `Use the file's version of "${c.label}"`))),
          btn('Merge', async () => { const r = await host().import.apply('merge', res); if (!r.ok) SageUI.toast(r.error); else close(); }, 'go')),
        h('div', { class: 'card flat stack' }, h('h2', { class: 'sm' }, 'Replace Everything'), h('div', { class: 'mute' }, `Your data becomes the file's. XP: ${cur.xp.toLocaleString()} now, ${rep.replaceSummary.incomingXp.toLocaleString()} after.`),
          btn('Replace My Data', async () => { if (await SageUI.confirm('Replace All Data?', 'Everything is replaced by the file. A backup of your current data is made first.', [{ label: 'Replace', value: true, cls: 'dng' }])) { const r = await host().import.apply('replace', {}); if (!r.ok) SageUI.toast(r.error); else close(); } }, 'dng')),
        h('div', { class: 'row', style: 'justify-content:flex-end' }, btn('Cancel', close)));
    }, { wide: true });
  }
  async function about() {
    const box = h('div', { class: 'stack' }); const info = await host().about(); const s = S(); const rec = SageApp.stats.reconcile(); const first = (s.migrations || [])[0];
    const diag = { version: info.version, electron: info.electron, platform: info.platform, schema: s.v, tasks: s.tasks.length, habits: s.habits.length, sessions: (s.sessions || []).length, ledgerEntries: (s.ledger || []).length, xpReconciles: rec.ok, achievements: Object.keys(s.achievements || {}).length, migrations: (s.migrations || []).length };
    box.append(card('S.A.G.E.', h('div', { class: 'kv' }, h('span', null, 'Version'), h('b', null, info.version)), h('div', { class: 'kv' }, h('span', null, 'Data format'), h('span', null, `Schema ${s.v}`)), first ? h('div', { class: 'kv' }, h('span', null, 'Upgraded'), h('span', null, new Date(first.at).toLocaleDateString())) : null,
      h('div', { class: 'kv' }, h('span', null, 'Data folder'), h('span', { style: 'text-transform:none;word-break:break-all;text-align:right' }, info.dataDir)), h('div', { class: 'kv' }, h('span', null, 'Backup folder'), h('span', { style: 'text-transform:none;word-break:break-all;text-align:right' }, info.backupDir)),
      h('div', { class: 'row wrap', style: 'margin-top:12px' }, btn('Open Data Folder', () => host().openDataDir()), btn('Replay The Tour', () => SageUI.tour()), btn('Start Over With A Fresh Setup', async () => {
        const ok = await SageUI.confirm('Start Over?', 'This clears your tasks, habits, XP, history and courses and opens the first-time setup (your name, habits, tasks and the tour). A restore point is saved first, so you can bring everything back from Data & Backups. Your appearance settings stay.', [{ label: 'Start Over', value: true, cls: 'dng' }]);
        if (!ok) return; const r = await SageUI.startOver(); if (!r.ok) SageUI.toast(r.error);
      }, 'dng'))),
      card('Local Diagnostics', h('div', { class: 'mute' }, 'Nothing here is sent anywhere. It stays on your computer.'), ...Object.entries(diag).map(([k, v]) => h('div', { class: 'kv' }, h('span', null, k.replace(/([A-Z])/g, ' $1')), h('b', { class: v === false ? 'red' : '' }, String(v)))), h('div', { class: 'row', style: 'margin-top:10px' }, btn('Copy Diagnostics', async () => { try { await navigator.clipboard.writeText(JSON.stringify(diag, null, 2)); SageUI.toast('Copied'); } catch (e) { SageUI.toast('Could not copy'); } }))));
    return box;
  }
  const PANELS = { general, appearance, focus, notifications, gamification, academics, tasks, widget, data, about };
  async function render(el) {
    root = el; const mine = tab; const body = h('div', { class: 'stack' });
    el.replaceChildren(h('div', { class: 'pagehead' }, h('div', null, h('h1', null, 'Settings'))), h('div', { class: 'tabs', role: 'tablist' }, ...TABS.map(([v, l]) => h('button', { type: 'button', role: 'tab', 'aria-pressed': String(tab === v), 'aria-selected': String(tab === v), onclick: () => { tab = v; render(root); } }, l))), body);
    const panel = await PANELS[mine](); if (tab === mine) body.replaceChildren(panel);
  }
  SageUI.registerView({ id: 'settings', render: el => { if (el.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return; render(el); } });
  // keep the live theme in step with the saved settings (e.g. after a restore or import)
  SageUI.onRender(() => { const a = (S().settings || {}).appearance; if (a && JSON.stringify(SageAppearance.normalize(a)) !== JSON.stringify(SageAppearance.current())) SageAppearance.set(a); });
})();
