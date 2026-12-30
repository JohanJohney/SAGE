const test = require('node:test');
const assert = require('node:assert/strict');
const { titleCase: T, isSentence } = require('../../src/ui/typography.js');

test('headings and labels: important words are capitalised, small words are not', () => {
  const cases = {
    'start my day': 'Start My Day',
    'add a task to the list': 'Add a Task to the List',
    'courses & exams': 'Courses & Exams',
    "today's top 3": "Today's Top 3",
    'XP and levels': 'XP and Levels',
    'daily quests': 'Daily Quests',
    'the end of the day': 'The End of the Day',
    'what to do next': 'What to Do Next',
    'a calm morning': 'A Calm Morning',
    'sample: open your syllabus': 'Sample: Open Your Syllabus',
    'rolled-over tasks': 'Rolled-Over Tasks',
    'focus mode': 'Focus Mode',
    'back up now': 'Back Up Now',
    'Data & Backups': 'Data & Backups',
    'log study time': 'Log Study Time',
  };
  for (const [a, b] of Object.entries(cases)) assert.equal(T(a), b, a);
});

test('acronyms, mixed-case names, numbers and times are left exactly as written', () => {
  for (const s of ['S.A.G.E. Settings', 'XP', '2x XP', '0/3', '10:30', 'Level 1 · Rookie', 'GitHub Desktop', 'iPhone Sync', 'ME 202', '15 Min'])
    assert.equal(T(s), s, s);
  assert.equal(T('15 min'), '15 Min'); assert.equal(T('me 202 lab'), 'Me 202 Lab');
});

test('sentences, notes and long text keep the way they were written', () => {
  for (const s of ['Complete your first task.', 'Quests are optional. They reset each day.', 'Nothing here yet!', 'Is this the right plan?',
    'this is a very long piece of text that someone typed as a task title today', 'Rolled over 3 days.'])
    assert.equal(T(s), s, s);
  assert.equal(isSentence('Complete your first task.'), true); assert.equal(isSentence('Start my day'), false);
  assert.equal(isSentence('Show Me Around'), false);
});

test('it never makes a title worse: applying it twice changes nothing', () => {
  for (const s of ['start my day', 'add a task to the list', "today's top 3", 'the end of the day', 'sample: open your syllabus & note due dates', 'Level 1 · Rookie'])
    assert.equal(T(T(s)), T(s), s);
});

test('empty and non-text values are returned untouched', () => {
  assert.equal(T(''), ''); assert.equal(T('   '), '   '); assert.equal(T('12:30'), '12:30'); assert.equal(T('—'), '—'); assert.equal(T(null), null);
  assert.equal(T('  hello world  '), '  Hello World  ');
});
