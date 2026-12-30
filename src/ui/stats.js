/* STATS screen. Every number comes from SageApp.stats (calculated from stored data; nothing is invented). */
(function () {
  const { h, btn, ico, seg, fmtMin, tip } = SageUI; const S = () => SageUI.read();
  const RANGES = [['today', 'Today'], ['7d', 'Last 7 Days'], ['30d', 'Last 30 Days'], ['90d', 'Last 90 Days'], ['week', 'This Week'], ['month', 'This Month'], ['semester', 'This Semester'], ['year', 'This Year'], ['all', 'All Time'], ['custom', 'Custom']];
  const SRC_COLOR = { Tasks: '#46D1B8', 'Priority bonuses': '#00C5FD', Habits: '#3A9B6A', 'Day Cleared': '#2E95FF', 'Daily quests': '#B39CF0', Achievements: '#EBC25F', 'Adjustments & reversals': '#F28C7E' };
  const st = { range: '30d', custom: { from: '', to: '' }, mode: 'cumulative', interval: 'daily', off: new Set(), metric: 'tasks', year: null };
  let root = null, memo = { key: '', v: {} };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, a, ...k) => { const e = document.createElementNS(NS, tag); for (const [x, v] of Object.entries(a || {})) e.setAttribute(x, v); for (const c of k.flat()) if (c != null) e.append(c); return e; };
  const text = (x, y, s, a) => { const t = svg('text', { x, y, ...(a || {}) }); t.textContent = s; return t; };

  function data(name, fn) { const key = `${S().updated}|${st.range}|${st.custom.from}|${st.custom.to}|${st.interval}|${st.metric}|${st.year}`; if (memo.key !== key) memo = { key, v: {} }; return name in memo.v ? memo.v[name] : (memo.v[name] = fn()); }
  const opts = () => ({ custom: st.custom.from && st.custom.to ? { from: st.custom.from, to: st.custom.to } : null });
  function rangeKey() {
    if (st.range === 'semester' && !SageApp.semesters.current()) return { key: '30d', note: 'No semester is set up yet, so showing the last 30 days. Add one on the Courses page.' };
    if (st.range === 'custom' && !(st.custom.from && st.custom.to && st.custom.from <= st.custom.to)) return { key: '30d', note: 'Choose a start and end date for a custom range. Showing the last 30 days meanwhile.' };
    return { key: st.range };
  }
  const sec = (id, title, body, right) => h('section', { class: 'card', id: 'st-' + id }, h('div', { class: 'chead' }, h('h2', null, title), right || null), body);
  const empty = (msg, icon) => h('div', { class: 'empty' }, ico(icon || 'chart'), h('div', null, msg));
  const tile = (l, v, sub, d) => h('div', { class: 'card stat flat' }, h('div', { class: 'lab' }, l), h('div', { class: 'num' }, String(v)), sub ? h('div', { class: 'mute', style: 'font-size:13px' }, sub) : null,
    d == null ? null : h('div', { class: 'delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat') }, `${d > 0 ? '▲' : d < 0 ? '▼' : '•'} ${Math.abs(d)}% ${d > 0 ? 'higher' : d < 0 ? 'lower' : 'same'} than the previous period`));
  const bars = (items, fmt) => { const mx = Math.max(1, ...items.map(i => i[1])); return h('div', { class: 'bars' }, ...items.map(([l, v]) => h('div', { class: 'br' }, h('span', null, l), h('div', { class: 'bar' }, h('i', { style: `width:${100 * v / mx}%` })), h('b', { style: 'color:var(--h);text-align:right' }, fmt ? fmt(v) : String(v))))); };

  /* ---------------- overview ---------------- */
  function overview(rk) {
    const o = data('ov', () => SageApp.stats.overview(rk, opts())); const v = o.vsPrevious;
    return sec('overview', 'Overview', h('div', { class: 'stats' },
      tile('Total XP', o.totalXp.toLocaleString()), tile('Current Level', o.level, SageUI.titleOf(o.level)), tile('XP To Next Level', o.xpToNext.toLocaleString()),
      tile('Tasks Completed', o.tasks, null, v.tasks), tile('Current Streak', o.clearedStreak + ' days'), tile('Longest Streak', o.clearedStreakBest + ' days'), tile('Days Cleared', o.daysCleared),
      tile('Task Completion Rate', o.completionRate == null ? 'No data' : o.completionRate + '%'), tile('Focus Time', fmtMin(o.focusMin), null, v.focusMin), tile('Study Time', fmtMin(o.studyMin)),
      tile('Habits Completed', o.habits, null, v.habits), tile('XP Earned', o.xp.toLocaleString(), null, v.xp), tile('Achievements', `${o.achievementsUnlocked} of 40`), tile('Quests Completed', o.questsCompleted),
      tile('Rollover Rate', o.rolloverRate == null ? 'No data' : o.rolloverRate + '%')));
  }
  /* ---------------- records ---------------- */
  function records() {
    const rs = data('rec', () => SageApp.stats.records()); const groups = {}; for (const r of rs) (groups[r.group] = groups[r.group] || []).push(r);
    return sec('records', 'Personal Records', h('div', { class: 'split' }, ...Object.entries(groups).map(([g, list]) => h('div', null, h('h2', { class: 'sm' }, g), ...list.map(r => h('div', { class: 'rec' }, ico('trophy'), h('div', { class: 'grow' }, r.name, h('span', null, r.value ? [r.at ? `Achieved ${r.at}` : '', r.detail || ''].filter(Boolean).join(' · ') : 'Not yet')), h('b', null, r.value ? `${r.value.toLocaleString()} ${r.unit}` : '–')))))));
  }
  /* ---------------- XP chart ---------------- */
  function niceMax(v) { if (v <= 0) return 10; const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function xpSection(rk) {
    const range = st.range === 'all' ? null : rk; const xs = data('xs', () => SageApp.stats.xpSeries(st.interval, range, opts()));
    const ctl = h('div', { class: 'row wrap' }, seg([['cumulative', 'Cumulative XP'], ['earned', 'XP Earned'], ['source', 'By Source']], st.mode, v => { st.mode = v; draw(); }), seg([['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']], st.interval, v => { st.interval = v; draw(); }));
    const holder = h('div', { class: 'stack' }); const cardEl = sec('xp', 'XP Progression', holder, null);
    function draw() {
      const x2 = data('xs', () => SageApp.stats.xpSeries(st.interval, range, opts())); const pts = x2.points;
      const note = h('div', { class: 'mute' }, `Starting balance when you upgraded: ${x2.startingBalance.toLocaleString()} XP.${x2.reconciles ? ' The graph adds up to your current XP.' : ''}`);
      holder.replaceChildren(ctl, note);
      if (!pts.length) { holder.append(empty('No XP has been recorded yet. XP you earn from now on appears here, by source.')); return; }
      const W = 820, H = 280, L = 52, B = 34, T = 14, R = 14, iw = W - L - R, ih = H - T - B;
      const sources = [...new Set(pts.flatMap(p => Object.keys(p.bySource)))]; const live = sources.filter(s => !st.off.has(s));
      let vals;
      if (st.mode === 'cumulative') vals = pts.map(p => p.cumulative);
      else if (st.mode === 'earned') vals = pts.map(p => p.total);
      else vals = pts.map(p => live.reduce((n, s) => n + Math.max(0, p.bySource[s] || 0), 0));
      const min = st.mode === 'cumulative' ? Math.min(x2.startingBalance, ...vals) : Math.min(0, ...vals), mx = niceMax(Math.max(...vals, 1)); const lo = st.mode === 'cumulative' ? Math.floor(min / mx * 4) / 4 * mx : 0;
      const sx = i => L + (pts.length === 1 ? iw / 2 : iw * i / (pts.length - 1)), sy = v => T + ih - ih * (v - lo) / ((mx - lo) || 1);
      const c = svg('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'XP chart' }, svg('defs', null, (() => { const g = svg('linearGradient', { id: 'ag', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': '#46D1B8' }), svg('stop', { offset: 1, 'stop-color': '#46D1B8', 'stop-opacity': 0 })); return g; })()));
      for (let k = 0; k <= 4; k++) { const v = lo + (mx - lo) * k / 4, y = sy(v); c.append(svg('line', { class: 'gl', x1: L, x2: W - R, y1: y, y2: y }), text(L - 8, y + 4, Math.round(v).toLocaleString(), { 'text-anchor': 'end' })); }
      const step = Math.max(1, Math.ceil(pts.length / 8)); pts.forEach((p, i) => { if (i % step === 0 || i === pts.length - 1) c.append(text(sx(i), H - 10, p.period.slice(pts.length > 60 || st.interval === 'monthly' ? 0 : 5), { 'text-anchor': 'middle' })); });
      if (st.mode === 'cumulative') {
        const line = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(i)},${sy(p.cumulative)}`).join(''); c.append(svg('path', { class: 'ar', d: `${line}L${sx(pts.length - 1)},${T + ih}L${sx(0)},${T + ih}Z` }), svg('path', { class: 'ln', d: line }));
        for (const u of x2.levelUps) { const i = pts.findIndex(p => p.period === u.period); if (i >= 0) c.append(svg('path', { d: `M${sx(i)},${sy(pts[i].cumulative) - 12}l6,6l-6,6l-6,-6z`, fill: '#EBC25F' }), text(sx(i), sy(pts[i].cumulative) - 18, 'Level ' + u.level, { 'text-anchor': 'middle', fill: '#EBC25F' })); }
      } else {
        const bw = Math.max(2, Math.min(34, iw / pts.length * 0.7));
        pts.forEach((p, i) => { let y0 = T + ih; const segs = st.mode === 'source' ? live.map(s => [s, Math.max(0, p.bySource[s] || 0)]) : [['Total', Math.max(0, p.total)]];
          for (const [s, v] of segs) { if (!v) continue; const hh = ih * v / (mx || 1); y0 -= hh; c.append(svg('rect', { x: sx(i) - bw / 2, y: y0, width: bw, height: hh, rx: 3, fill: SRC_COLOR[s] || '#46D1B8' })); } });
      }
      const dot = svg('circle', { r: 5, fill: '#fff', stroke: '#46D1B8', 'stroke-width': 2, visibility: 'hidden' }); c.append(dot);
      const hit = svg('rect', { x: L, y: T, width: iw, height: ih, fill: 'transparent' });
      hit.onmousemove = e => { const b = c.getBoundingClientRect(); const px = (e.clientX - b.left) * W / b.width; const i = Math.max(0, Math.min(pts.length - 1, Math.round(((px - L) / iw) * (pts.length - 1)))); const p = pts[i];
        dot.setAttribute('cx', sx(i)); dot.setAttribute('cy', sy(vals[i])); dot.setAttribute('visibility', 'visible');
        tip.show([h('b', null, p.period), h('div', null, st.mode === 'cumulative' ? `${p.cumulative.toLocaleString()} XP total` : `${p.total.toLocaleString()} XP earned`), ...Object.entries(p.bySource).map(([s, v]) => h('div', { class: 'mute' }, `${s}: ${v > 0 ? '+' : ''}${v}`))], e.clientX, e.clientY); };
      hit.onmouseleave = () => { dot.setAttribute('visibility', 'hidden'); tip.hide(); }; c.append(hit); holder.append(c);
      if (st.mode === 'source') holder.append(h('div', { class: 'legend' }, ...sources.map(s => h('button', { type: 'button', class: st.off.has(s) ? 'off' : '', 'aria-pressed': String(!st.off.has(s)), onclick: () => { st.off.has(s) ? st.off.delete(s) : st.off.add(s); draw(); } }, h('i', { style: `background:${SRC_COLOR[s] || '#46D1B8'}` }), s))));
    }
    draw(); return cardEl;
  }
  /* ---------------- heatmap ---------------- */
  function heat() {
    const metrics = [['tasks', 'Tasks Completed'], ['xp', 'XP Earned'], ['focus', 'Focus Minutes'], ['study', 'Study Minutes'], ['habits', 'Habits Completed'], ['cleared', 'Days Cleared']];
    const hm = data('hm', () => SageApp.stats.heatmap(st.metric, st.year || undefined)); const holder = h('div', { class: 'stack' });
    const metric = h('select', { 'aria-label': 'Heatmap measure', style: 'width:auto' }, ...metrics.map(([v, l]) => h('option', { value: v }, l))); metric.value = st.metric; metric.onchange = () => { st.metric = metric.value; paint(); };
    const year = h('select', { 'aria-label': 'Year', style: 'width:auto' }, ...hm.years.map(y => h('option', { value: y }, y))); year.value = hm.year; year.onchange = () => { st.year = +year.value; paint(); };
    const first = new Date(hm.cells[0].date + 'T12:00:00').getDay(); const grid = h('div', { class: 'heat', role: 'img', 'aria-label': 'Productivity heatmap' });
    for (let i = 0; i < first; i++) grid.append(h('span', { style: 'width:13px;height:13px' }));
    for (const c of hm.cells) {
      const b = h('button', { type: 'button', class: `c l${c.level}${c.state === 'zero' ? ' zero' : ''}${c.state === 'future' ? ' future' : ''}${c.state === 'nodata' ? ' nodata' : ''}`, 'aria-label': `${c.date}: ${c.state === 'nodata' ? 'no data recorded' : c.value}` });
      b.onmouseenter = e => { const d = c.detail; tip.show([h('b', null, c.date), c.state === 'nodata' ? h('div', null, 'No data recorded') : c.state === 'future' ? h('div', null, 'Upcoming') : h('div', null, d ? `${d.tasks} tasks, ${d.habits} habits, ${d.xp} XP` : 'No activity'), d && (d.focusMin || d.studyMin) ? h('div', { class: 'mute' }, `Focus ${fmtMin(d.focusMin)}, Study ${fmtMin(d.studyMin)}`) : null, d && d.cleared ? h('div', { class: 'ok' }, 'Day cleared') : null], e.clientX, e.clientY); };
      b.onmouseleave = () => tip.hide(); if (c.state !== 'future') b.onclick = () => { SageUI.historyPreset = { from: c.date, to: c.date }; SageUI.go('history'); }; grid.append(b);
    }
    const months = h('div', { class: 'row mute', style: 'gap:0;font-size:12px;position:relative;height:16px' });
    const seen = new Set(); hm.cells.forEach((c, i) => { const m = c.date.slice(5, 7); if (c.date.endsWith('-01') || (i === 0)) if (!seen.has(m)) { seen.add(m); const col = Math.floor((i + first) / 7); months.append(h('span', { style: `position:absolute;left:${col * 16}px` }, new Date(c.date + 'T12:00:00').toLocaleString('en-US', { month: 'short' }))); } });
    const scale = h('div', { class: 'heat-scale' }, 'Less', ...[0, 1, 2, 3, 4].map(l => h('i', { class: 'c l' + l, style: `background:var(--heat${l})` })), 'More', h('span', { style: 'margin-left:14px' }, h('i', { style: 'border:1px dashed var(--line)' }), ' No data'));
    function paint() { const w = root.querySelector('#st-heat'); if (w) w.replaceWith(heat()); }
    months.style.width = Math.ceil((hm.cells.length + first) / 7) * 16 + 'px'; months.style.flex = 'none';
    holder.append(h('div', { style: 'overflow-x:auto;padding-bottom:4px' }, months, grid), scale, h('div', { class: 'mute' }, 'Click a day to open it in History. Dashed squares have no recorded data; empty squares are days with confirmed zero activity.'));
    return sec('heat', 'Productivity Heatmap', holder, h('div', { class: 'row wrap' }, metric, year));
  }
  /* ---------------- analytics ---------------- */
  function taskSection(rk) {
    const a = data('ta', () => SageApp.stats.tasks(rk, opts())); const rolls = (S().rolls || []); const avgRoll = rolls.length ? Math.round(10 * rolls.reduce((n, r) => n + (r.days || 0), 0) / rolls.length) / 10 : null;
    const body = h('div', { class: 'stack' }, h('div', { class: 'stats' }, tile('Tasks Created', a.created == null ? 'Not recorded' : a.created, a.created == null ? 'Tracked from the upgrade onward' : null), tile('Tasks Planned', a.planned), tile('Tasks Completed', a.completed), tile('Completion Rate', a.completionRate == null ? 'No data' : a.completionRate + '%'),
      tile('Average Per Active Day', a.perActiveDay == null ? 'No data' : a.perActiveDay), tile('Tasks Deleted', a.deleted == null ? 'Not recorded' : a.deleted), tile('Most Productive Weekday', a.mostProductiveWeekday || 'No data'), tile('Most Productive Hour', a.mostProductiveHour == null ? 'No data' : `${a.mostProductiveHour}:00`)),
      h('div', { class: 'split' }, h('div', null, h('h2', { class: 'sm' }, 'By Priority'), Object.keys(a.byPriority).length ? bars(Object.entries(a.byPriority)) : h('div', { class: 'mute' }, 'No completed tasks in this range.')),
        h('div', null, h('h2', { class: 'sm' }, 'By Category'), Object.keys(a.byCategory).length ? bars(Object.entries(a.byCategory)) : h('div', { class: 'mute' }, 'No completed tasks in this range.'))));
    return [sec('tasks', 'Task Analytics', body),
      sec('rollover', 'Rollover Analytics', h('div', { class: 'stack' }, h('div', { class: 'stats' }, tile('Rollover Rate', a.rolloverRate == null ? 'No data' : a.rolloverRate + '%', 'Left over / planned, finished days only'), tile('Rollover Events', a.rolloverEvents), tile('Unique Tasks Rolled Over', a.mostPostponed.length), tile('Average Days Rolled', avgRoll == null ? 'No data' : avgRoll)),
        h('div', null, h('h2', { class: 'sm' }, 'Most Frequently Postponed'), a.mostPostponed.length ? bars(a.mostPostponed.map(m => [m.title, m.days]), v => v + ' d') : h('div', { class: 'mute' }, 'Nothing has rolled over. Nice.')),
        h('div', { class: 'mute' }, 'A task rolled over on three different days is three rollover events but one unique task. Scheduled future tasks and the unfinished current day are excluded.')))];
  }
  function focusSection(rk) {
    const f = data('fo', () => SageApp.stats.focus(rk, opts()));
    const hours = h('div', { class: 'row', style: 'align-items:flex-end;gap:3px;height:90px' }, ...Array.from({ length: 24 }, (_, i) => { const v = f.byHour[i] || 0, mx = Math.max(1, ...Object.values(f.byHour)); return h('div', { title: `${i}:00 - ${v} min`, style: `flex:1;height:${Math.max(3, 100 * v / mx)}%;border-radius:4px 4px 0 0;background:${v ? 'var(--acc)' : 'var(--track)'}` }); }));
    return sec('focus', 'Focus Analytics', f.sessions || f.justStart ? h('div', { class: 'stack' }, h('div', { class: 'stats' }, tile('Total Focus Time', fmtMin(f.totalMin)), tile('Average Session', f.avgMin == null ? 'No data' : fmtMin(f.avgMin)), tile('Completed Sessions', f.completed), tile('Interrupted Sessions', f.interrupted),
      tile('Just Start Sessions', f.justStart, f.justStartContinueRate == null ? null : `${f.justStartContinueRate}% carried on`), tile('Average Break', f.avgBreakMin == null ? 'No data' : f.avgBreakMin + ' min'), tile('Average Overdue Break', f.avgOverdueBreakMin ? f.avgOverdueBreakMin + ' min' : 'None')),
      h('div', { class: 'split' }, h('div', null, h('h2', { class: 'sm' }, 'By Category'), bars(Object.entries(f.byCategory), v => v + ' min')), h('div', null, h('h2', { class: 'sm' }, 'By Weekday'), bars(Object.entries(f.byWeekday), v => v + ' min'))),
      h('div', null, h('h2', { class: 'sm' }, 'By Hour Of Day'), hours)) : empty('No focus sessions in this range yet. Start one from the Focus page.', 'target'));
  }
  function academicSection() {
    const a = data('ac', () => SageApp.sessions.study()); const courses = S().courses || [];
    const rows = Object.entries(a.byCourse).filter(([k]) => k !== '__none').map(([k, v]) => [(courses.find(c => c.id === k) || {}).name || (S().deletedCourses || []).find(c => c.id === k)?.name || 'Removed course', v]).sort((x, y) => y[1] - x[1]);
    const exams = (S().exams || []).filter(e => e.date >= SageUI.today()).sort((x, y) => x.date.localeCompare(y.date));
    return sec('acad', 'Academic Analytics', a.sessions || exams.length ? h('div', { class: 'stack' }, h('div', { class: 'stats' }, tile('Study Today', fmtMin(a.todayMin)), tile('Study This Week', fmtMin(a.weekMin)), tile('Study This Month', fmtMin(a.monthMin)), tile('All-Time Study', fmtMin(a.totalMin)), tile('Longest Session', fmtMin(a.longestMin)), tile('Most Studied Course', a.mostStudied ? a.mostStudied.name : 'None yet')),
      h('div', { class: 'split' }, h('div', null, h('h2', { class: 'sm' }, 'Study Time By Course'), rows.length ? bars(rows, fmtMin) : h('div', { class: 'mute' }, 'Tag study sessions with a course to see this.')),
        h('div', null, h('h2', { class: 'sm' }, 'Upcoming Exams'), exams.length ? h('div', null, ...exams.slice(0, 6).map(e => h('div', { class: 'kv' }, h('span', null, e.course), h('span', null, `${SageUI.diff(SageUI.today(), e.date)} days`)))) : h('div', { class: 'mute' }, 'No exams coming up.')))) : empty('No study time or exams yet. Add a course and start a study session.', 'book'));
  }
  function habitSection(rk) {
    const hb = data('hb', () => SageApp.stats.habits(rk, opts())); const list = hb.habits;
    return sec('habits', 'Habit Analytics', list.length ? h('div', { class: 'stack' }, h('div', { class: 'row wrap mute' }, hb.most ? h('span', null, 'Most consistent: ', h('b', { style: 'color:var(--h)' }, hb.most.name), ` (${hb.most.percent}%)`) : null, hb.least && hb.least !== hb.most ? h('span', null, ' Least consistent: ', h('b', { style: 'color:var(--h)' }, hb.least.name), ` (${hb.least.percent}%)`) : null),
      ...list.map(x => { const wk = Object.entries(x.weekly).sort().slice(-12); const mx = Math.max(1, ...wk.map(w => w[1]));
        return h('div', { class: 'card flat' }, h('div', { class: 'row wrap' }, h('b', { class: 'grow', style: 'color:var(--h);font-size:18px' }, x.name), h('span', { class: 'mute' }, `Streak ${x.currentStreak} · Best ${x.longestStreak}`), h('span', { class: 'pill d-teal' }, x.percent == null ? 'No data' : x.percent + '%')),
          h('div', { class: 'bar', style: 'margin:8px 0' }, h('i', { style: `width:${x.percent || 0}%` })), h('div', { class: 'row', style: 'align-items:flex-end;height:44px;gap:3px' }, ...wk.map(([w, n]) => h('div', { title: `Week of ${w}: ${n} days`, style: `flex:1;height:${100 * n / mx}%;min-height:3px;background:var(--acc);border-radius:3px 3px 0 0` }))),
          h('div', { class: 'mute', style: 'font-size:12px' }, `${x.done} of ${x.eligibleDays} days in range, counted only while the habit existed`)); })) : empty('No habits yet. Add some on the Today page.', 'leaf'));
  }

  function render(el) {
    root = el; const rk = rangeKey(); const key = rk.key;
    const range = h('div', { class: 'stack' }, h('div', { class: 'row wrap' }, ...RANGES.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(st.range === v), class: st.range === v ? 'on' : '', style: st.range === v ? 'background:var(--sel-a);border-color:var(--acc)' : '', onclick: () => { st.range = v; render(root); } }, l))));
    if (st.range === 'custom') { const a = h('input', { type: 'date', value: st.custom.from, 'aria-label': 'From', style: 'width:auto' }), b = h('input', { type: 'date', value: st.custom.to, 'aria-label': 'To', style: 'width:auto' }); a.onchange = () => { st.custom.from = a.value; render(root); }; b.onchange = () => { st.custom.to = b.value; render(root); }; range.append(h('div', { class: 'row wrap' }, a, h('span', null, 'to'), b)); }
    if (rk.note) range.append(h('div', { class: 'mute' }, rk.note));
    const nav = h('div', { class: 'tabs' }, ...[['overview', 'Overview'], ['records', 'Records'], ['xp', 'XP'], ['heat', 'Heatmap'], ['tasks', 'Tasks'], ['rollover', 'Rollover'], ['focus', 'Focus'], ['acad', 'Academics'], ['habits', 'Habits']].map(([id, l]) => btn(l, () => { const t = root.querySelector('#st-' + id); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); })));
    root.replaceChildren(h('div', { class: 'pagehead' }, h('div', null, h('h1', null, 'Stats'), h('div', { class: 'mute' }, 'Everything here is calculated from your real activity.'))), h('div', { class: 'card flat' }, range), nav,
      overview(key), records(), xpSection(key), heat(), ...taskSection(key), focusSection(key), academicSection(), habitSection(key));
  }
  SageUI.registerView({ id: 'stats', label: 'Stats', icon: 'chart', group: 'Progress', order: 0, render });
})();
