/* Daily quests (pure). Three optional quests per local day: easy / medium / challenging.
 * Rewards go through the XP ledger, keyed per day+quest, and are REVERSED if the objective stops being true
 * (e.g. a task is undone) and restored if it becomes true again, so nothing is ever paid twice.
 * Quests are optional: they never affect Day Cleared and nothing is lost for skipping them.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./progress.js'));
  else root.SageQuests = factory(root.SageProgress);
})(typeof self !== 'undefined' ? self : this, function (P) {
  const REWARD = { easy: 10, medium: 20, challenging: 35 }, ALL_BONUS = 15;
  const TIERS = ['easy', 'medium', 'challenging'];

  // requires(ctx) says whether the quest is realistically achievable today.
  const Q = [
    { id: 'morning-ripple', tier: 'easy', name: 'Morning Ripple', desc: 'Complete one task before noon.', metric: 'morningTasks', target: 1, requires: c => c.hour < 11 && c.openTasks >= 1 },
    { id: 'feed-the-koi', tier: 'easy', name: 'Feed the Koi', desc: 'Complete one habit.', metric: 'habitsToday', target: 1, requires: c => c.openHabits >= 1 },
    { id: 'first-splash', tier: 'easy', name: 'First Splash', desc: 'Complete a five-minute Just Start session.', metric: 'justStartToday', target: 1, requires: () => true },
    { id: 'clear-waters', tier: 'easy', name: 'Clear Waters', desc: 'Complete one important task.', metric: 'importantToday', target: 1, requires: c => c.openImportant >= 1 },

    { id: 'lily-pad-leap', tier: 'medium', name: 'Lily Pad Leap', desc: 'Complete three tasks.', metric: 'tasksToday', target: 3, requires: c => c.openTasks + c.doneToday >= 3 },
    { id: 'stillness', tier: 'medium', name: 'Stillness', desc: 'Accumulate 30 minutes of focused work.', metric: 'focusMinToday', target: 30, requires: () => true },
    { id: 'garden-care', tier: 'medium', name: 'Garden Care', desc: 'Complete three scheduled habits.', metric: 'habitsToday', target: 3, requires: c => c.habitCount >= 3 },
    { id: 'upstream', tier: 'medium', name: 'Upstream', desc: 'Complete one rolled-over task.', metric: 'overdueToday', target: 1, requires: c => c.openOverdue >= 1 },

    { id: 'three-ripples', tier: 'challenging', name: 'Three Ripples', desc: 'Complete three focus sessions.', metric: 'focusSessionsToday', target: 3, requires: () => true },
    { id: 'golden-current', tier: 'challenging', name: 'Golden Current', desc: 'Complete five tasks.', metric: 'tasksToday', target: 5, requires: c => c.openTasks + c.doneToday >= 5 },
    { id: 'deep-meditation', tier: 'challenging', name: 'Deep Meditation', desc: 'Accumulate 90 minutes of focused work.', metric: 'focusMinToday', target: 90, requires: () => true },
    { id: 'scholars-pond', tier: 'challenging', name: "Scholar's Pond", desc: 'Study for 60 minutes.', metric: 'studyMinToday', target: 60, requires: c => c.academic },
    { id: 'perfect-reflection', tier: 'challenging', name: 'Perfect Reflection', desc: 'Complete all required daily tasks and habits.', metric: 'clearedToday', target: 1, requires: c => !c.clearedToday && (c.openTasks + c.doneToday >= 1) },
  ];
  const byId = Object.fromEntries(Q.map(q => [q.id, q]));

  /* tiny seeded RNG so generation is stable for a given day + reroll counter */
  const hash = str => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  /** What does today realistically allow? */
  function context(s, now) {
    const date = P.dstr(now); const T = P.dayTable(s, date); const row = T[date] || {};
    const open = (s.tasks || []).filter(t => !t.done && (!t.due || t.due <= (s.day || date)));
    const habits = (s.habits || []).filter(h => !h.archived);
    const activeCourses = (s.courses || []).filter(c => !c.archived);
    return {
      date, hour: now.getHours(), openTasks: open.length, doneToday: row.tasks || 0,
      openImportant: open.filter(t => t.tag === 0 || t.tag === 1).length, openOverdue: open.filter(t => (t.rolled || 0) > 0).length,
      openHabits: habits.filter(h => !(h.days || []).includes(date)).length, habitCount: habits.length,
      academic: activeCourses.length > 0 || open.some(t => t.cat === 'academics' || t.course || t.exam),
      clearedToday: !!row.cleared,
    };
  }

  function questMetrics(s, now) {
    const date = P.dstr(now); const row = P.dayTable(s, date)[date] || {};
    return { morningTasks: row.morning || 0, tasksToday: row.tasks || 0, habitsToday: row.habits || 0, justStartToday: row.justStart || 0, importantToday: row.important || 0,
      overdueToday: row.overdueDone || 0, focusMinToday: Math.floor(row.focusMin || 0), focusSessionsToday: row.focusSessions || 0, studyMinToday: Math.floor(row.studyMin || 0), clearedToday: row.cleared ? 1 : 0 };
  }

  /** Choose one quest per tier. `avoid`: ids to prefer not to repeat (yesterday's, current ones when rerolling). */
  function generate(ctx, { seedN = 0, avoid = [], keep = {} } = {}) {
    const rand = rng(hash(ctx.date + '#' + seedN));
    const used = new Set(Object.values(keep).map(q => q.metric));
    const out = {};
    for (const tier of TIERS) {
      if (keep[tier]) { out[tier] = keep[tier]; continue; }
      const ok = Q.filter(q => q.tier === tier && q.requires(ctx) && !used.has(q.metric));
      const fresh = ok.filter(q => !avoid.includes(q.id));
      let pool = fresh.length ? fresh : ok;                           // fall back to repeats rather than leave a tier empty
      if (!pool.length) pool = Q.filter(q => q.tier === tier && q.requires(ctx));   // ...and relax the one-objective-per-day rule before ever leaving a tier empty
      if (!pool.length) pool = Q.filter(q => q.tier === tier && q.id === { easy: 'first-splash', medium: 'stillness', challenging: 'three-ripples' }[tier]);
      const pick = pool[Math.floor(rand() * pool.length)];
      out[tier] = { id: pick.id, tier, name: pick.name, desc: pick.desc, metric: pick.metric, target: pick.target, xp: REWARD[tier] };
      used.add(pick.metric);
    }
    return TIERS.map(t => out[t]);
  }

  /** Make sure `s.quests[today]` exists. Returns it. */
  function ensure(s, now) {
    s.quests = s.quests || {}; const date = P.dstr(now);
    if (s.quests[date]) return s.quests[date];
    const prev = Object.keys(s.quests).filter(d => d < date).sort().pop();
    const prevIds = prev ? s.quests[prev].list.map(q => q.id) : [];
    s.quests[date] = { list: generate(context(s, now), { seedN: 0, avoid: prevIds }), rerolled: false, done: {}, bonus: false };
    return s.quests[date];
  }

  /** One reroll per day: replaces quests that are not completed yet. */
  function reroll(s, now) {
    const day = ensure(s, now);
    if (day.rerolled) return { ok: false, error: 'You already used today\'s reroll.' };
    const mt = questMetrics(s, now);
    const keep = {}; for (const q of day.list) if ((mt[q.metric] || 0) >= q.target) keep[q.tier] = q;
    if (Object.keys(keep).length === 3) return { ok: false, error: 'All of today\'s quests are already complete.' };
    const before = day.list.map(q => q.id);
    day.list = generate(context(s, now), { seedN: 1, avoid: before, keep });
    day.rerolled = true;
    sync(s, now);
    return { ok: true, list: day.list };
  }

  /** Recalculate completion, pay or reverse rewards. Mutates s. Returns the changes. */
  function sync(s, now) {
    const day = ensure(s, now); const date = P.dstr(now); const mt = questMetrics(s, now);
    const changes = []; let delta = 0;
    day.done = day.done || {};
    for (const q of day.list) {
      const complete = (mt[q.metric] || 0) >= q.target; const key = `quest:${date}:${q.id}`;
      if (complete && !P.active(s, key)) {
        const tx = P.award(s, { key, src: 'quest', ref: q.id, xp: q.xp, date, ts: +now }); if (tx) { delta += q.xp; day.done[q.id] = +now; changes.push({ type: 'done', quest: q, xp: q.xp }); }
      } else if (!complete && P.active(s, key)) {
        const tx = P.reverse(s, key, { date, ts: +now }); if (tx) { delta += tx.xp; delete day.done[q.id]; changes.push({ type: 'undone', quest: q, xp: tx.xp }); }
      }
    }
    const allDone = day.list.length === 3 && day.list.every(q => (mt[q.metric] || 0) >= q.target); const bkey = `questbonus:${date}`;
    if (allDone && !P.active(s, bkey)) { const tx = P.award(s, { key: bkey, src: 'quest-bonus', xp: ALL_BONUS, date, ts: +now }); if (tx) { delta += ALL_BONUS; day.bonus = true; changes.push({ type: 'bonus', xp: ALL_BONUS }); } }
    else if (!allDone && P.active(s, bkey)) { const tx = P.reverse(s, bkey, { date, ts: +now }); if (tx) { delta += tx.xp; day.bonus = false; changes.push({ type: 'bonus-undone', xp: tx.xp }); } }
    if (delta) { s.xp = Math.max(0, (s.xp || 0) + delta); s.dayXp = Math.max(0, (s.dayXp || 0) + delta); }
    return { changes, delta };
  }

  /** For a future UI: today's quests with live progress. */
  function today(s, now) {
    const day = ensure(s, now); const mt = questMetrics(s, now);
    return day.list.map(q => ({ ...q, value: Math.min(mt[q.metric] || 0, q.target), complete: (mt[q.metric] || 0) >= q.target }));
  }

  return { REWARD, ALL_BONUS, DEFS: Q, byId, context, questMetrics, generate, ensure, reroll, sync, today };
});
