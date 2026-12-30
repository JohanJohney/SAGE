/* History: search, filters, sort, hide, and permanent delete with recalculation (pure).
 *
 * Two ways to remove a past task:
 *   hide   - the default. The record disappears from History but every XP point, streak, achievement and statistic stays.
 *   delete - permanent. The record is removed and what it earned is taken back (XP, Day Cleared if the day is now empty,
 *            daily-quest rewards that depended on it). Achievements already earned stay earned.
 * Removing one past record never touches active or scheduled tasks, even ones with the same title.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./progress.js'), require('./quests.js'), require('./tasks.js'));
  else root.SageHistory = factory(root.SageProgress, root.SageQuests, root.SageTasks);
})(typeof self !== 'undefined' ? self : this, function (P, Q, Tasks) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const PRI = ['Urgent & Important', 'Important', 'Urgent', 'Neither'];
  const noon = d => new Date(d + 'T12:00:00');
  const catName = (s, id) => ((s.categories || []).find(c => c.id === id) || {}).name || 'Uncategorized';
  const courseOf = (s, it) => (it.courseId && Object.keys(it).length ? '' : '') || ((s.courses || []).find(c => c.id === it.course) || {}).name || it.courseName || '';

  /* ---------------- rows ---------------- */
  function rows(s, now = new Date()) {
    const out = []; const hidden = new Set(s.hiddenHistory || []); const today = P.dstr(now);
    (s.history || []).forEach(h => {
      const day = { cleared: !!h.cleared, left: h.left || 0 };
      if (Array.isArray(h.items) && h.items.length) {
        for (const it of h.items) out.push({ key: `${h.date}#${it.id}`, date: h.date, source: 'history', legacy: false, id: it.id, title: it.title, desc: it.desc || '', notes: it.notes || '', subs: it.subs || [], tag: it.tag, est: it.est,
          cat: it.cat || null, catName: catName(s, it.cat), course: it.course || null, courseName: courseOf(s, it), rolled: it.rolled || 0, xp: it.xp ?? null, status: 'completed', deadline: it.deadline || null, hidden: hidden.has(`${h.date}#${it.id}`), day });
      } else (h.done || []).forEach((title, i) => out.push({ key: `${h.date}#t${i}:${title}`, date: h.date, source: 'history', legacy: true, id: null, title, desc: '', notes: '', subs: [], tag: null, est: null, cat: null, catName: '', course: null, courseName: '', rolled: 0, xp: null,
        status: 'completed', deadline: null, hidden: hidden.has(`${h.date}#t${i}:${title}`), day }));
    });
    for (const t of s.tasks || []) out.push({ key: `current#${t.id}`, date: s.day || today, source: 'current', legacy: false, id: t.id, title: t.title, desc: t.desc || '', notes: t.notes || '', subs: t.subs || [], tag: t.tag, est: t.est, cat: t.cat || null, catName: catName(s, t.cat),
      course: t.course || null, courseName: courseOf(s, t), rolled: t.rolled || 0, xp: null, status: t.done ? 'completed' : 'unfinished', deadline: t.deadline || null, missed: Tasks.missedDeadline(t, now), hidden: false, day: { cleared: (s.cleared || []).includes(s.day), left: null } });
    return out;
  }

  /* ---------------- search / filter / sort ---------------- */
  const hay = r => [r.title, r.desc, r.notes, r.catName, r.courseName, ...(r.subs || []).map(x => x.title)].join('\n').toLowerCase();
  function highlight(text, tokens) {
    const low = String(text).toLowerCase(), marks = [];
    for (const t of tokens) { let i = low.indexOf(t); while (i >= 0 && t) { marks.push([i, i + t.length]); i = low.indexOf(t, i + t.length); } }
    marks.sort((a, b) => a[0] - b[0]); const merged = [];
    for (const m of marks) { const l = merged[merged.length - 1]; if (l && m[0] <= l[1]) l[1] = Math.max(l[1], m[1]); else merged.push([...m]); }
    return merged;
  }
  function search(s, f = {}, sort = 'newest', now = new Date()) {
    const tokens = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean);
    let list = rows(s, now).filter(r => f.showHidden ? true : !r.hidden);
    if (f.showHidden === 'only') list = list.filter(r => r.hidden);
    if (f.from) list = list.filter(r => r.date >= f.from); if (f.to) list = list.filter(r => r.date <= f.to);
    const st = f.status || 'all';
    if (st === 'completed') list = list.filter(r => r.status === 'completed');
    else if (st === 'unfinished') list = list.filter(r => r.status === 'unfinished');
    else if (st === 'rolled') list = list.filter(r => r.rolled > 0);
    else if (st === 'missed') list = list.filter(r => r.missed || (r.deadline && r.status === 'completed' && false));
    if (f.tag !== undefined && f.tag !== null && f.tag !== '' && f.tag !== 'all') list = list.filter(r => r.tag === Number(f.tag));
    if (f.cat && f.cat !== 'all') list = list.filter(r => (f.cat === 'none' ? !r.cat : r.cat === f.cat));
    if (f.course && f.course !== 'all') list = list.filter(r => r.course === f.course);
    if (f.dayCleared === 'yes') list = list.filter(r => r.day.cleared); else if (f.dayCleared === 'no') list = list.filter(r => !r.day.cleared);
    if (tokens.length) list = list.filter(r => { const h = hay(r); return tokens.every(t => h.includes(t)); });
    list.forEach(r => { r.marks = tokens.length ? { title: highlight(r.title, tokens), desc: highlight(r.desc, tokens), notes: highlight(r.notes, tokens) } : null; });
    const by = {
      newest: (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title), oldest: (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
      xp: (a, b) => (b.xp ?? -1) - (a.xp ?? -1) || b.date.localeCompare(a.date), priority: (a, b) => (a.tag ?? 9) - (b.tag ?? 9) || b.date.localeCompare(a.date),
      rollovers: (a, b) => b.rolled - a.rolled || b.date.localeCompare(a.date),
    };
    return list.sort(by[sort] || by.newest);
  }

  /* ---------------- hide / restore ---------------- */
  function hide(state, key) { const s = clone(state); if (!rows(s).some(r => r.key === key && r.source === 'history')) return { ok: false, error: 'That record is not in History.' }; s.hiddenHistory = [...new Set([...(s.hiddenHistory || []), key])]; return { ok: true, state: s }; }
  function restore(state, key) { const s = clone(state); const n = (s.hiddenHistory || []).length; s.hiddenHistory = (s.hiddenHistory || []).filter(k => k !== key); return s.hiddenHistory.length === n ? { ok: false, error: 'That record is not hidden.' } : { ok: true, state: s }; }
  const hiddenList = (s, now) => search(s, { showHidden: 'only' }, 'newest', now);

  /* ---------------- permanent delete with recalculation ---------------- */
  function locate(s, key) {
    const date = key.split('#')[0]; const h = (s.history || []).find(x => x.date === date); if (!h) return null;
    if (Array.isArray(h.items) && h.items.length) { const id = key.slice(date.length + 1); const i = h.items.findIndex(it => it.id === id); return i < 0 ? null : { h, date, item: h.items[i], itemIndex: i }; }
    const m = key.slice(date.length + 1).match(/^t(\d+):(.*)$/s); if (!m) return null; const i = Number(m[1]);
    return (h.done || [])[i] === m[2] ? { h, date, legacyIndex: i } : null;
  }
  /** Applies the delete to a COPY and reports exactly what changed. Nothing is written until the caller saves `state`. */
  function deletePermanently(state, key, now = new Date()) {
    const s = clone(state); const loc = locate(s, key);
    if (!loc) return { ok: false, error: 'That record was not found in History (today\'s tasks are managed on the Today page).' };
    const { h, date } = loc; const report = { date, title: null, xpKnown: false, xpDelta: 0, dayClearedRemoved: false, clearedBonusReverted: 0, questChanges: [], eventsRemoved: 0, achievementsKept: Object.keys(s.achievements || {}).length };
    const xpBefore = s.xp;
    if (loc.item) {
      const it = loc.item; report.title = it.title; report.xpKnown = it.xp != null;
      h.items.splice(loc.itemIndex, 1); const ti = (h.done || []).indexOf(it.title); if (ti >= 0) h.done.splice(ti, 1);
      if (it.xp) { const take = Math.min(it.xp, Math.max(0, s.xp || 0)); h.xp = Math.max(0, (h.xp || 0) - it.xp); if (take) { P.award(s, { key: `histdel:${date}:${it.id}`, src: 'adjustment', ref: it.id, xp: -take, date: P.dstr(now), ts: +now }); s.xp -= take; } }
      for (const e of P.events(s)) if (e.type === 'task' && e.taskId === it.id && e.date === date && !e.undone) { e.undone = true; e.undoneAt = +now; report.eventsRemoved++; }
    } else {
      report.title = h.done[loc.legacyIndex]; h.done.splice(loc.legacyIndex, 1);                     // older records only kept the title: their XP cannot be recovered
    }
    s.hiddenHistory = (s.hiddenHistory || []).filter(k => k !== key);
    // the day can only stay "cleared" if something was actually done or is still planned
    const dayEmpty = (h.done || []).length === 0 && !(h.left > 0);
    if (h.cleared && dayEmpty) {
      h.cleared = false; s.cleared = (s.cleared || []).filter(d => d !== date); report.dayClearedRemoved = true;
      const tx = P.reverse(s, `cleared:${date}`, { date: P.dstr(now), ts: +now });
      if (tx) { s.xp = Math.max(0, s.xp + tx.xp); report.clearedBonusReverted = -tx.xp; }
      else { P.award(s, { key: `adj:cleared:${date}:${+now}`, src: 'adjustment', ref: date, xp: -50, date: P.dstr(now), ts: +now }); s.xp = Math.max(0, s.xp - 50); report.clearedBonusReverted = 50; }
      if (h.xp) h.xp = Math.max(0, h.xp - 50);
    }
    if (s.quests && s.quests[date]) { const r = Q.sync(s, noon(date)); report.questChanges = r.changes.map(c => ({ type: c.type, name: c.quest && c.quest.name, xp: c.xp })); }
    report.xpDelta = s.xp - xpBefore;
    return { ok: true, state: s, report };
  }
  /** Same calculation, but only the report (for the confirmation dialog). */
  const deletePreview = (state, key, now) => { const r = deletePermanently(state, key, now); return r.ok ? { ok: true, report: r.report } : r; };

  /* ---------------- copy / add again ---------------- */
  function copyText(r) {
    const lines = [r.title]; if (r.desc) lines.push('', r.desc); if (r.notes) lines.push('', 'Notes: ' + r.notes);
    if ((r.subs || []).length) lines.push('', ...r.subs.map(x => `[${x.done ? 'x' : ' '}] ${x.title}`));
    return lines.join('\n');
  }
  /** "Add again": a brand new open task. The history record and any active task with the same title are left alone. */
  function addAgain(state, key, now = new Date()) {
    const s = clone(state); const r = rows(s, now).find(x => x.key === key); if (!r) return { ok: false, error: 'Record not found.' };
    const t = { id: uid(), title: r.title, est: r.est || 30, tag: r.tag ?? 1, rolled: 0, done: false, cat: r.cat || null, desc: r.desc || '', notes: '', subs: (r.subs || []).map(x => ({ id: uid(), title: x.title, done: false })), deadline: null, course: r.course || null };
    s.tasks.push(t); return { ok: true, state: s, task: t };
  }

  return { rows, search, highlight, hide, restore, hiddenList, deletePreview, deletePermanently, copyText, addAgain, PRI };
});
