/* Task-level logic: deadlines, subtasks, categories. Pure functions, no DOM, no fs.
 *
 * Deadlines are independent of the day a task is scheduled/rolled to, and are NEVER moved automatically.
 * A date-only deadline means "end of that local calendar day".
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SageTasks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const clone = v => JSON.parse(JSON.stringify(v));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const MIN = 60e3, HOUR = 36e5, DAY = 864e5;

  /* ======================= deadlines ======================= */
  function parseLocal(date, time) {
    const [y, m, d] = date.split('-').map(Number);
    if (!y || !m || !d) return null;
    if (time) { const [hh, mm] = time.split(':').map(Number); return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0); }
    return new Date(y, m - 1, d, 23, 59, 59, 999);                  // date-only = end of the local day
  }
  function deadlineMoment(dl) { return dl && dl.date ? parseLocal(dl.date, dl.time || null) : null; }
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const calendarDaysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);   // DST-safe

  /** Visual urgency state (neutral < teal < amber < orange < overdue) and a human label. */
  function describe(dl, now = new Date()) {
    const due = deadlineMoment(dl);
    if (!due) return null;
    const ms = due - now;
    const timed = !!dl.time;
    if (ms < 0) {
      const mins = Math.floor(-ms / MIN), hrs = Math.floor(-ms / HOUR), days = calendarDaysBetween(due, now);
      let label;
      if (timed && hrs < 24) label = hrs >= 1 ? `Overdue by ${hrs} hour${hrs > 1 ? 's' : ''}` : `Overdue by ${Math.max(1, mins)} minute${mins > 1 ? 's' : ''}`;
      else label = `Overdue by ${Math.max(1, days)} day${days > 1 ? 's' : ''}`;
      return { state: 'overdue', label, ms, overdue: true };
    }
    const days = calendarDaysBetween(now, due);
    let state, label;
    if (timed && ms < DAY) {
      const hrs = Math.floor(ms / HOUR), mins = Math.max(1, Math.ceil(ms / MIN));
      label = hrs >= 1 ? `Due in ${hrs} hour${hrs > 1 ? 's' : ''}` : `Due in ${mins} minute${mins > 1 ? 's' : ''}`;
      state = 'orange';
    } else if (days === 0) { label = 'Due today'; state = 'orange'; }
    else if (days === 1) { label = 'Due tomorrow'; state = timed && ms < DAY ? 'orange' : 'amber'; }
    else { label = `Due in ${days} days`; state = days > 7 ? 'neutral' : days >= 3 ? 'teal' : 'amber'; }
    if (!timed && days === 1 && ms < DAY) state = 'orange';        // less than 24h to the end of tomorrow's... still amber by rule
    return { state, label, ms, overdue: false };
  }

  /** A deadline is "missed" only when it has passed and the task is not done (rolling over is separate). */
  const missedDeadline = (task, now = new Date()) => { const m = deadlineMoment(task.deadline); return !!(m && !task.done && m < now); };

  const OFFSETS = { '7d': 7 * DAY, '3d': 3 * DAY, '24h': DAY, '1h': HOUR };
  /** Which deadline reminders should fire now? Never repeats (uses the `sent` map) and sends only the
   *  tightest threshold already reached, so a late launch does not spam a pile of old reminders. */
  function dueReminders(tasks, now, offsets, sent = {}) {
    const out = [];
    const list = (offsets || []).filter(o => OFFSETS[o]).sort((a, b) => OFFSETS[a] - OFFSETS[b]);   // tightest first
    for (const t of tasks) {
      if (t.done) continue;
      const due = deadlineMoment(t.deadline); if (!due || due <= now) continue;
      const reached = list.filter(o => now >= new Date(due - OFFSETS[o]));
      if (!reached.length) continue;
      const tight = reached[0];
      const key = `${t.id}:${tight}:${t.deadline.date}${t.deadline.time || ''}`;
      if (sent[key]) continue;
      // mark every looser threshold as sent too, so they never fire later
      const keys = reached.map(o => `${t.id}:${o}:${t.deadline.date}${t.deadline.time || ''}`);
      out.push({ taskId: t.id, title: t.title, offset: tight, key, keys, label: describe(t.deadline, now).label });
    }
    return out;
  }

  /** Validate a deadline input. */
  function validDeadline(dl) {
    if (dl === null || dl === undefined) return true;
    if (!dl.date || !/^\d{4}-\d{2}-\d{2}$/.test(dl.date)) return false;
    const m = parseLocal(dl.date, null);
    if (!m || Number.isNaN(+m) || m.getFullYear() !== +dl.date.slice(0, 4) || m.getMonth() + 1 !== +dl.date.slice(5, 7)) return false;   // rejects 2026-02-31
    if (dl.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dl.time)) return false;
    return true;
  }

  /* ======================= subtasks ======================= */
  const subs = t => (Array.isArray(t.subs) ? t.subs : []);
  const withSubs = (t, list) => ({ ...t, subs: list });
  function addSub(t, title) { title = String(title || '').trim().slice(0, 160); if (!title) return t; return withSubs(t, [...subs(t), { id: uid(), title, done: false }]); }
  function renameSub(t, id, title) { title = String(title || '').trim().slice(0, 160); if (!title) return t; return withSubs(t, subs(t).map(s => s.id === id ? { ...s, title } : s)); }
  function removeSub(t, id) { return withSubs(t, subs(t).filter(s => s.id !== id)); }
  function toggleSub(t, id) { return withSubs(t, subs(t).map(s => s.id === id ? { ...s, done: !s.done } : s)); }
  function moveSub(t, id, toIndex) {
    const list = [...subs(t)]; const i = list.findIndex(s => s.id === id); if (i < 0) return t;
    const [x] = list.splice(i, 1); list.splice(Math.max(0, Math.min(list.length, toIndex)), 0, x); return withSubs(t, list);
  }
  const progress = t => { const l = subs(t); return { done: l.filter(s => s.done).length, total: l.length }; };
  /** Finishing a parent with open subtasks needs confirmation; finishing the last subtask only PROMPTS (never auto-completes). */
  function completionCheck(t) { const p = progress(t); return { needsConfirm: p.total > p.done, unfinished: p.total - p.done, allSubsDone: p.total > 0 && p.done === p.total }; }

  /* ======================= categories ======================= */
  const catId = n => String(n).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'category';
  function addCategory(list, name, { color = null, icon = null } = {}) {
    name = String(name || '').trim().slice(0, 40); if (!name) return { ok: false, error: 'Give the category a name.' };
    if (list.some(c => c.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'A category with that name already exists.' };
    let id = catId(name), n = 2; while (list.some(c => c.id === id)) id = catId(name) + '-' + n++;
    return { ok: true, list: [...list, { id, name, builtin: false, color, icon }], id };
  }
  function renameCategory(list, id, name) {
    name = String(name || '').trim().slice(0, 40); if (!name) return { ok: false, error: 'Give the category a name.' };
    if (list.some(c => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) return { ok: false, error: 'A category with that name already exists.' };
    return { ok: true, list: list.map(c => c.id === id ? { ...c, name } : c) };
  }
  const recolorCategory = (list, id, color, icon) => list.map(c => c.id === id ? { ...c, color: color === undefined ? c.color : color, icon: icon === undefined ? c.icon : icon } : c);
  /** Deleting a category never deletes tasks: they become Uncategorized (cat = null), history keeps the old name. */
  function deleteCategory(state, id) {
    const s = clone(state); const gone = (s.categories || []).find(c => c.id === id); if (!gone) return { ok: false, error: 'Category not found.', state };
    s.categories = s.categories.filter(c => c.id !== id);
    let moved = 0;
    for (const t of s.tasks || []) if (t.cat === id) { t.cat = null; t.catName = gone.name; moved++; }
    return { ok: true, state: s, moved };
  }
  /** Course tasks default to Academics unless the user picked something else. */
  function defaultCategory(task, categories) { if (task.cat) return task.cat; if (task.course || task.exam) return (categories || []).some(c => c.id === 'academics') ? 'academics' : null; return null; }
  const isAcademic = t => t.cat === 'academics' || !!t.course || !!t.exam;

  return { deadlineMoment, describe, missedDeadline, dueReminders, validDeadline, parseLocal, calendarDaysBetween, OFFSETS,
    addSub, renameSub, removeSub, toggleSub, moveSub, progress, completionCheck,
    addCategory, renameCategory, recolorCategory, deleteCategory, defaultCategory, isAcademic };
});
