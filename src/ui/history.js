/* History: search, filters, details, and hide / permanent delete. */
(function () {
  const { h, btn, ico, modal, field } = SageUI; const S = () => SageUI.read();
  const blank = () => ({ q: '', from: '', to: '', status: 'all', tag: 'all', cat: 'all', course: 'all', dayCleared: 'all', showHidden: false });
  let f = blank(), sort = 'newest', shown = 60, open = new Set(), root = null, menu = null;

  const marked = (text, ranges) => { if (!ranges || !ranges.length) return text; const out = []; let at = 0; for (const [a, b] of ranges) { if (a > at) out.push(text.slice(at, a)); out.push(h('mark', null, text.slice(a, b))); at = b; } if (at < text.length) out.push(text.slice(at)); return out; };
  document.addEventListener('click', () => { if (menu) { menu.remove(); menu = null; } });

  async function deleteDialog(row) {
    modal('Remove This Record?', (body, close) => {
      const mode = { v: 'hide' }; const prev = h('div', { class: 'card flat stack', hidden: true });
      const preview = () => { const r = SageApp.history.preview(row.key); prev.replaceChildren(h('h2', { class: 'sm' }, 'What would change'), ...(r.ok ? [
        h('div', { class: 'kv' }, h('span', null, 'XP'), h('b', { class: r.report.xpDelta < 0 ? 'red' : '' }, r.report.xpKnown || r.report.xpDelta ? `${r.report.xpDelta} XP` : 'Unknown for older records (no change)')),
        r.report.dayClearedRemoved ? h('div', { class: 'kv' }, h('span', null, 'Day Cleared'), h('b', { class: 'red' }, `Removed from ${r.report.date}${r.report.clearedBonusReverted ? ` (-${r.report.clearedBonusReverted} XP bonus)` : ''}; your streak is recalculated`)) : null,
        r.report.questChanges.length ? h('div', { class: 'kv' }, h('span', null, 'Daily quest rewards'), h('b', { class: 'red' }, r.report.questChanges.map(c => `${c.name || 'Bonus'} ${c.xp}`).join(', '))) : null,
        h('div', { class: 'kv' }, h('span', null, 'Achievements'), h('b', null, `All ${r.report.achievementsKept} you earned stay unlocked`)),
        h('div', { class: 'mute' }, 'A safety backup is made first. Records, streaks and statistics are recalculated from what remains.')] : [h('div', { class: 'red' }, r.error)])); };
      const opt = (v, title, desc, checked) => h('label', { class: 'opt' }, Object.assign(h('input', { type: 'radio', name: 'delmode' }), { checked, onchange: () => { mode.v = v; prev.hidden = v === 'hide'; if (v === 'delete') preview(); } }), h('div', null, h('b', null, title), h('span', null, desc)));
      body.append(h('div', { class: 'mute' }, `"${row.title}" from ${row.date}`),
        opt('hide', 'Remove From History', 'Hide it from this list. Everything it earned stays: XP, streaks, achievements and statistics. You can restore it later.', true),
        opt('delete', 'Permanently Delete And Recalculate', 'Delete the record for good and take back what it earned (XP, and Day Cleared if the day is now empty).', false), prev,
        h('div', { class: 'row wrap', style: 'justify-content:flex-end' }, btn('Cancel', close), btn('Confirm', async () => {
          if (mode.v === 'hide') { const r = SageApp.history.hide(row.key); if (!r.ok) return SageUI.toast(r.error); close(); SageUI.toast('Removed from History'); }
          else { const r = await SageApp.history.remove(row.key); if (!r.ok) return SageUI.toast(r.error); close(); SageUI.toast(`Deleted. XP change: ${r.report.xpDelta}`); }
          paint();
        }, 'go')));
    });
  }
  function detail(r) {
    const s = S(); const subs = (r.subs || []).length ? h('div', { class: 'sublist' }, ...r.subs.map(x => h('div', { class: 'row' }, h('span', { class: x.done ? 'ok' : 'mute' }, x.done ? '✓' : '○'), h('span', null, x.title)))) : null;
    return h('div', { class: 'details', style: 'margin:10px 0 0 4px' },
      r.desc ? h('div', null, h('label', null, 'Description'), h('div', null, marked(r.desc, r.marks && r.marks.desc))) : null,
      r.notes ? h('div', null, h('label', null, 'Notes'), h('div', { class: 'linkified' }, ...(r.marks && (r.marks.notes || []).length ? [].concat(marked(r.notes, r.marks.notes)) : (SageUI.linkify ? SageUI.linkify(r.notes) : [r.notes])))) : null, subs ? h('div', null, h('label', null, 'Steps'), subs) : null,
      h('div', { class: 'row wrap mute' }, r.deadline ? h('span', null, `Deadline ${r.deadline.date}${r.deadline.time ? ' ' + r.deadline.time : ''}`) : null, r.est ? h('span', null, SageUI.ESTL[r.est]) : null, r.xp != null ? h('span', null, `${r.xp} XP`) : null, r.day && r.day.cleared ? h('span', { class: 'ok' }, 'Day cleared') : null, r.legacy ? h('span', null, 'Older record: only the title was kept') : null),
      !r.desc && !r.notes && !subs ? h('div', { class: 'mute' }, 'No extra details were saved for this task.') : null);
  }
  function actionsMenu(r, anchor) {
    if (menu) menu.remove(); const m = h('div', { class: 'card flat', style: 'position:absolute;z-index:30;padding:6px;min-width:210px;border-radius:16px' });
    const item = (l, fn, cls) => m.append(btn(l, e => { e.stopPropagation(); m.remove(); menu = null; fn(); }, 'ghost ' + (cls || ''), { style: 'width:100%;justify-content:flex-start;text-align:left;border:0' }));
    item('View Details', () => { open.has(r.key) ? open.delete(r.key) : open.add(r.key); paint(); });
    item('Copy Task', async () => { const t = SageApp.history.copy(r.key); try { await navigator.clipboard.writeText(t); SageUI.toast('Copied'); } catch (e) { SageUI.toast('Could not copy'); } });
    item('Add Again', () => { const x = SageApp.history.addAgain(r.key); SageUI.toast(x.ok ? 'Added as a new task' : x.error); });
    if (r.hidden) item('Restore To History', () => { SageApp.history.restore(r.key); paint(); });
    else if (r.source === 'history') item('Delete From History', () => deleteDialog(r), 'dng');
    const b = anchor.getBoundingClientRect(); m.style.top = (b.bottom + scrollY + 4) + 'px'; m.style.left = Math.max(8, b.right + scrollX - 210) + 'px'; document.body.append(m); menu = m;
  }
  /** A short excerpt around the first highlighted match, shown when the match is not in the title. */
  const excerpt = (text, ranges, label) => { if (!ranges || !ranges.length) return null; const [a, b] = ranges[0]; const from = Math.max(0, a - 28), to = Math.min(text.length, b + 40); const sub = ranges.filter(x => x[0] >= from && x[1] <= to).map(x => [x[0] - from, x[1] - from]);
    return h('span', { class: 'mute', style: 'text-transform:none' }, label + ': ' + (from ? '...' : ''), ...[].concat(marked(text.slice(from, to), sub)), to < text.length ? '...' : ''); };
  function row(r) {
    const cat = r.catName && r.catName !== 'Uncategorized' ? r.catName : '';
    const dots = h('button', { type: 'button', class: 'dots', 'aria-label': 'Actions for ' + r.title, onclick: e => { e.stopPropagation(); actionsMenu(r, e.currentTarget); } }, ico('dots'));
    const el = h('div', { class: 'task' + (r.status === 'completed' ? ' done' : ''), 'data-pri': r.tag ?? 3, style: r.hidden ? 'opacity:.6' : '' },
      h('div', { class: 'trow' }, h('div', { class: 'grow' }, h('div', { class: 'ttl', style: r.status === 'completed' ? 'text-decoration:none;color:var(--h)' : '' }, marked(r.title, r.marks && r.marks.title)),
        h('div', { class: 'sub' }, h('span', null, r.date), r.tag != null ? h('span', { class: 'pill p' + r.tag }, ico(['bolt', 'star', 'clock', 'dot'][r.tag]), SageUI.TAGS[r.tag]) : null, h('span', { class: 'pill ' + (r.status === 'completed' ? 'd-teal' : 'd-amber') }, r.status === 'completed' ? 'Completed' : 'Unfinished'),
          r.rolled ? h('span', { class: 'red' }, `Rolled over ${r.rolled} day${r.rolled > 1 ? 's' : ''}`) : null, r.missed ? h('span', { class: 'pill d-overdue' }, 'Missed deadline') : null, cat ? h('span', null, cat) : null, r.courseName ? h('span', null, r.courseName) : null,
          r.xp != null ? h('span', { class: 'ok' }, `+${r.xp} XP`) : null, r.hidden ? h('span', { class: 'pill d-neutral' }, 'Hidden') : null),
        r.marks && !(r.marks.title || []).length ? h('div', { class: 'sub' }, excerpt(r.desc, r.marks.desc, 'In description'), excerpt(r.notes, r.marks.notes, 'In notes')) : null), dots),
      open.has(r.key) ? detail(r) : null);
    el.querySelector('.trow').style.cursor = 'pointer'; el.querySelector('.trow').onclick = () => { open.has(r.key) ? open.delete(r.key) : open.add(r.key); paint(); };
    return el;
  }
  function paint() {
    if (!root) return; const s = S();
    const res = SageApp.history.search(f, sort); const keepFocus = document.activeElement && document.activeElement.id === 'hq';
    const q = h('input', { id: 'hq', type: 'search', placeholder: 'Search tasks, notes, steps, courses...', value: f.q, 'aria-label': 'Search history' }); let tm; q.oninput = () => { f.q = q.value; clearTimeout(tm); tm = setTimeout(() => { shown = 60; paint(); }, 200); };
    const sel = (key, label, opts) => { const e = h('select', { 'aria-label': label }, ...opts.map(([v, l]) => h('option', { value: v }, l))); e.value = f[key]; e.onchange = () => { f[key] = e.value; shown = 60; paint(); }; return field(label, e); };
    const date = (key, label) => { const e = h('input', { type: 'date', value: f[key], 'aria-label': label }); e.onchange = () => { f[key] = e.value; paint(); }; return field(label, e); };
    const sortSel = h('select', { 'aria-label': 'Sort by' }, ...[['newest', 'Newest'], ['oldest', 'Oldest'], ['xp', 'Highest XP'], ['priority', 'Priority'], ['rollovers', 'Most Rollovers']].map(([v, l]) => h('option', { value: v }, l))); sortSel.value = sort; sortSel.onchange = () => { sort = sortSel.value; paint(); };
    const hiddenCount = (s.hiddenHistory || []).length;
    const groups = {}; for (const r of res.slice(0, shown)) (groups[r.date] = groups[r.date] || []).push(r);
    root.replaceChildren(h('div', { class: 'pagehead' }, h('div', null, h('h1', null, 'History'), h('div', { class: 'mute' }, `${res.length} record${res.length === 1 ? '' : 's'} match${res.length === 1 ? 'es' : ''}`))),
      h('div', { class: 'card stack' }, h('div', { class: 'row wrap' }, h('div', { class: 'grow', style: 'min-width:240px' }, q), field('Sort', sortSel)),
        h('div', { class: 'fgrid' }, date('from', 'From'), date('to', 'To'), sel('status', 'Status', [['all', 'All'], ['completed', 'Completed'], ['unfinished', 'Unfinished'], ['rolled', 'Rolled Over'], ['missed', 'Missed Deadline']]),
          sel('tag', 'Priority', [['all', 'All'], ...SageUI.TAGS.map((l, i) => [String(i), l])]), sel('cat', 'Category', [['all', 'All'], ['none', 'Uncategorized'], ...s.categories.map(c => [c.id, c.name])]),
          sel('course', 'Course', [['all', 'All'], ...(s.courses || []).map(c => [c.id, c.code || c.name])]), sel('dayCleared', 'Day', [['all', 'All'], ['yes', 'Day Cleared'], ['no', 'Day Not Cleared']])),
        h('div', { class: 'row wrap' }, h('label', { class: 'row', style: 'cursor:pointer' }, h('span', { class: 'switch' }, Object.assign(h('input', { type: 'checkbox', 'aria-label': 'Show hidden records' }), { checked: !!f.showHidden, onchange: e => { f.showHidden = e.target.checked; paint(); } }), h('i')), h('span', null, `Show Hidden (${hiddenCount})`)), h('span', { class: 'grow' }), btn('Clear Filters', () => { f = blank(); sort = 'newest'; shown = 60; paint(); }))),
      res.length ? h('div', { class: 'stack' }, ...Object.entries(groups).map(([d, list]) => h('div', { class: 'card flat' }, h('div', { class: 'chead' }, h('h2', { style: 'font-size:18px' }, new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })), list[0].day && list[0].day.cleared ? h('span', { class: 'pill d-teal' }, 'Day Cleared') : null), ...list.map(row))),
        res.length > shown ? btn(`Show More (${res.length - shown})`, () => { shown += 60; paint(); }, 'big') : null)
        : h('div', { class: 'card empty' }, ico('history'), h('div', null, S().history.length || S().tasks.length ? 'Nothing matches. Try clearing the filters.' : 'Your finished days show up here starting tomorrow.')));
    if (keepFocus) { const n = root.querySelector('#hq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  }
  function render(el) { root = el; if (SageUI.historyPreset) { f = Object.assign(blank(), SageUI.historyPreset); SageUI.historyPreset = null; shown = 60; } paint(); }
  SageUI.registerView({ id: 'history', render });
})();
