/* Versioned data migrations for the saved planner.
 * Pure functions (no DOM, no fs) so they run in the app AND in Node unit tests.
 *
 * Rules:
 *  - never delete or rewrite existing user data, only ADD missing fields with safe defaults
 *  - unknown fields are preserved
 *  - idempotent: migrating an already-current object changes nothing
 *  - refuses data from a NEWER app version instead of downgrading it
 *  - never invents history (e.g. no fake XP transactions for the past)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SageMigrate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CURRENT_VERSION = 2;

  const DEFAULT_CATEGORIES = [
    ['academics', 'Academics'], ['career', 'Career'], ['fitness', 'Fitness'], ['personal', 'Personal'], ['faith', 'Faith'],
    ['health', 'Health'], ['finance', 'Finance'], ['household', 'Household'], ['other', 'Other'],
  ].map(([id, name]) => ({ id, name, builtin: true, color: null, icon: null }));

  // Settings that later features read. Missing keys are filled in; existing user values are never overwritten.
  // (Backup / export / startup settings live in the main process: data-config.json, not here.)
  const DEFAULT_SETTINGS = {
    quotes: { on: true, categories: [] },
    appearance: { theme: 'dark', preset: 'Balanced', glassOpacity: 52, blur: 26, border: 35, shadow: 'medium', brightness: 100, widgetOpacity: 92, textScale: 1, reduceMotion: false, noConfetti: false, highContrast: false, noSound: false, largeControls: false },
    general: { dateFormat: 'long', weekStart: 1 },
    tasks: { defaultMinutes: 30, defaultPriority: 1 },
    gamification: { showQuests: true, celebrations: true, recordCelebrations: true },
    academics: { showSemesterCard: true, showDeadlinesToday: true },
    notifications: { morning: true, midday: true, evening: true, achievements: true },
    focus: { defaultMinutes: 25, shortBreak: 5, longBreak: 15, sessionsBeforeLong: 4, suggestBreaks: true, sound: true },
    reminders: { breakFollowUps: true, intervalsMin: [2, 5, 10], quietHours: { on: false, from: '22:00', to: '07:00' }, deadline: { on: false, offsets: ['7d', '3d', '24h', '1h'] } },
  };

  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function deepFill(target, defaults) {
    for (const k of Object.keys(defaults)) {
      if (target[k] === undefined) target[k] = clone(defaults[k]);
      else if (isObj(defaults[k]) && isObj(target[k])) deepFill(target[k], defaults[k]);
    }
    return target;
  }

  const steps = {
    // v1 (no version field) -> v2
    1(d, log) {
      d.categories = Array.isArray(d.categories) ? d.categories : clone(DEFAULT_CATEGORIES);
      d.courses = d.courses || [];
      d.semesters = d.semesters || [];
      d.sessions = d.sessions || [];            // focus + study sessions
      d.ledger = d.ledger || [];                // XP transactions recorded FROM NOW ON
      // The existing balance becomes the starting balance. We do not invent past transactions.
      if (d.xpBase === undefined) d.xpBase = Number.isFinite(d.xp) ? d.xp : 0;
      d.achievements = d.achievements || {};    // id -> { at, xp }
      d.quests = d.quests || {};                // date -> { list, rerolled }
      d.records = d.records || {};
      d.activity = d.activity || [];            // per-day snapshots/events for statistics, filled from now on
      d.favQuotes = d.favQuotes || [];
      d.hiddenHistory = d.hiddenHistory || [];  // history entries hidden (not deleted)
      d.settings = deepFill(isObj(d.settings) ? d.settings : {}, DEFAULT_SETTINGS);

      let patched = 0;
      for (const t of d.tasks || []) {
        if (!t.id) { t.id = uid(); patched++; }
        if (t.cat === undefined) t.cat = null;           // category id, null = Uncategorized
        if (t.desc === undefined) t.desc = '';
        if (t.notes === undefined) t.notes = '';
        if (!Array.isArray(t.subs)) t.subs = [];
        if (t.deadline === undefined) t.deadline = null; // { date:'YYYY-MM-DD', time:'HH:MM'|null }
        if (t.course === undefined) t.course = null;
      }
      for (const h of d.habits || []) {
        if (!h.id) { h.id = uid(); patched++; }
        if (h.archived === undefined) h.archived = false;
        // h.created stays undefined: we cannot know when an old habit was created, and we will not guess.
      }
      for (const e of d.exams || []) { if (!e.id) { e.id = uid(); patched++; } if (e.course_id === undefined) e.course_id = null; }
      if (patched) log.push(`assigned ${patched} missing ids`);
      log.push('added categories, courses, semesters, sessions, ledger, achievements, quests, records, activity, settings');
    },
  };

  function versionOf(d) { return Number.isInteger(d && d.v) ? d.v : 1; }

  function needsMigration(d) { return isObj(d) && versionOf(d) < CURRENT_VERSION; }

  /** @returns {{ok:boolean, data?:object, from?:number, to?:number, changed?:boolean, log?:string[], error?:string, code?:string}} */
  function migrate(input) {
    if (!isObj(input)) return { ok: false, code: 'invalid', error: 'Saved data is missing or not an object.' };
    const from = versionOf(input);
    if (from > CURRENT_VERSION) return { ok: false, code: 'newer', error: `This data was saved by a newer version of S.A.G.E. (schema ${from}). Update the app before opening it.` };
    const d = clone(input);                 // never mutate the caller's object
    const log = [];
    let v = from;
    while (v < CURRENT_VERSION) { steps[v](d, log); v++; }
    const filled = JSON.stringify(d.settings);
    if (isObj(d.settings)) deepFill(d.settings, DEFAULT_SETTINGS);
    const changed = v !== from || filled !== JSON.stringify(d.settings);
    d.v = CURRENT_VERSION;
    if (v !== from) { (d.migrations = d.migrations || []).push({ from, to: CURRENT_VERSION, at: new Date().toISOString() }); }
    return { ok: true, data: d, from, to: CURRENT_VERSION, changed, log };
  }

  /** Light structural check used before accepting imports/restores. */
  function validate(d) {
    const problems = [];
    if (!isObj(d)) return { ok: false, problems: ['not an object'] };
    for (const k of ['tasks', 'habits', 'exams']) if (d[k] !== undefined && !Array.isArray(d[k])) problems.push(`${k} must be a list`);
    for (const k of ['xp']) if (d[k] !== undefined && !Number.isFinite(d[k])) problems.push(`${k} must be a number`);
    for (const t of d.tasks || []) { if (!isObj(t) || typeof t.title !== 'string') { problems.push('a task has no title'); break; } }
    for (const h of d.habits || []) { if (!isObj(h) || typeof h.name !== 'string') { problems.push('a habit has no name'); break; } }
    const ids = new Set();
    for (const t of d.tasks || []) { if (t && t.id) { if (ids.has(t.id)) { problems.push('duplicate task id ' + t.id); break; } ids.add(t.id); } }
    return { ok: problems.length === 0, problems };
  }

  return { CURRENT_VERSION, DEFAULT_CATEGORIES, DEFAULT_SETTINGS, migrate, needsMigration, validate, versionOf, deepFill };
});
