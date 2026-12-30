/* Export / import logic (pure: no fs, no DOM). Used by the main process and by unit tests.
 *
 * Merge policy (deliberately conservative, to avoid duplicate XP or rewards):
 *   - tasks, habits, exams, courses, semesters, sessions, categories are merged by stable id
 *   - history is merged by date
 *   - habit check-in days are unioned
 *   - XP balance, levels, streaks, achievements, quests and ledger of the CURRENT data are never changed by a merge
 *   - if the same id exists on both sides with different content, the CURRENT version is kept and the
 *     difference is reported as a conflict (the caller may choose "use imported" per record)
 *   "Replace" takes everything from the file.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./migrate.js'));
  else root.SageExport = factory(root.SageMigrate);
})(typeof self !== 'undefined' ? self : this, function (Migrate) {
  const clone = v => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  /* ---------------- JSON export ---------------- */
  function buildExport(state, { appVersion = '0.0.0', now = new Date() } = {}) {
    return { format: 'sage-export', formatVersion: 1, schemaVersion: Migrate.versionOf(state), appVersion, exportedAt: now.toISOString(), data: clone(state) };
  }

  /* ---------------- CSV ---------------- */
  /** Quote a cell and neutralise spreadsheet formulas (=, +, -, @, tab, CR at the start of TEXT cells). */
  function cell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    let s = String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(columns, rows) {
    const lines = [columns.map(cell).join(',')];
    for (const r of rows) lines.push(r.map(cell).join(','));
    return '﻿' + lines.join('\r\n') + '\r\n';       // BOM so Excel reads UTF-8 correctly
  }

  const PRI = ['Urgent & Important', 'Important', 'Urgent', 'Neither'];
  const catName = (s, id) => { const c = (s.categories || []).find(x => x.id === id); return c ? c.name : 'Uncategorized'; };
  const courseName = (s, id) => { const c = (s.courses || []).find(x => x.id === id); return c ? c.name : ''; };

  function tasksCsv(s) {
    const cols = ['Source', 'Date', 'Title', 'Status', 'Priority', 'Estimate (min)', 'Category', 'Course', 'Days rolled over', 'Deadline', 'Description', 'Notes', 'Subtasks done', 'Subtasks total'];
    const rows = [];
    for (const t of s.tasks || []) {
      const subs = t.subs || [];
      rows.push(['current', s.day || '', t.title, t.done ? 'done' : 'open', PRI[t.tag] || '', t.est || '', catName(s, t.cat), courseName(s, t.course), t.rolled || 0,
        t.deadline ? `${t.deadline.date}${t.deadline.time ? ' ' + t.deadline.time : ''}` : '', t.desc || '', t.notes || '', subs.filter(x => x.done).length, subs.length]);
    }
    for (const h of s.history || []) for (const title of h.done || []) rows.push(['history', h.date, title, 'done', '', '', '', '', '', '', '', '', '', '']);
    return toCsv(cols, rows);
  }
  function habitsCsv(s) {
    const rows = [];
    for (const h of s.habits || []) for (const d of [...(h.days || [])].sort()) rows.push([h.name, d, 'done']);
    return toCsv(['Habit', 'Date', 'Status'], rows);
  }
  function sessionsCsv(s) {
    const rows = (s.sessions || []).map(x => [x.date || '', x.start || '', x.end || '', Math.round((x.seconds || 0) / 60), x.kind || '', x.type || '', courseName(s, x.course), x.task || '', x.notes || '']);
    return toCsv(['Date', 'Start', 'End', 'Minutes', 'Kind', 'Type', 'Course', 'Task', 'Notes'], rows);
  }
  function statsCsv(s) {
    const rows = (s.history || []).map(h => [h.date, (h.done || []).length, h.left || 0, h.xp || 0, h.cleared ? 'yes' : 'no']);
    return toCsv(['Date', 'Tasks completed', 'Tasks left over', 'XP earned', 'Day cleared'], rows);
  }

  /* ---------------- import ---------------- */
  /** Parse + validate a file's text. Never throws. */
  function parseFile(text) {
    let f;
    try { f = JSON.parse(text); } catch (e) { return { ok: false, error: 'This file is not valid JSON, so it cannot be imported.' }; }
    if (!isObj(f) || (f.format !== 'sage-export' && f.format !== 'sage-backup') || !isObj(f.data)) return { ok: false, error: 'This is not a S.A.G.E. export or backup file.' };
    const m = Migrate.migrate(f.data);
    if (!m.ok) return { ok: false, error: m.error };
    const v = Migrate.validate(m.data);
    if (!v.ok) return { ok: false, error: 'The file contents are invalid: ' + v.problems.join('; ') };
    return { ok: true, data: m.data, meta: { format: f.format, exportedAt: f.exportedAt || f.createdAt || null, appVersion: f.appVersion || null, schemaVersion: f.schemaVersion || null } };
  }

  const ID_LISTS = ['tasks', 'habits', 'exams', 'courses', 'semesters', 'sessions', 'categories'];

  /** Work out what an import would do, without changing anything. */
  function plan(current, incoming, mode) {
    const out = { mode, lists: {}, history: { add: 0, skip: 0, conflict: 0 }, conflicts: [], totals: { add: 0, update: 0, conflict: 0, skip: 0 } };
    if (mode === 'replace') {
      for (const k of ID_LISTS) out.lists[k] = { incoming: (incoming[k] || []).length, current: (current[k] || []).length };
      out.replaceSummary = { currentXp: current.xp || 0, incomingXp: incoming.xp || 0 };
      return out;
    }
    for (const k of ID_LISTS) {
      const cur = new Map((current[k] || []).map(x => [x.id, x]));
      const r = { add: 0, skip: 0, conflict: 0, merged: 0 };
      for (const x of incoming[k] || []) {
        const c = cur.get(x.id);
        if (!c) r.add++;
        else if (same(c, x)) r.skip++;
        else if (k === 'habits') r.merged++;                      // habit days are unioned, never a conflict
        else { r.conflict++; out.conflicts.push({ list: k, id: x.id, label: x.title || x.name || x.course || x.id }); }
      }
      out.lists[k] = r;
    }
    const hist = new Set((current.history || []).map(h => h.date));
    for (const h of incoming.history || []) hist.has(h.date) ? out.history.skip++ : out.history.add++;
    for (const k of Object.keys(out.lists)) { const r = out.lists[k]; out.totals.add += r.add || 0; out.totals.skip += r.skip || 0; out.totals.conflict += r.conflict || 0; out.totals.update += r.merged || 0; }
    out.totals.add += out.history.add; out.totals.skip += out.history.skip;
    return out;
  }

  /** Produce the new state. resolutions: { [id]: 'useImported' } for conflicts (default keeps the current record). */
  function apply(current, incoming, mode, resolutions = {}) {
    if (mode === 'replace') { const d = clone(incoming); d.updated = Date.now(); return d; }
    const d = clone(current);
    for (const k of ID_LISTS) {
      d[k] = d[k] || [];
      const idx = new Map(d[k].map((x, i) => [x.id, i]));
      for (const x of incoming[k] || []) {
        if (!idx.has(x.id)) { d[k].push(clone(x)); idx.set(x.id, d[k].length - 1); continue; }
        const i = idx.get(x.id), c = d[k][i];
        if (same(c, x)) continue;
        if (k === 'habits') { c.days = [...new Set([...(c.days || []), ...(x.days || [])])].sort(); continue; }
        if (resolutions[x.id] === 'useImported') d[k][i] = clone(x);
      }
    }
    const hist = new Set((d.history || []).map(h => h.date));
    for (const h of incoming.history || []) if (!hist.has(h.date)) { d.history.push(clone(h)); hist.add(h.date); }
    d.history.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    d.updated = Date.now();
    return d;                                                    // xp, xpBase, ledger, achievements, quests, streaks untouched
  }

  /** Is an automatic export due? last/today are 'YYYY-MM-DD' (local dates). */
  function autoExportDue(frequency, last, today) {
    if (!['daily', 'weekly', 'monthly'].includes(frequency)) return false;
    if (!last) return true;
    if (last >= today) return false;
    const days = (new Date(today + 'T12:00:00') - new Date(last + 'T12:00:00')) / 864e5;
    if (frequency === 'daily') return days >= 1;
    if (frequency === 'weekly') return days >= 7;
    if (frequency === 'monthly') return today.slice(0, 7) !== last.slice(0, 7) && days >= 1;
    return false;
  }
  return { autoExportDue, buildExport, cell, toCsv, tasksCsv, habitsCsv, sessionsCsv, statsCsv, parseFile, plan, apply, ID_LISTS };
});
