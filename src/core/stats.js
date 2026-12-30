/* Statistics (pure). Everything is calculated from stored data; nothing is estimated or invented.
 * Where the data was never recorded (e.g. tasks created before the upgrade) the value is null = "unavailable".
 *
 * Definitions
 *   planned (eligible) tasks for a finalized day = done + left over that day
 *   completion rate  = done / planned x 100 over finalized days in range
 *   rollover rate    = left over / planned x 100 over finalized days in range  (one task rolled 3 days = 3 rollover events)
 *   the current, unfinished day is never included in rates
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./progress.js'));
  else root.SageStats = factory(root.SageProgress);
})(typeof self !== 'undefined' ? self : this, function (P) {
  const { dstr, shift, diff, parse } = P;
  const pad = n => String(n).padStart(2, '0');
  const mondayOf = d => shift(d, -((parse(d).getDay() + 6) % 7));
  const monthOf = d => d.slice(0, 7);
  const round1 = n => Math.round(n * 10) / 10;
  const pct = (a, b) => (b > 0 ? Math.round((1000 * a) / b) / 10 : null);

  /* ---------- ranges ---------- */
  function rangeFor(key, now = new Date(), { semester = null, custom = null, firstDate = null } = {}) {
    const today = dstr(now);
    switch (key) {
      case 'today': return { key, from: today, to: today };
      case '7d': return { key, from: shift(today, -6), to: today };
      case '30d': return { key, from: shift(today, -29), to: today };
      case '90d': return { key, from: shift(today, -89), to: today };
      case 'week': return { key, from: mondayOf(today), to: today };
      case 'month': return { key, from: today.slice(0, 8) + '01', to: today };
      case 'year': return { key, from: today.slice(0, 4) + '-01-01', to: today };
      case 'semester': return semester ? { key, from: semester.start, to: semester.end < today ? semester.end : today } : null;
      case 'custom': return custom && custom.from <= custom.to ? { key, from: custom.from, to: custom.to } : null;
      case 'all': return { key, from: firstDate || '1970-01-01', to: today };
      default: return null;
    }
  }
  const previousRange = r => { const n = diff(r.from, r.to) + 1; return { key: 'prev', from: shift(r.from, -n), to: shift(r.from, -1) }; };
  const inRange = (d, r) => d >= r.from && d <= r.to;
  const rows = (T, r) => Object.values(T).filter(x => inRange(x.date, r));
  const firstDate = T => Object.keys(T).sort()[0] || null;

  /* ---------- overview ---------- */
  function overview(s, range, now = new Date()) {
    const today = dstr(now); const T = P.dayTable(s, today); const m = P.metrics(s, now);
    const cur = summarize(s, T, range, today);
    const prevR = previousRange(range); const prev = summarize(s, T, prevR, today);
    const cmp = k => (prev[k] > 0 ? round1(100 * (cur[k] - prev[k]) / prev[k]) : null);
    return {
      range, totalXp: s.xp || 0, level: P.levelOf(s.xp || 0), xpToNext: P.need(P.levelOf(s.xp || 0) + 1) - (s.xp || 0),
      clearedStreak: m.clearedStreak, clearedStreakBest: m.clearedStreakBest, ...cur,
      achievementsUnlocked: Object.keys(s.achievements || {}).length,
      vsPrevious: { tasks: cmp('tasks'), xp: cmp('xp'), focusMin: cmp('focusMin'), habits: cmp('habits') },
    };
  }
  function summarize(s, T, r, today) {
    const R = rows(T, r); const sum = k => R.reduce((n, x) => n + (x[k] || 0), 0);
    const fin = R.filter(x => x.planned != null && x.planned > 0 && x.date < today);
    const planned = fin.reduce((n, x) => n + x.planned, 0), done = fin.reduce((n, x) => n + Math.min(x.tasks, x.planned), 0), left = fin.reduce((n, x) => n + (x.left || 0), 0);
    const quests = Object.entries(s.quests || {}).filter(([d]) => inRange(d, r)).reduce((n, [, q]) => n + Object.keys(q.done || {}).length, 0);
    return { tasks: sum('tasks'), xp: sum('xp'), habits: sum('habits'), focusMin: Math.round(sum('focusMin')), studyMin: Math.round(sum('studyMin')), daysCleared: R.filter(x => x.cleared).length,
      completionRate: pct(done, planned), rolloverRate: pct(left, planned), plannedInstances: planned, rolloverEvents: left, questsCompleted: quests };
  }

  /* ---------- personal records ---------- */
  const weekKey = d => mondayOf(d);
  function groupSum(T, keyFn, field) { const g = {}; for (const x of Object.values(T)) { const k = keyFn(x.date); g[k] = (g[k] || 0) + (x[field] || 0); } return g; }
  const best = g => Object.entries(g).reduce((b, [k, v]) => (v > b.value ? { value: v, at: k } : b), { value: 0, at: null });
  const bestRow = (T, f) => Object.values(T).reduce((b, x) => (f(x) > b.value ? { value: f(x), at: x.date } : b), { value: 0, at: null });
  function records(s, now = new Date()) {
    const today = dstr(now); const T = P.dayTable(s, today); const out = [];
    const add = (id, group, name, b, unit) => out.push({ id, group, name, value: b.value, at: b.at, unit });
    add('tasks-day', 'Tasks', 'Most tasks completed in one day', bestRow(T, x => x.tasks), 'tasks');
    add('tasks-week', 'Tasks', 'Most tasks completed in one week', best(groupSum(T, weekKey, 'tasks')), 'tasks');
    add('tasks-month', 'Tasks', 'Most tasks completed in one month', best(groupSum(T, monthOf, 'tasks')), 'tasks');
    add('important-day', 'Tasks', 'Most important tasks completed in one day', bestRow(T, x => x.important), 'tasks');
    add('academic-day', 'Tasks', 'Most academic tasks completed in one day', bestRow(T, x => x.academic), 'tasks');
    add('overdue-day', 'Tasks', 'Most overdue tasks cleared in one day', bestRow(T, x => x.overdueDone), 'tasks');
    add('xp-day', 'XP', 'Highest XP earned in one day', bestRow(T, x => x.xp), 'XP');
    add('xp-week', 'XP', 'Highest XP earned in one week', best(groupSum(T, weekKey, 'xp')), 'XP');
    add('xp-month', 'XP', 'Highest XP earned in one month', best(groupSum(T, monthOf, 'xp')), 'XP');
    const cl = P.longestRun(s.cleared || []);
    add('streak-cleared', 'Streaks', 'Longest cleared-day streak', { value: cl.length, at: cl.to }, 'days');
    let hb = { value: 0, at: null, name: '' }; for (const h of s.habits || []) { const r = P.longestRun(h.days || []); if (r.length > hb.value) hb = { value: r.length, at: r.to, name: h.name }; }
    out.push({ id: 'streak-habit', group: 'Streaks', name: 'Longest individual habit streak', value: hb.value, at: hb.at, unit: 'days', detail: hb.name });
    const fd = P.longestRun(Object.values(T).filter(x => x.focusMin > 0).map(x => x.date)); add('streak-focus', 'Streaks', 'Longest consecutive focus-day streak', { value: fd.length, at: fd.to }, 'days');
    const sd = P.longestRun(Object.values(T).filter(x => x.studyMin > 0).map(x => x.date)); add('streak-study', 'Streaks', 'Longest consecutive study-day streak', { value: sd.length, at: sd.to }, 'days');
    const nr = P.longestRun(Object.values(T).filter(x => x.planned > 0 && x.left === 0 && x.date < today).map(x => x.date)); add('streak-norollover', 'Streaks', 'Longest run of planned days without rollover', { value: nr.length, at: nr.to }, 'days');
    const fs = (s.sessions || []).filter(x => x.kind === 'focus');
    add('focus-longest', 'Focus', 'Longest focus session', fs.reduce((b, x) => ((x.seconds || 0) / 60 > b.value ? { value: Math.round((x.seconds || 0) / 60), at: x.date } : b), { value: 0, at: null }), 'min');
    add('focus-day', 'Focus', 'Most focused time in one day', (b => ({ value: Math.round(b.value), at: b.at }))(bestRow(T, x => x.focusMin)), 'min');
    add('focus-week', 'Focus', 'Most focused time in one week', (b => ({ value: Math.round(b.value), at: b.at }))(best(groupSum(T, weekKey, 'focusMin'))), 'min');
    add('focus-sessions-day', 'Focus', 'Most focus sessions completed in one day', bestRow(T, x => x.focusSessions), 'sessions');
    add('study-day', 'Academics', 'Most study time in one day', (b => ({ value: Math.round(b.value), at: b.at }))(bestRow(T, x => x.studyMin)), 'min');
    add('study-week', 'Academics', 'Most study time in one week', (b => ({ value: Math.round(b.value), at: b.at }))(best(groupSum(T, weekKey, 'studyMin'))), 'min');
    const byCourse = {}; for (const x of fs) if (x.courseId) byCourse[x.courseId] = (byCourse[x.courseId] || 0) + (x.seconds || 0) / 60;
    const mc = Object.entries(byCourse).sort((a, b) => b[1] - a[1])[0];
    out.push({ id: 'course-most', group: 'Academics', name: 'Most studied course', value: mc ? Math.round(mc[1]) : 0, at: null, unit: 'min', detail: mc ? ((s.courses || []).find(c => c.id === mc[0]) || {}).name || mc[0] : '' });
    const acadWeek = {}; for (const e of P.events(s)) if (e.type === 'task' && !e.undone && (e.cat === 'academics' || e.course || e.exam)) acadWeek[weekKey(e.date)] = (acadWeek[weekKey(e.date)] || 0) + 1;
    add('academic-week', 'Academics', 'Most academic assignments completed in one week', best(acadWeek), 'tasks');
    add('habits-day', 'Habits', 'Most habits completed in one day', bestRow(T, x => x.habits), 'habits');
    const live = (s.habits || []).filter(h => !h.archived);
    const all = live.length ? live.map(h => new Set(h.days || [])).reduce((a, b) => new Set([...a].filter(x => b.has(x)))) : new Set();
    const ar = P.longestRun([...all]); add('habits-all-streak', 'Habits', 'Most consecutive days completing all habits', { value: ar.length, at: ar.to }, 'days');
    return out;
  }
  /** Compare against the stored best values. The first run only records a baseline (no celebration). */
  function detectNewRecords(s, now = new Date()) {
    const cur = records(s, now); const first = !s.records || !Object.keys(s.records).length; s.records = s.records || {};
    const improved = [];
    for (const r of cur) {
      const prev = s.records[r.id];
      if (!prev) { s.records[r.id] = { value: r.value, at: r.at }; continue; }
      if (r.value > prev.value) { if (prev.value > 0) improved.push({ ...r, previous: prev.value }); s.records[r.id] = { value: r.value, at: r.at }; }   // a first-ever value is a starting point, not a broken record
      else if (r.value < prev.value) s.records[r.id] = { value: r.value, at: r.at };       // history was corrected downwards: follow the data
    }
    return first ? [] : improved;
  }

  /* ---------- XP series ---------- */
  const SOURCE = { task: 'Tasks', priority: 'Priority bonuses', habit: 'Habits', 'day-cleared': 'Day Cleared', quest: 'Daily quests', 'quest-bonus': 'Daily quests', achievement: 'Achievements', adjustment: 'Adjustments & reversals' };
  const periodKey = (interval, d) => (interval === 'weekly' ? mondayOf(d) : interval === 'monthly' ? monthOf(d) : d);
  /** Net XP per period by source (reversals are netted against the source they reverse) + cumulative + level-ups. */
  function xpSeries(s, interval = 'daily', range = null) {
    const buckets = {};
    for (const t of P.ledger(s)) {
      if (range && !inRange(t.date, range)) continue;
      const k = periodKey(interval, t.date); const src = SOURCE[t.src === 'reversal' ? t.of : t.src] || SOURCE.adjustment;
      const b = (buckets[k] = buckets[k] || { period: k, total: 0, bySource: {} });
      b.total += t.xp; b.bySource[src] = (b.bySource[src] || 0) + t.xp;
    }
    const points = Object.values(buckets).sort((a, b) => a.period.localeCompare(b.period));
    let cum = s.xpBase || 0; const levelUps = [];
    for (const p of points) { const before = P.levelOf(cum); cum += p.total; p.cumulative = cum; const after = P.levelOf(cum); if (after > before) levelUps.push({ period: p.period, level: after }); }
    return { interval, startingBalance: s.xpBase || 0, points, levelUps, endBalance: cum, reconciles: !range && cum === (s.xp || 0) };
  }

  /* ---------- heatmap ---------- */
  const METRIC = { tasks: 'tasks', xp: 'xp', focus: 'focusMin', study: 'studyMin', habits: 'habits', cleared: 'cleared' };
  function heatmap(s, metric = 'tasks', year, now = new Date()) {
    const today = dstr(now); const T = P.dayTable(s, today); const key = METRIC[metric] || 'tasks';
    const first = firstDate(T); const y = year || +today.slice(0, 4);
    const cells = []; let d = `${y}-01-01`;
    while (d.slice(0, 4) === String(y)) { const r = T[d]; const raw = r ? (key === 'cleared' ? (r.cleared ? 1 : 0) : r[key] || 0) : 0; const v = Math.round(raw);
      let state = 'nodata'; if (d > today) state = 'future'; else if (first && d >= first) state = v > 0 ? 'active' : 'zero';
      cells.push({ date: d, value: v, state, level: 0, detail: r ? { tasks: r.tasks, habits: r.habits, xp: Math.round(r.xp), focusMin: Math.round(r.focusMin), studyMin: Math.round(r.studyMin), cleared: !!r.cleared } : null }); d = shift(d, 1); }
    const vals = cells.filter(c => c.value > 0).map(c => c.value).sort((a, b) => a - b);
    const q = p => (vals.length ? vals[Math.max(0, Math.ceil(p * vals.length) - 1)] : 0);
    const t1 = q(0.25), t2 = q(0.5), t3 = q(0.75);
    for (const c of cells) if (c.value > 0) c.level = c.value <= t1 ? 1 : c.value <= t2 ? 2 : c.value <= t3 ? 3 : 4;
    return { metric, year: y, cells, thresholds: [t1, t2, t3], years: [...new Set(Object.keys(T).map(x => +x.slice(0, 4)).concat([+today.slice(0, 4)]))].sort() };
  }

  /* ---------- task / rollover analytics ---------- */
  function taskAnalytics(s, range, now = new Date()) {
    const today = dstr(now); const T = P.dayTable(s, today); const R = rows(T, range);
    const evs = P.events(s).filter(e => e.type === 'task' && !e.undone && inRange(e.date, range));
    const tally = (list, fn) => list.reduce((a, e) => { const k = fn(e); a[k] = (a[k] || 0) + 1; return a; }, {});
    const PRI = ['Urgent & Important', 'Important', 'Urgent', 'Neither']; const catName = id => ((s.categories || []).find(c => c.id === id) || {}).name || 'Uncategorized';
    const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const ov = summarize(s, T, range, today); const added = P.events(s).filter(e => e.type === 'task-added' && inRange(e.date, range)).length, deleted = P.events(s).filter(e => e.type === 'task-deleted' && inRange(e.date, range)).length;
    const hasAdd = P.events(s).some(e => e.type === 'task-added');
    const wdTotals = [0, 0, 0, 0, 0, 0, 0]; for (const x of R) wdTotals[parse(x.date).getDay()] += x.tasks;
    const bestWd = wdTotals.some(v => v > 0) ? wd[wdTotals.indexOf(Math.max(...wdTotals))] : null;
    const hours = Array(24).fill(0); for (const e of evs) hours[e.hour]++;
    const rolls = {}; for (const r of s.rolls || []) rolls[r.title] = Math.max(rolls[r.title] || 0, r.days || 0);
    for (const t of s.tasks || []) if (!t.done && t.rolled) rolls[t.title] = Math.max(rolls[t.title] || 0, t.rolled);
    return { range, completed: ov.tasks, created: hasAdd ? added : null, deleted: hasAdd ? deleted : null, planned: ov.plannedInstances, completionRate: ov.completionRate,
      rolloverRate: ov.rolloverRate, rolloverEvents: ov.rolloverEvents, perActiveDay: R.filter(x => x.tasks > 0).length ? round1(ov.tasks / R.filter(x => x.tasks > 0).length) : null,
      byPriority: Object.fromEntries(Object.entries(tally(evs, e => PRI[e.tag] || 'Other'))), byCategory: tally(evs, e => catName(e.cat)),
      mostProductiveWeekday: bestWd, mostProductiveHour: evs.length ? hours.indexOf(Math.max(...hours)) : null,
      mostPostponed: Object.entries(rolls).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([title, days]) => ({ title, days })) };
  }

  /* ---------- habits ---------- */
  function habitStats(s, range, now = new Date()) {
    const today = dstr(now); const to = range.to < today ? range.to : today;
    return (s.habits || []).map(h => {
      const days = [...(h.days || [])].sort();
      // a habit only counts from when it existed: its creation date if known, otherwise its first check-in; and not after it was archived
      const start = h.created || days[0] || null; const end = h.archivedAt || to;
      const from = start && start > range.from ? start : range.from; const upTo = end < to ? end : to;
      const eligible = start && from <= upTo ? diff(from, upTo) + 1 : 0;
      const done = days.filter(d => d >= from && d <= upTo).length;
      const weekly = {}; for (const d of days) if (d >= from && d <= upTo) weekly[weekKey(d)] = (weekly[weekKey(d)] || 0) + 1;
      const monthly = {}; for (const d of days) if (d >= from && d <= upTo) monthly[monthOf(d)] = (monthly[monthOf(d)] || 0) + 1;
      return { id: h.id, name: h.name, eligibleDays: eligible, done, percent: pct(done, eligible), currentStreak: P.currentRun(days, today), longestStreak: P.longestRun(days).length, weekly, monthly, archived: !!h.archived };
    });
  }
  const consistency = list => { const l = list.filter(x => x.percent != null); return { most: l.slice().sort((a, b) => b.percent - a.percent)[0] || null, least: l.slice().sort((a, b) => a.percent - b.percent)[0] || null }; };

  /* ---------- focus ---------- */
  function focusStats(s, range) {
    const all = (s.sessions || []).filter(x => inRange(x.date, range));
    const focus = all.filter(x => x.kind === 'focus'), brk = all.filter(x => x.kind === 'break');
    const mins = l => l.reduce((n, x) => n + (x.seconds || 0) / 60, 0);
    const js = focus.filter(x => x.justStart); const catName = id => ((s.categories || []).find(c => c.id === id) || {}).name || 'Uncategorized';
    const by = (l, fn) => l.reduce((a, x) => { const k = fn(x); a[k] = (a[k] || 0) + (x.seconds || 0) / 60; return a; }, {});
    const wd = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return { totalMin: Math.round(mins(focus)), sessions: focus.length, completed: focus.filter(x => x.completed).length, interrupted: focus.filter(x => x.interrupted).length,
      avgMin: focus.length ? round1(mins(focus) / focus.length) : null, justStart: js.length, justStartContinued: js.filter(x => x.continued).length, justStartContinueRate: js.length ? pct(js.filter(x => x.continued).length, js.length) : null,
      avgBreakMin: brk.length ? round1(mins(brk) / brk.length) : null, avgOverdueBreakMin: brk.filter(x => x.overdueSeconds > 0).length ? round1(brk.reduce((n, x) => n + (x.overdueSeconds || 0), 0) / 60 / brk.filter(x => x.overdueSeconds > 0).length) : 0,
      byCategory: Object.fromEntries(Object.entries(by(focus, x => catName(x.cat))).map(([k, v]) => [k, Math.round(v)])), byWeekday: Object.fromEntries(Object.entries(by(focus, x => wd[parse(x.date).getDay()])).map(([k, v]) => [k, Math.round(v)])),
      byHour: Object.fromEntries(Object.entries(by(focus, x => (x.start ? new Date(x.start).getHours() : 0))).map(([k, v]) => [k, Math.round(v)])) };
  }

  return { rangeFor, previousRange, overview, records, detectNewRecords, xpSeries, heatmap, taskAnalytics, habitStats, consistency, focusStats };
});
