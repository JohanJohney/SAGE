/* Progress accounting (pure): XP ledger, completion events, per-day table, shared metrics.
 *
 * XP ledger rules
 *  - append-only. Undoing something appends a REVERSAL; nothing is ever edited or deleted.
 *  - every award has a stable `key` (e.g. "task:<id>:base"), so repeating the same event can never pay twice.
 *  - state.xp (the live balance) must equal state.xpBase + sum(ledger). reconcile() checks that.
 *  - old XP has no per-transaction history, so it lives in xpBase. We never invent past transactions.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SageProgress = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, '0');
  const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => new Date(s + 'T12:00:00');
  const shift = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);

  const need = l => 50 * l * (l - 1);
  const levelOf = x => { let l = 1; while (x >= need(l + 1)) l++; return l; };

  /* ================= ledger ================= */
  const ledger = s => (s.ledger = s.ledger || []);
  const isReversed = (s, id) => ledger(s).some(t => t.reverses === id);
  /** The active (not reversed) award for a key, if any. */
  function active(s, key) { const l = ledger(s); for (let i = l.length - 1; i >= 0; i--) { const t = l[i]; if (t.key === key && !t.reverses && !isReversed(s, t.id)) return t; } return null; }

  function award(s, { key, src, ref = null, xp, date, ts = Date.now(), meta = null }) {
    if (!key) throw new Error('ledger entries need a key');
    if (!Number.isFinite(xp) || xp === 0) return null;
    if (active(s, key)) return null;                                  // already paid: never twice
    const tx = { id: uid(), key, src, ref, xp, ts, date: date || dstr(new Date(ts)) };
    if (meta) tx.meta = meta;
    ledger(s).push(tx);
    return tx;
  }
  function reverse(s, key, { date, ts = Date.now() } = {}) {
    const o = active(s, key); if (!o) return null;
    const tx = { id: uid(), key: 'rev:' + o.id, src: 'reversal', ref: o.ref, xp: -o.xp, reverses: o.id, ts, date: date || dstr(new Date(ts)), of: o.src };
    ledger(s).push(tx);
    return tx;
  }
  const sum = (s, fn) => ledger(s).reduce((n, t) => n + (fn ? (fn(t) ? t.xp : 0) : t.xp), 0);
  const balance = s => (s.xpBase || 0) + sum(s);
  function reconcile(s) { const b = balance(s); return { ok: b === s.xp, balance: b, live: s.xp, diff: s.xp - b }; }

  /* ================= completion events ================= */
  // s.activity: { id, type:'task'|'habit', ... , undone:boolean }   (only recorded from the upgrade onward)
  const events = s => (s.activity = s.activity || []);
  function recordTask(s, t, { now = new Date(), base = 0, bonus = 0 } = {}) {
    const e = { id: uid(), type: 'task', taskId: t.id, title: t.title, date: dstr(now), ts: +now, hour: now.getHours(), tag: t.tag, est: t.est, cat: t.cat || null, course: t.course || null, exam: t.exam || null, rolled: t.rolled || 0, base, bonus, undone: false };
    events(s).push(e); return e;
  }
  function undoTask(s, taskId) {
    const l = events(s); for (let i = l.length - 1; i >= 0; i--) if (l[i].type === 'task' && l[i].taskId === taskId && !l[i].undone) { l[i].undone = true; l[i].undoneAt = Date.now(); return l[i]; }
    return null;
  }
  function recordHabit(s, h, { now = new Date(), xp = 15 } = {}) { const e = { id: uid(), type: 'habit', habitId: h.id, name: h.name, date: dstr(now), ts: +now, hour: now.getHours(), xp, undone: false }; events(s).push(e); return e; }
  function undoHabit(s, habitId, date) {
    const l = events(s); for (let i = l.length - 1; i >= 0; i--) if (l[i].type === 'habit' && l[i].habitId === habitId && l[i].date === date && !l[i].undone) { l[i].undone = true; l[i].undoneAt = Date.now(); return l[i]; }
    return null;
  }

  /* ================= streak helpers ================= */
  function runs(datesIn) {                                           // consecutive-day runs from a list of dates
    const dates = [...new Set(datesIn)].sort(); const out = [];
    let start = null, prev = null;
    for (const d of dates) { if (prev && diff(prev, d) === 1) { prev = d; continue; } if (start) out.push({ from: start, to: prev, length: diff(start, prev) + 1 }); start = d; prev = d; }
    if (start) out.push({ from: start, to: prev, length: diff(start, prev) + 1 });
    return out;
  }
  const longestRun = dates => runs(dates).reduce((m, r) => (r.length > m.length ? r : m), { length: 0, from: null, to: null });
  /** Current streak: counts back from today, or from yesterday if today is not (yet) in the list. */
  function currentRun(dates, today) {
    const set = new Set(dates); let d = set.has(today) ? today : shift(today, -1), n = 0;
    while (set.has(d)) { n++; d = shift(d, -1); }
    return n;
  }

  /* ================= per-day table ================= */
  const isAcademic = e => e.cat === 'academics' || !!e.course || !!e.exam;
  function dayTable(s, today) {
    const T = {};
    const row = d => (T[d] = T[d] || { date: d, tasks: 0, important: 0, academic: 0, overdueDone: 0, morning: 0, early: 0, habits: 0, baseXp: 0, xp: 0, focusMin: 0, studyMin: 0, justStart: 0, focusSessions: 0, cleared: false, planned: null, left: null, legacy: false, hasEvents: false });
    // legacy per-day history (titles only): reliable for tasks done / left over / xp / cleared
    for (const h of s.history || []) { const r = row(h.date); r.legacy = true; r.tasks = (h.done || []).length; r.xp = h.xp || 0; r.left = h.left || 0; r.planned = (h.done || []).length + (h.left || 0); r.cleared = !!h.cleared; }
    for (const d of s.cleared || []) row(d).cleared = true;
    // events (richer, post-upgrade) override the task count for the days they cover
    const byDay = {};
    for (const e of events(s)) if (e.type === 'task' && !e.undone) (byDay[e.date] = byDay[e.date] || []).push(e);
    for (const [d, list] of Object.entries(byDay)) {
      const r = row(d); r.hasEvents = true; r.tasks = list.length;
      r.important = list.filter(e => e.tag === 0 || e.tag === 1).length; r.academic = list.filter(isAcademic).length;
      r.overdueDone = list.filter(e => e.rolled > 0).length; r.morning = list.filter(e => e.hour < 12).length; r.early = list.filter(e => e.hour < 9).length;
    }
    // today's tasks done before the upgrade have no events: never count fewer than what is actually ticked
    if (today) { const r = row(today); const doneNow = (s.tasks || []).filter(t => t.done).length; if (doneNow > r.tasks) r.tasks = doneNow; }
    for (const h of s.habits || []) for (const d of h.days || []) row(d).habits++;
    const byId = {}; for (const t of ledger(s)) byId[t.id] = t;
    for (const t of ledger(s)) {
      const r = row(t.date); r.xp += (r.legacy ? 0 : t.xp);
      if (t.src === 'task' || t.src === 'habit') r.baseXp += t.xp;
      else if (t.src === 'reversal' && t.reverses && byId[t.reverses] && (byId[t.reverses].src === 'task' || byId[t.reverses].src === 'habit')) row(byId[t.reverses].date).baseXp += t.xp;   // an undone task or habit no longer counts toward that day's base XP
    }
    for (const x of s.sessions || []) {
      if (x.kind !== 'focus') continue;
      const r = row(x.date); const min = (x.seconds || 0) / 60;
      r.focusMin += min; r.focusSessions += x.completed ? 1 : 0;
      if (x.courseId || x.type === 'academic') r.studyMin += min;
      if (x.justStart && x.completed) r.justStart++;                // only a finished five minutes counts
    }
    if (today && (s.dayXp || 0) && !row(today).xp) row(today).xp = s.dayXp;
    return T;
  }

  /* ================= shared metrics ================= */
  function metrics(s, now = new Date()) {
    const today = dstr(now); const T = dayTable(s, today); const days = Object.values(T);
    const sumOf = k => days.reduce((n, r) => n + (r[k] || 0), 0);
    const habitDays = (s.habits || []).filter(h => !h.archived);
    const everyHabitDays = habitDays.length ? habitDays.map(h => new Set(h.days || [])).reduce((a, b) => new Set([...a].filter(x => b.has(x)))) : new Set();
    const habitStreakMax = Math.max(0, ...(s.habits || []).map(h => longestRun(h.days || []).length));
    const finalized = days.filter(r => r.planned != null && r.planned > 0 && r.date < today).map(r => r.date).sort();
    const noRoll = finalized.filter(d => T[d].left === 0);
    const clearedRuns = longestRun(s.cleared || []);
    const exams = s.examPrep || {};
    const examsGuarded = Object.values(exams).filter(x => x.examDate <= today && Object.keys(x.days || {}).length > 0 && Object.values(x.days).every(v => v.done)).length;
    const evs = events(s).filter(e => e.type === 'task' && !e.undone);
    return {
      today, level: levelOf(s.xp || 0),
      tasksTotal: sumOf('tasks'), maxTasksInDay: Math.max(0, ...days.map(r => r.tasks)),
      tasksToday: (T[today] || {}).tasks || 0,
      clearedTotal: (s.cleared || []).length, clearedStreak: currentRun(s.cleared || [], today), clearedStreakBest: clearedRuns.length,
      focusMinutes: sumOf('focusMin'), focusSessions: sumOf('focusSessions'), justStartSessions: sumOf('justStart'), studyMinutes: sumOf('studyMin'),
      academicTasks: sumOf('academic'), habitDone: sumOf('habits'), habitStreakMax,
      gardenKeeper: longestRun([...everyHabitDays]).length, overdueDone: sumOf('overdueDone'),
      noRolloverRun: longestRun(noRoll).length,
      earlyTask: evs.some(e => e.hour < 9), baseXpBestDay: Math.max(0, ...days.map(r => r.baseXp)),
      examsGuarded, perfectPond: clearedRuns.length,
    };
  }

  return { need, levelOf, ledger, award, reverse, active, balance, reconcile, sum, isReversed,
    recordTask, undoTask, recordHabit, undoHabit, events, runs, longestRun, currentRun, dayTable, metrics, dstr, shift, diff, parse };
});
