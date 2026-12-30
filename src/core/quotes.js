/* Motivational quotes: a local library of original messages (none are attributed to anyone).
 * No network, no external API. The daily pick is stable for the whole day and avoids recent repeats.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SageQuotes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const THEMES = ['discipline', 'consistency', 'focus', 'academic', 'procrastination', 'growth', 'rest', 'patience', 'nature', 'koi'];
  const RAW = {
    discipline: [
      'Discipline is a quiet promise you keep to yourself.', 'Do the next right thing, then the one after.', 'Motivation visits. Habit lives here.', 'Structure is a kindness to your future self.',
      'Intentions get you started. Routines carry you the rest of the way.', 'Choose the small hard thing now so the big hard thing never arrives.', 'A clear plan today saves a loud scramble tomorrow.',
      'Keep the rule even when the mood changes.', 'What you repeat, you become good at.', 'Freedom grows out of good boundaries.', 'Show up first. Feel ready later.' ],
    consistency: [
      'Steady effort travels further than bursts of intensity.', 'Small ripples become waves.', 'A little every day beats a lot once in a while.', 'Progress grows quietly.', 'Streaks are built one ordinary day at a time.',
      'The unremarkable days are doing the real work.', 'A bad day does not end a streak of good ones. Bend, then keep going.', 'Steady wins the long game.', 'Today counts, even if it is small.',
      'Repetition turns effort into ease.', 'Keep the pace you can keep.' ],
    focus: [
      'One task. One moment. One step.', 'The pond becomes clear when the water settles.', 'Attention is the one thing you can give only once.', 'Close the extra doors and walk through the one in front of you.',
      'Do one thing fully rather than five things halfway.', 'Quiet the noise and the work gets lighter.', 'What you give your attention to becomes your day.', 'Depth beats speed.', 'Set the timer. Let the rest wait.',
      'A single clear hour is worth a scattered day.', 'Begin with what matters most.' ],
    academic: [
      'Understanding is built, not found.', 'Every problem set is a rehearsal for a harder problem.', 'Ask the question you are afraid is too simple.', 'Study today so exam week can be calm.',
      'Mistakes in practice are cheaper than mistakes on the exam.', 'Teach it to someone, even an empty room, and you will know what you missed.', 'Reading is a conversation. Talk back.', 'Today\'s confusion is tomorrow\'s clarity.',
      'Notes you review are notes you own.', 'A good grade is a side effect of good habits.', 'Learn it once properly instead of five times badly.' ],
    procrastination: [
      'Begin before you feel ready.', 'You do not need to finish. You only need to start.', 'The first five minutes are the hardest. Everything after is momentum.', 'Done imperfectly beats waiting for perfect.',
      'Make the first step so small it is silly not to take it.', 'Dread is usually bigger than the task.', 'Open the document. That is the whole job for now.', 'Waiting for motivation is a plan that never starts.',
      'Break it down until it fits in one sitting.', 'Future you is counting on present you.', 'Put it on the list, then put it first.' ],
    growth: [
      'You are allowed to be a work in progress.', 'Growth is mostly invisible until it is not.', 'Everyone you admire once had to figure out the first step.', 'Be a little better than yesterday. That is enough.',
      'Failure is information, not a verdict.', 'Level up by showing up.', 'Comfort grows nothing. A little stretch grows everything.', 'You are building someone you will be proud to meet.', 'Curiosity is a form of progress.',
      'Skills are earned in the middle of being bad at them.', 'Look how far the small steps have taken you.' ],
    rest: [
      'Rest is part of the journey.', 'A rested mind solves what a tired one only worries at.', 'Stopping on purpose is a skill.', 'Recovery is not a reward for work. It is part of the work.', 'Sleep is the quiet half of studying.',
      'You cannot pour from an empty pond.', 'A short walk can untangle a long problem.', 'Pause without guilt.', 'Take the break, then take it back with full attention.', 'Slow down enough to hear yourself think.', 'Gentle days still count.' ],
    patience: [
      'Even the strongest current begins with a drop.', 'Good things take the time they take.', 'Trust the process while the results catch up.', 'Patience is progress that has not shown itself yet.', 'Roots grow before leaves do.',
      'You cannot rush a tide, but you can be ready for it.', 'Be as kind to your pace as you are to your goals.', 'Slow is still moving.', 'Plant today. Harvest later.', 'Hold steady. The view changes.', 'Unfinished does not mean impossible.' ],
    nature: [
      'Bamboo bends in the wind and keeps growing.', 'Rivers carve canyons by never giving up.', 'The mountain was climbed one step at a time.', 'Even a single seed contains a forest.', 'Rain nourishes what it cannot rush.',
      'Moonlight needs no hurry to reach the water.', 'The smallest stone can change a stream.', 'Dawn comes whether or not you are watching. Be ready for it.', 'Leaves fall so that something new has room.', 'Wind clears the sky. Let it clear your mind.', 'Mist lifts, and the path was there all along.' ],
    koi: [
      'A koi swims upstream and becomes a dragon.', 'The koi does not fight the pond. It moves through it.', 'Calm water shows the whole sky.', 'Lily pads rest on the surface because they are not afraid of the depth.', 'Each ripple starts as one small touch.',
      'The pond stays peaceful by letting things settle.', 'Gold scales are earned in ordinary water.', 'Swim your own lane.', 'The frog leaps because it first learned to wait.', 'Glide when you can, push when you must.', 'In the quiet pond, the smallest ripple is seen.' ],
  };
  const QUOTES = []; let n = 0;
  for (const theme of THEMES) for (const text of RAW[theme]) QUOTES.push({ id: 'q' + String(++n).padStart(3, '0'), theme, text });

  const hash = str => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const pad = x => String(x).padStart(2, '0');
  const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const byId = Object.fromEntries(QUOTES.map(q => [q.id, q]));
  const prefsOf = s => Object.assign({ on: true, categories: [] }, (s.settings && s.settings.quotes) || {});
  const pool = prefs => { const cats = (prefs.categories || []).filter(c => THEMES.includes(c)); const l = cats.length ? QUOTES.filter(q => cats.includes(q.theme)) : QUOTES; return l.length ? l : QUOTES; };
  const RECENT = 30;

  function choose(s, seedText, prefs) {
    const st = (s.quoteState = s.quoteState || { date: null, id: null, recent: [] });
    const p = pool(prefs); const avoid = new Set(st.recent.slice(-Math.min(RECENT, p.length - 1)));
    const fresh = p.filter(q => !avoid.has(q.id)); const list = fresh.length ? fresh : p;
    return list[hash(seedText) % list.length];
  }
  /** The quote for today: stable all day, a new one tomorrow. Returns null when quotes are switched off. */
  function daily(s, now = new Date()) {
    const prefs = prefsOf(s); if (!prefs.on) return null;
    const st = (s.quoteState = s.quoteState || { date: null, id: null, recent: [] }); const today = dstr(now);
    if (st.date === today && byId[st.id]) { const allowed = pool(prefs).some(q => q.id === st.id); if (allowed) return byId[st.id]; }
    const q = choose(s, today + (st.recent.length || 0), prefs);
    st.date = today; st.id = q.id; st.recent = [...st.recent.filter(x => x !== q.id), q.id].slice(-60); return q;
  }
  /** Another one, different from the current and from recent ones. */
  function another(s, now = new Date()) {
    const prefs = prefsOf(s); if (!prefs.on) return null;
    const st = (s.quoteState = s.quoteState || { date: null, id: null, recent: [] });
    const p = pool(prefs).filter(q => q.id !== st.id); if (!p.length) return daily(s, now);
    const avoid = new Set(st.recent.slice(-Math.min(RECENT, p.length - 1)));
    const fresh = p.filter(q => !avoid.has(q.id)); const list = fresh.length ? fresh : p;
    const q = list[hash(dstr(now) + ':' + Date.now() + ':' + (st.recent.length)) % list.length];
    st.date = dstr(now); st.id = q.id; st.recent = [...st.recent.filter(x => x !== q.id), q.id].slice(-60); return q;
  }
  function toggleFavorite(s, id) { if (!byId[id]) return false; const f = (s.favQuotes = s.favQuotes || []); const i = f.indexOf(id); if (i >= 0) { f.splice(i, 1); return false; } f.push(id); return true; }
  const favorites = s => (s.favQuotes || []).map(id => byId[id]).filter(Boolean);

  return { THEMES, QUOTES, byId, daily, another, toggleFavorite, favorites };
});
