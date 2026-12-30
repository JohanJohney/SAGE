/* Achievements screen + today's quests. */
(function () {
  const { h, btn, ico, seg } = SageUI; const S = () => SageUI.read();
  const FILTERS = [['all', 'All'], ['unlocked', 'Unlocked'], ['locked', 'Locked'], ['Tasks', 'Tasks'], ['Streaks', 'Streaks'], ['Focus', 'Focus'], ['Academics', 'Academics'], ['Habits', 'Habits'], ['Recovery', 'Recovery'], ['Special', 'Special']];
  let filter = 'all', root = null;
  const date = iso => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

  function questsCard() {
    const q = SageApp.quests.today(); const done = q.filter(x => x.complete).length; const used = S().quests[SageUI.today()].rerolled;
    return h('div', { class: 'card' }, h('div', { class: 'chead' }, h('h2', null, 'Daily Quests'), h('span', { class: 'pill d-teal' }, `${done} of 3 today`)),
      ...q.map(x => h('div', { class: 'quest' + (x.complete ? ' done' : '') }, h('div', { class: 'qi' }, x.complete ? ico('check') : null), h('div', { class: 'grow' }, h('div', { class: 'tier' }, x.tier), h('b', { style: 'color:var(--h)' }, x.name), h('div', { class: 'mute' }, x.desc)),
        h('span', { class: 'mute' }, `${x.value}/${x.target}`), h('div', { class: 'bar' }, h('i', { style: `width:${100 * x.value / x.target}%` })), h('span', { class: 'pill xp2' }, `+${x.xp} XP`))),
      h('div', { class: 'row wrap', style: 'margin-top:10px' }, h('span', { class: 'mute grow' }, 'Quests are optional. They reset each day and never affect Day Cleared. Finishing all three adds a +15 XP bonus.'), btn('Reroll', () => { const r = SageApp.quests.reroll(); if (!r.ok) SageUI.toast(r.error); render(root); }, '', { disabled: used, title: used ? 'Already used today' : 'Swap the unfinished quests (once per day)' })));
  }
  function render(el) {
    root = el; const all = SageApp.achievements.all(); const got = all.filter(a => a.unlocked); const xp = got.reduce((n, a) => n + (S().achievements[a.id] ? S().achievements[a.id].xp || 0 : 0), 0);
    const list = all.filter(a => filter === 'all' ? true : filter === 'unlocked' ? a.unlocked : filter === 'locked' ? !a.unlocked : a.group === filter);
    const pct = Math.round(100 * got.length / all.length);
    root.replaceChildren(
      h('div', { class: 'pagehead' }, h('div', null, h('h1', null, 'Achievements'), h('div', { class: 'mute' }, 'Small wins, collected like lily pads on the pond.'))),
      h('div', { class: 'card' }, h('div', { class: 'row wrap' }, h('div', { class: 'grow' }, h('div', { class: 'num' }, `${got.length} of ${all.length}`), h('div', { class: 'mute' }, `${pct}% complete · ${xp} XP earned from achievements`)), ...['common', 'uncommon', 'rare', 'epic', 'legendary'].map(r => h('div', { style: 'text-align:center' }, h('span', { class: 'rar ' + r }, r), h('div', { class: 'num', style: 'font-size:20px' }, `${got.filter(a => a.rarity === r).length}/${all.filter(a => a.rarity === r).length}`)))), h('div', { class: 'bar', style: 'margin-top:12px' }, h('i', { style: `width:${pct}%` }))),
      questsCard(),
      h('div', { class: 'tabs', role: 'group', 'aria-label': 'Filter achievements' }, ...FILTERS.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(filter === v), onclick: () => { filter = v; render(root); } }, l))),
      list.length ? h('div', { class: 'tile-grid' }, ...list.map(a => h('div', { class: `card ach ${a.unlocked ? 'unlocked' : 'locked'} ${a.rarity}` }, SageUI.badge(a.group, a.rarity, !a.unlocked),
        h('div', { class: 'grow' }, h('h4', null, a.name), h('p', null, a.desc),
          a.unlocked ? h('div', { class: 'meta2' }, h('span', { class: 'rar ' + a.rarity }, a.rarity), h('span', { class: 'ok' }, `+${S().achievements[a.id].xp} XP · ${date(a.unlockedAt)}${S().achievements[a.id].retro ? ' · from your history' : ''}`))
            : h('div', null, h('div', { class: 'meta2', style: 'margin-bottom:6px' }, h('span', { class: 'rar ' + a.rarity }, a.rarity), h('span', { class: 'mute' }, `+${a.xp} XP · Locked`)), h('div', { class: 'row' }, h('div', { class: 'bar' }, h('i', { style: `width:${a.pct}%` })), h('span', { class: 'mute', style: 'font-size:12px;white-space:nowrap' }, a.target === 1 ? (a.pct ? '' : 'Not yet') : `${Math.floor(a.value).toLocaleString()} / ${a.target.toLocaleString()}`))))))) : h('div', { class: 'empty card' }, ico('trophy'), h('div', null, 'Nothing here yet. Keep going.')));
  }
  SageUI.registerView({ id: 'achievements', label: 'Achievements', icon: 'trophy', group: 'Progress', order: 1, render });
})();
