/* Achievements: definitions + engine (pure).
 * Artwork/icons are not decided yet (design on hold): each achievement just carries a stable `id` the art will key on.
 * Rules: unlock once, pay XP once (ledger key "ach:<id>"), XP-based milestones use BASE task+habit XP only
 * (achievement/quest rewards can never chain into other XP milestones). If the work behind an achievement is undone or deleted so that
 * its requirement is no longer met, revoke() takes the achievement back and reverses its XP; earning it again pays it again.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./progress.js'));
  else root.SageAchievements = factory(root.SageProgress);
})(typeof self !== 'undefined' ? self : this, function (P) {
  const XP = { common: 10, uncommon: 25, rare: 50, epic: 100, legendary: 250 };
  // [id, name, description, rarity, group, metric, target]
  const T = [
    ['first-ripple', 'First Ripple', 'Complete your first task.', 'common', 'Tasks', 'tasksTotal', 1],
    ['little-guppy', 'Little Guppy', 'Complete 10 tasks.', 'common', 'Tasks', 'tasksTotal', 10],
    ['growing-koi', 'Growing Koi', 'Complete 50 tasks.', 'uncommon', 'Tasks', 'tasksTotal', 50],
    ['koi-keeper', 'Koi Keeper', 'Complete 100 tasks.', 'rare', 'Tasks', 'tasksTotal', 100],
    ['guardian-of-the-pond', 'Guardian of the Pond', 'Complete 500 tasks.', 'epic', 'Tasks', 'tasksTotal', 500],
    ['dragon-of-the-waters', 'Dragon of the Waters', 'Complete 1,000 tasks.', 'legendary', 'Tasks', 'tasksTotal', 1000],
    ['busy-little-frog', 'Busy Little Frog', 'Complete five tasks in one day.', 'common', 'Tasks', 'maxTasksInDay', 5],
    ['flowing-waters', 'Flowing Waters', 'Complete 10 tasks in one day.', 'uncommon', 'Tasks', 'maxTasksInDay', 10],
    ['the-great-current', 'The Great Current', 'Complete 15 tasks in one day.', 'rare', 'Tasks', 'maxTasksInDay', 15],

    ['a-calm-morning', 'A Calm Morning', 'Clear your first day.', 'common', 'Streaks', 'clearedTotal', 1],
    ['three-lily-pads', 'Three Lily Pads', 'Maintain a three-day cleared-day streak.', 'common', 'Streaks', 'clearedStreakBest', 3],
    ['lotus-bloom', 'Lotus Bloom', 'Maintain a seven-day cleared-day streak.', 'uncommon', 'Streaks', 'clearedStreakBest', 7],
    ['steady-current', 'Steady Current', 'Maintain a 14-day cleared-day streak.', 'rare', 'Streaks', 'clearedStreakBest', 14],
    ['moonlit-pond', 'Moonlit Pond', 'Maintain a 30-day cleared-day streak.', 'epic', 'Streaks', 'clearedStreakBest', 30],
    ['ancient-koi', 'Ancient Koi', 'Maintain a 100-day cleared-day streak.', 'legendary', 'Streaks', 'clearedStreakBest', 100],

    ['a-single-drop', 'A Single Drop', 'Complete your first Just Start session.', 'common', 'Focus', 'justStartSessions', 1],
    ['still-waters', 'Still Waters', 'Complete your first focus session.', 'common', 'Focus', 'focusSessions', 1],
    ['bamboo-grove', 'Bamboo Grove', 'Accumulate five hours of focused work.', 'uncommon', 'Focus', 'focusMinutes', 300],
    ['deep-waters', 'Deep Waters', 'Accumulate 25 hours of focused work.', 'rare', 'Focus', 'focusMinutes', 1500],
    ['master-of-stillness', 'Master of Stillness', 'Accumulate 100 hours of focused work.', 'epic', 'Focus', 'focusMinutes', 6000],
    ['zen-of-the-pond', 'Zen of the Pond', 'Accumulate 500 hours of focused work.', 'legendary', 'Focus', 'focusMinutes', 30000],

    ['young-scholar', 'Young Scholar', 'Complete your first academic task.', 'common', 'Academics', 'academicTasks', 1],
    ['ink-and-water', 'Ink and Water', 'Complete 25 academic tasks.', 'uncommon', 'Academics', 'academicTasks', 25],
    ['lotus-scholar', 'Lotus Scholar', 'Complete 100 academic tasks.', 'rare', 'Academics', 'academicTasks', 100],
    ['the-wise-heron', 'The Wise Heron', 'Accumulate 100 hours of studying.', 'epic', 'Academics', 'studyMinutes', 6000],
    ['exam-guardian', 'Exam Guardian', 'Complete all generated preparation tasks for one exam before its scheduled date.', 'rare', 'Academics', 'examsGuarded', 1],
    ['golden-scroll', 'Golden Scroll', 'Complete 500 academic tasks.', 'legendary', 'Academics', 'academicTasks', 500],

    ['new-seed', 'New Seed', 'Complete your first habit.', 'common', 'Habits', 'habitDone', 1],
    ['sprouting-bamboo', 'Sprouting Bamboo', 'Maintain a seven-day streak on one habit.', 'uncommon', 'Habits', 'habitStreakMax', 7],
    ['flourishing-garden', 'Flourishing Garden', 'Maintain a 30-day streak on one habit.', 'rare', 'Habits', 'habitStreakMax', 30],
    ['evergreen', 'Evergreen', 'Maintain a 100-day streak on one habit.', 'epic', 'Habits', 'habitStreakMax', 100],
    ['garden-keeper', 'Garden Keeper', 'Complete every scheduled habit for seven consecutive days.', 'rare', 'Habits', 'gardenKeeper', 7],

    ['against-the-current', 'Against the Current', 'Complete an overdue task.', 'common', 'Recovery', 'overdueDone', 1],
    ['clearing-the-pond', 'Clearing the Pond', 'Complete five previously rolled-over tasks.', 'uncommon', 'Recovery', 'overdueDone', 5],
    ['fresh-waters', 'Fresh Waters', 'Complete seven consecutive planned days without rolling over any tasks.', 'rare', 'Recovery', 'noRolloverRun', 7],

    ['morning-dew', 'Morning Dew', 'Complete a task before 9 AM local time.', 'common', 'Special', 'earlyTask', true],
    ['golden-scales', 'Golden Scales', 'Earn 100 base task and habit XP in one day.', 'uncommon', 'Special', 'baseXpBestDay', 100],
    ['waterfall', 'Waterfall', 'Earn 250 base task and habit XP in one day.', 'rare', 'Special', 'baseXpBestDay', 250],
    ['perfect-pond', 'Perfect Pond', 'Complete every required task and habit for seven consecutive days.', 'rare', 'Special', 'perfectPond', 7],
    ['legend-of-the-pond', 'Legend of the Pond', 'Reach the Legend level.', 'legendary', 'Special', 'level', 20],
  ];
  const DEFS = T.map(([id, name, desc, rarity, group, metric, target]) => ({ id, name, desc, rarity, group, metric, target, xp: XP[rarity] }));
  const byId = Object.fromEntries(DEFS.map(d => [d.id, d]));

  const value = (def, m) => { const v = m[def.metric]; return typeof v === 'boolean' ? (v ? 1 : 0) : (v || 0); };
  const targetOf = def => (def.target === true ? 1 : def.target);

  /** Progress for every achievement (for a future Achievements screen). */
  function progressAll(s, now = new Date()) {
    const m = P.metrics(s, now); const got = s.achievements || {};
    return DEFS.map(d => { const v = value(d, m), tg = targetOf(d); return { ...d, value: Math.min(v, tg), target: tg, pct: Math.min(100, Math.round(100 * v / tg)), unlocked: !!got[d.id], unlockedAt: got[d.id] ? got[d.id].at : null }; });
  }

  /** Unlock whatever is newly earned. Mutates `s` (achievements, ledger, xp) and returns the unlocked list. */
  function evaluate(s, now = new Date(), { retro = false } = {}) {
    s.achievements = s.achievements || {};
    const unlocked = [];
    for (let pass = 0; pass < 5; pass++) {                           // XP from one unlock can lift the level; bounded loop
      const m = P.metrics(s, now); let any = false;
      for (const d of DEFS) {
        if (s.achievements[d.id]) continue;
        if (value(d, m) < targetOf(d)) continue;
        const tx = P.award(s, { key: 'ach:' + d.id, src: 'achievement', ref: d.id, xp: d.xp, date: P.dstr(now), ts: +now, meta: retro ? { retro: true } : null });
        s.achievements[d.id] = { at: now.toISOString(), xp: d.xp, retro: !!retro, tx: tx ? tx.id : null };
        if (tx) { s.xp = Math.max(0, (s.xp || 0) + d.xp); s.dayXp = Math.max(0, (s.dayXp || 0) + d.xp); }
        unlocked.push({ ...d, retro }); any = true;
      }
      if (!any) break;
    }
    return unlocked;
  }

  /** Take back achievements whose requirement is no longer met. Mutates `s` and returns the revoked list. */
  function revoke(s, now = new Date()) {
    const gone = []; if (!s.achievements) return gone;
    for (let pass = 0; pass < 5; pass++) {                          // losing XP can lower the level, so look again
      const m = P.metrics(s, now); let any = false;
      for (const d of DEFS) {
        if (!s.achievements[d.id] || value(d, m) >= targetOf(d)) continue;
        const tx = P.reverse(s, 'ach:' + d.id, { date: P.dstr(now), ts: +now });
        delete s.achievements[d.id];
        if (tx) { s.xp = Math.max(0, (s.xp || 0) + tx.xp); s.dayXp = Math.max(0, (s.dayXp || 0) + tx.xp); }
        gone.push({ ...d }); any = true;
      }
      if (!any) break;
    }
    return gone;
  }

  return { DEFS, byId, XP, value, progressAll, evaluate, revoke };
});
