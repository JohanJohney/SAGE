const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../../src/core/focus.js');

const T0 = new Date(2026, 11, 29, 9, 0, 0).getTime();
const sec = n => n * 1000, min = n => n * 60000;
/** drive a session with 1-second ticks like the real runtime */
const run = (s, from, ms) => { for (let t = from + 1000; t <= from + ms; t += 1000) F.tick(s, t); return from + ms; };

test('a 25 minute timer finishes after exactly 25 focused minutes and does not award anything itself', () => {
  const s = F.start({ minutes: 25, taskId: 't' }, T0);
  run(s, T0, min(24) + sec(59));
  assert.equal(s.status, 'running'); assert.equal(F.remainingMs(s, T0 + min(24) + sec(59)), 1000);
  F.tick(s, T0 + min(25));
  assert.equal(s.status, 'finished'); assert.equal(s.completed, true); assert.equal(s.activeMs, min(25));
  assert.equal(F.toRecord(s).seconds, 1500);
  assert.equal(s.xp, undefined, 'the timer carries no XP');
});

test('timestamps, not tick counts: throttled ticks every 20s still give exact time', () => {
  const s = F.start({ minutes: 10 }, T0);
  for (let t = T0 + sec(20); t <= T0 + min(5); t += sec(20)) F.tick(s, t);
  assert.equal(s.activeMs, min(5));
});

test('paused time is never counted, and the timer resumes exactly where it left off', () => {
  const s = F.start({ minutes: 10 }, T0);
  let t = run(s, T0, min(3));
  F.pause(s, t); assert.equal(s.status, 'paused');
  F.tick(s, t + min(20));                                          // ticking while paused changes nothing
  assert.equal(s.activeMs, min(3));
  F.resume(s, t + min(20)); assert.equal(s.status, 'running');
  run(s, t + min(20), min(7));
  assert.equal(s.status, 'finished'); assert.equal(s.activeMs, min(10));
});

test('computer sleep: a long silence is a gap, not study time', () => {
  const s = F.start({ minutes: 30 }, T0);
  let t = run(s, T0, min(5));
  F.tick(s, t + min(45));                                           // woke up 45 minutes later
  assert.equal(s.activeMs, min(5)); assert.equal(s.gaps.length, 1); assert.equal(s.gaps[0].ms, min(45));
  assert.equal(s.status, 'running');
  run(s, t + min(45), min(1));
  assert.equal(s.activeMs, min(6));
});

test('a clock that jumps backwards cannot create negative or extra time', () => {
  const s = F.start({ minutes: 10 }, T0); run(s, T0, sec(30));
  F.tick(s, T0 - min(10)); assert.equal(s.activeMs, sec(30));
  F.tick(s, T0 - min(10) + 1000); assert.equal(s.activeMs, sec(31));
});

test('stopwatch has no end and no remaining time', () => {
  const s = F.start({ stopwatch: true }, T0); run(s, T0, min(90));
  assert.equal(s.status, 'running'); assert.equal(F.remainingMs(s, T0 + min(90)), null); assert.equal(s.activeMs, min(90));
});

test('ending early keeps the time done so far; Complete Task is just an early end that flags completed', () => {
  const s = F.start({ minutes: 50 }, T0); const t = run(s, T0, min(12));
  F.end(s, t); assert.equal(s.status, 'ended'); assert.equal(F.toRecord(s).seconds, 720); assert.equal(F.toRecord(s).completed, false);
  F.tick(s, t + min(5)); assert.equal(s.activeMs, min(12), 'an ended session no longer counts');
});

test('only one session at a time', () => {
  const s = F.start({ minutes: 5 }, T0);
  assert.equal(F.canStart(null), true); assert.equal(F.canStart(s), false);
  F.end(s, T0 + 1000); assert.equal(F.canStart(s), true);
  assert.throws(() => F.start({ minutes: 0 }, T0), /positive/);
  assert.throws(() => F.start({ minutes: -5 }, T0), /positive/); assert.throws(() => F.start({ minutes: 'abc' }, T0), /positive/);
  assert.equal(F.start({}, T0).plannedMs, 25 * 60000, 'default is 25 minutes');
});

/* ---- Just Start ---- */
test('Just Start is five minutes; the five minutes count and the continuation is a separate linked session', () => {
  const js = F.start({ justStart: true, taskId: 't', cat: 'academics', courseId: 'c1' }, T0);
  assert.equal(js.plannedMs, min(5)); run(js, T0, min(5));
  assert.equal(js.status, 'finished');
  const rec1 = F.toRecord(js); assert.equal(rec1.seconds, 300); assert.equal(rec1.justStart, true);
  const next = F.continueFrom(js, { minutes: 25 }, T0 + min(5));
  assert.equal(js.continued, true); assert.equal(F.toRecord(js).continued, true);
  assert.equal(next.flavor, 'timer'); assert.equal(next.plannedMs, min(25)); assert.equal(next.continuationOf, js.id);
  assert.equal(next.taskId, 't'); assert.equal(next.courseId, 'c1'); assert.equal(next.cat, 'academics');
  assert.equal(F.continueFrom(js, { stopwatch: true }, T0).flavor, 'stopwatch');
  assert.throws(() => F.continueFrom(F.start({ minutes: 5 }, T0), { minutes: 5 }), /Just Start/);
});

test('stopping Just Start early is fine: the minutes done still count, nothing is lost', () => {
  const js = F.start({ justStart: true }, T0); const t = run(js, T0, min(2)); F.end(js, t);
  const r = F.toRecord(js); assert.equal(r.seconds, 120); assert.equal(r.completed, false); assert.equal(r.continued, false);
});

/* ---- breaks ---- */
test('break suggestions: 5 minutes normally, 15 after every fourth session, can be switched off', () => {
  assert.deepEqual(F.suggestBreak(1, {}), { minutes: 5, long: false });
  assert.deepEqual(F.suggestBreak(3, {}), { minutes: 5, long: false });
  assert.deepEqual(F.suggestBreak(4, {}), { minutes: 15, long: true });
  assert.deepEqual(F.suggestBreak(8, {}), { minutes: 15, long: true });
  assert.deepEqual(F.suggestBreak(2, { shortBreak: 7, sessionsBeforeLong: 2, longBreak: 20 }), { minutes: 20, long: true });
  assert.equal(F.suggestBreak(4, { suggestBreaks: false }), null);
});

test('a break does not auto-finish, is not focus time, and records how far it ran over', () => {
  const b = F.start({ kind: 'break', minutes: 5 }, T0);
  run(b, T0, min(5)); assert.equal(b.status, 'running', 'waits for the user');
  assert.equal(F.overdueMs(b, T0 + min(5)), 0); assert.equal(F.overdueMs(b, T0 + min(8)), min(3));
  run(b, T0 + min(5), min(3)); F.end(b, T0 + min(8));
  const r = F.toRecord(b); assert.equal(r.kind, 'break'); assert.equal(r.seconds, 300); assert.equal(r.overdueSeconds, 180); assert.equal(r.plannedSeconds, 300);
});

test('extending a break moves its end and restarts the reminder sequence', () => {
  const b = F.start({ kind: 'break', minutes: 5 }, T0);
  assert.equal(F.breakEndsAt(b), T0 + min(5));
  F.extendBreak(b, 5); assert.equal(F.breakEndsAt(b), T0 + min(10));
  assert.equal(F.pendingBreakReminder(b, T0 + min(7), {}), null);
});

test('break-over reminders: at the end, then +2, +5, +10 minutes, then stop', () => {
  const b = F.start({ kind: 'break', minutes: 5 }, T0); const end = T0 + min(5);
  assert.equal(F.pendingBreakReminder(b, end - 1000, {}), null);
  let r = F.pendingBreakReminder(b, end, {}); assert.equal(r.index, 0); assert.match(r.text, /Your break is over/); b.remindersSent += r.markSent;
  assert.equal(F.pendingBreakReminder(b, end + min(1), {}), null);
  r = F.pendingBreakReminder(b, end + min(2), {}); assert.equal(r.index, 1); b.remindersSent += r.markSent;
  r = F.pendingBreakReminder(b, end + min(5), {}); assert.equal(r.index, 2); b.remindersSent += r.markSent;
  r = F.pendingBreakReminder(b, end + min(10), {}); assert.equal(r.index, 3); assert.equal(r.final, true); assert.match(r.text, /Still taking a break/); b.remindersSent += r.markSent;
  assert.equal(F.pendingBreakReminder(b, end + min(60), {}), null, 'no more after the last one');
});

test('after sleep or a restart only ONE reminder is sent, not the whole backlog', () => {
  const b = F.start({ kind: 'break', minutes: 5 }, T0);
  const r = F.pendingBreakReminder(b, T0 + min(120), {});
  assert.equal(r.index, 3); assert.equal(r.markSent, 4, 'the older steps are marked as handled'); b.remindersSent += r.markSent;
  assert.equal(F.pendingBreakReminder(b, T0 + min(121), {}), null);
});

test('reminder settings: follow-ups can be disabled, intervals and max count respected', () => {
  const b = F.start({ kind: 'break', minutes: 5 }, T0); const end = T0 + min(5);
  const off = { reminders: { breakFollowUps: false } };
  let r = F.pendingBreakReminder(b, end, off); assert.equal(r.index, 0); b.remindersSent += r.markSent;
  assert.equal(F.pendingBreakReminder(b, end + min(30), off), null, 'only the break-over notice when follow-ups are off');
  const b2 = F.start({ kind: 'break', minutes: 5 }, T0);
  const custom = { reminders: { intervalsMin: [1], maxCount: 2 } };
  assert.equal(F.pendingBreakReminder(b2, end + min(1), custom).index, 1);
  const b3 = F.start({ kind: 'break', minutes: 5 }, T0); b3.remindersSent = 2;
  assert.equal(F.pendingBreakReminder(b3, end + min(60), custom), null, 'max count reached');
});

test('quiet hours are flagged so the runtime stays silent (including overnight windows)', () => {
  const q = { on: true, from: '22:00', to: '07:00' };
  const at = (h, m = 0) => new Date(2026, 11, 29, h, m).getTime();
  assert.equal(F.inQuiet(q, at(23)), true); assert.equal(F.inQuiet(q, at(3)), true); assert.equal(F.inQuiet(q, at(7)), false); assert.equal(F.inQuiet(q, at(12)), false); assert.equal(F.inQuiet(q, at(22, 0)), true);
  assert.equal(F.inQuiet({ on: false, from: '22:00', to: '07:00' }, at(23)), false);
  assert.equal(F.inQuiet({ on: true, from: '13:00', to: '15:00' }, at(14)), true);
  const b = F.start({ kind: 'break', minutes: 5 }, new Date(2026, 11, 29, 22, 50).getTime());
  assert.equal(F.pendingBreakReminder(b, new Date(2026, 11, 29, 23, 0).getTime(), { reminders: { quietHours: q } }).quiet, true);
});

/* ---- recovery ---- */
test('recovery: a fresh persisted session just resumes; a stale one asks the user', () => {
  const s = F.start({ minutes: 25 }, T0); run(s, T0, min(10));
  assert.deepEqual(F.recover(s, T0 + min(10) + 5000), { action: 'resume' });
  const r = F.recover(s, T0 + min(10) + min(30));
  assert.equal(r.action, 'resolve'); assert.equal(r.countedMs, min(10));
  assert.deepEqual(F.recover(null), { action: 'none' }); assert.deepEqual(F.recover({ status: 'finished' }), { action: 'none' });
});

test('resolving an interrupted session: keep, discard or resume (the gap is never counted)', () => {
  const mk = () => { const s = F.start({ minutes: 25 }, T0); run(s, T0, min(10)); return s; };
  const later = T0 + min(10) + min(30);
  let o = F.resolve(mk(), 'keep', later); assert.equal(o.record.seconds, 600); assert.equal(o.record.interrupted, true); assert.equal(o.record.completed, false);
  o = F.resolve(mk(), 'discard', later); assert.equal(o.record, null);
  const s = mk(); F.resolve(s, 'resume', later); F.tick(s, later + sec(1));
  assert.equal(s.activeMs, min(10) + sec(1)); assert.equal(s.gaps.length, 1);
  assert.equal(F.resolve(F.start({ minutes: 5 }, T0), 'keep', T0 + min(30)).record, null, 'nothing recorded -> nothing saved');
});

test('record fields feed statistics: local date, ISO times, links', () => {
  const s = F.start({ minutes: 5, taskId: 't9', courseId: 'c2', cat: 'career', type: 'Reading' }, T0); run(s, T0, min(5));
  const r = F.toRecord(s);
  assert.equal(r.date, '2026-12-29'); assert.equal(r.kind, 'focus'); assert.equal(r.taskId, 't9'); assert.equal(r.courseId, 'c2'); assert.equal(r.cat, 'career'); assert.equal(r.type, 'Reading');
  assert.equal(new Date(r.start).getTime(), T0); assert.equal(r.manual, false); assert.equal(r.gapSeconds, 0);
});
