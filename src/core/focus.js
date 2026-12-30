/* Focus / break / Just Start timer logic (pure: no timers, no DOM). The main process drives it with a clock.
 *
 * Accuracy: time is accumulated from timestamps, never by counting timer callbacks, so a throttled or
 * minimized app cannot drift. Time that passed while the computer slept (or the app was closed) is a "gap":
 * it is NEVER counted as focus or study time.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tasks.js'));
  else root.SageFocus = factory(root.SageTasks);
})(typeof self !== 'undefined' ? self : this, function (Tasks) {
  const MAX_GAP = 90 * 1000;                 // a longer silence between two ticks is treated as sleep / closed app
  const MIN = 60 * 1000;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, '0');
  const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const BREAK_TEXT = ['Your break is over. Ready to get back to it?', 'Your next session is waiting.', "Let's get back into the flow.", 'Still taking a break? Choose what happens next.'];
  const JUST_START_LINES = ["Just five minutes. That's all you need to begin.", 'Small ripples become waves.', "You don't need to finish. You only need to start.", 'One small step is still progress.'];

  /** Only one session may run at a time. */
  const canStart = active => !active || active.status === 'finished' || active.status === 'ended';

  function start(opts, now = Date.now()) {
    const kind = opts.kind === 'break' ? 'break' : 'focus';
    const flavor = kind === 'break' ? 'break' : opts.justStart ? 'justStart' : opts.stopwatch ? 'stopwatch' : 'timer';
    const minutes = opts.minutes === undefined || opts.minutes === null ? 25 : Number(opts.minutes);
    const plannedMs = flavor === 'justStart' ? 5 * MIN : flavor === 'stopwatch' ? null : Math.round(minutes * MIN);
    if (flavor !== 'stopwatch' && !(Number.isFinite(plannedMs) && plannedMs > 0)) throw new Error('A timer needs a positive duration.');
    return { id: uid(), kind, flavor, taskId: opts.taskId || null, taskTitle: opts.taskTitle || '', courseId: opts.courseId || null, cat: opts.cat || null, type: opts.type || null,
      plannedMs, startedAt: now, status: 'running', activeMs: 0, lastTick: now, pausedAt: null, gaps: [], extendedMs: 0, remindersSent: 0, quietSkipped: 0,
      continuationOf: opts.continuationOf || null, endedAt: null, completed: false, interrupted: false, continued: false };
  }

  /** Advance the session to `now`. Returns the same (mutated) object. */
  function tick(s, now = Date.now()) {
    if (s.status !== 'running') return s;
    const delta = now - s.lastTick;
    if (delta < 0) { s.lastTick = now; return s; }                              // clock moved backwards: ignore, re-anchor
    if (delta > MAX_GAP) s.gaps.push({ from: s.lastTick, to: now, ms: delta }); else s.activeMs += delta;
    s.lastTick = now;
    if (s.kind === 'focus' && s.plannedMs != null && s.activeMs >= s.plannedMs) {
      s.activeMs = s.plannedMs; s.status = 'finished'; s.completed = true;
      s.endedAt = now - Math.max(0, 0);                                          // finished on this tick
    }
    return s;
  }
  const pause = (s, now = Date.now()) => { tick(s, now); if (s.status === 'running' && s.kind === 'focus') { s.status = 'paused'; s.pausedAt = now; } return s; };
  const resume = (s, now = Date.now()) => { if (s.status === 'paused') { s.status = 'running'; s.pausedAt = null; s.lastTick = now; } return s; };
  /** End early (user pressed End Session / Complete Task / Exit): the time done so far still counts. */
  const end = (s, now = Date.now(), { completed = false } = {}) => { tick(s, now); if (s.status === 'running' || s.status === 'paused') { s.status = 'ended'; s.endedAt = now; s.completed = completed || s.completed; } return s; };

  const remainingMs = (s, now = Date.now()) => { if (s.plannedMs == null) return null; const live = s.status === 'running' ? Math.min(Math.max(0, now - s.lastTick), MAX_GAP) : 0; return Math.max(0, s.plannedMs + s.extendedMs - (s.activeMs + live)); };
  const elapsedMs = (s, now = Date.now()) => s.activeMs + (s.status === 'running' ? Math.min(Math.max(0, now - s.lastTick), MAX_GAP) : 0);

  /* ---------------- Just Start ---------------- */
  /** After the five minutes: carry on with a new session. The five minutes stay counted on the original. */
  function continueFrom(prev, choice, now = Date.now()) {
    if (prev.flavor !== 'justStart' || prev.status !== 'finished') throw new Error('Only a finished Just Start session can be continued.');
    prev.continued = true;
    const next = start({ kind: 'focus', minutes: choice.minutes, stopwatch: !!choice.stopwatch, taskId: prev.taskId, taskTitle: prev.taskTitle, courseId: prev.courseId, cat: prev.cat, type: prev.type, continuationOf: prev.id }, now);
    return next;
  }

  /* ---------------- breaks ---------------- */
  function suggestBreak(completedInCycle, settings = {}) {
    if (settings.suggestBreaks === false) return null;
    const every = settings.sessionsBeforeLong || 4;
    const long = completedInCycle > 0 && completedInCycle % every === 0;
    return { minutes: long ? (settings.longBreak || 15) : (settings.shortBreak || 5), long };
  }
  const extendBreak = (s, minutes) => { if (s.kind === 'break' && s.status === 'running') { s.extendedMs += minutes * MIN; s.remindersSent = 0; s.quietSkipped = 0; } return s; };
  const breakEndsAt = s => s.startedAt + s.plannedMs + s.extendedMs + s.gaps.reduce((n, g) => n + g.ms, 0);
  /** How long the break has run over its planned length (wall clock, so it keeps growing until the user acts). */
  const overdueMs = (s, now = Date.now()) => (s.kind === 'break' && s.status === 'running' ? Math.max(0, now - breakEndsAt(s)) : 0);

  /** Follow-up reminders after a break ends. Returns the next one to send (or null) and how many to mark sent. */
  function pendingBreakReminder(s, now, settings = {}) {
    if (s.kind !== 'break' || s.status !== 'running') return null;
    const r = settings.reminders || {};
    if (r.breakFollowUps === false && s.remindersSent > 0) return null;
    const offsets = [0, ...(r.intervalsMin || [2, 5, 10])].slice(0, Math.min(BREAK_TEXT.length, (r.maxCount || 4)));
    if (r.breakFollowUps === false) offsets.length = 1;                         // only the "break is over" notice
    const ends = breakEndsAt(s);
    let due = -1; for (let k = s.remindersSent; k < offsets.length; k++) if (now >= ends + offsets[k] * MIN) due = k;
    if (due < 0) return null;
    const quiet = inQuiet(r.quietHours, now);
    // never replay a backlog (sleep, restart, quiet hours): at most ONE notice, for the latest due step
    return { index: due, markSent: due + 1 - s.remindersSent, text: BREAK_TEXT[due], quiet, final: due === offsets.length - 1, overdueMs: now - ends };
  }
  function inQuiet(q, now) {
    if (!q || !q.on) return false; const d = new Date(now); const m = d.getHours() * 60 + d.getMinutes();
    const [fh, fm] = q.from.split(':').map(Number), [th, tm] = q.to.split(':').map(Number); const f = fh * 60 + fm, t = th * 60 + tm;
    return f <= t ? m >= f && m < t : m >= f || m < t;                           // overnight windows like 22:00 to 07:00
  }

  /* ---------------- recording ---------------- */
  /** Turn a finished/ended session into the record stored in the planner (focus counts only focused time). */
  function toRecord(s) {
    const overdue = s.kind === 'break' ? Math.round(overdueMs(Object.assign({}, s, { status: 'running' }), s.endedAt || s.lastTick) / 1000) : 0;
    const planned = s.kind === 'break' ? s.plannedMs + s.extendedMs : s.plannedMs;
    const seconds = s.kind === 'break' ? Math.round(Math.min(s.activeMs, planned) / 1000) : Math.round(s.activeMs / 1000);
    return { id: s.id, kind: s.kind, date: dstr(new Date(s.startedAt)), start: new Date(s.startedAt).toISOString(), end: new Date(s.endedAt || s.lastTick).toISOString(), seconds,
      plannedSeconds: planned == null ? null : Math.round(planned / 1000), taskId: s.taskId, courseId: s.courseId, cat: s.cat, type: s.type, justStart: s.flavor === 'justStart', continued: !!s.continued,
      continuationOf: s.continuationOf, completed: !!s.completed, interrupted: !!s.interrupted, overdueSeconds: overdue, gapSeconds: Math.round(s.gaps.reduce((n, g) => n + g.ms, 0) / 1000), manual: false };
  }

  /* ---------------- crash / sleep recovery ---------------- */
  /** On launch, a persisted running/paused session is either still valid or needs the user to decide. */
  function recover(s, now = Date.now()) {
    if (!s || (s.status !== 'running' && s.status !== 'paused')) return { action: 'none' };
    const silent = now - s.lastTick;
    if (s.status === 'paused' || silent <= MAX_GAP) return { action: 'resume' };
    return { action: 'resolve', countedMs: s.activeMs, lastSeen: s.lastTick, silentMs: silent };
  }
  /** choice: 'keep' = save what was recorded up to the last tick, 'discard' = drop it, 'resume' = carry on (gap not counted). */
  function resolve(s, choice, now = Date.now()) {
    if (choice === 'resume') { s.gaps.push({ from: s.lastTick, to: now, ms: now - s.lastTick }); s.lastTick = now; return { session: s, record: null }; }
    if (choice === 'discard') { s.status = 'ended'; return { session: s, record: null }; }
    s.status = 'ended'; s.interrupted = true; s.endedAt = s.lastTick;
    return { session: s, record: s.activeMs >= 1000 ? toRecord(s) : null };
  }

  return { MAX_GAP, MIN, BREAK_TEXT, JUST_START_LINES, canStart, start, tick, pause, resume, end, remainingMs, elapsedMs, continueFrom, suggestBreak, extendBreak, breakEndsAt, overdueMs, pendingBreakReminder, inQuiet, toRecord, recover, resolve };
});
