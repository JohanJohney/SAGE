const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../../src/main/backup.js');
const M = require('../../src/core/migrate.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sage-bk-'));
const state = (extra = {}) => ({ v: 2, tasks: [{ id: 't1', title: 'A' }], habits: [{ id: 'h1', name: 'W', days: [] }], exams: [], xp: 120, ...extra });
const day = (y, m, d, h = 9) => new Date(y, m - 1, d, h, 0, 0);

test('creates, lists and reads back a backup with a verified checksum', () => {
  const s = B.createStore({ dir: tmp() });
  const r = s.create(state(), { type: 'manual', reason: 'test' });
  assert.equal(r.ok, true);
  const l = s.list();
  assert.equal(l.length, 1);
  assert.equal(l[0].type, 'manual');
  assert.equal(l[0].counts.tasks, 1);
  const back = s.read(l[0].id);
  assert.equal(back.ok, true);
  assert.deepEqual(back.data, state());
});

test('leaves no temp files behind', () => {
  const dir = tmp(); const s = B.createStore({ dir });
  s.create(state(), { type: 'manual' });
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.includes('.tmp-')), []);
});

test('detects a tampered or damaged backup and refuses to restore it', () => {
  const dir = tmp(); const s = B.createStore({ dir });
  const r = s.create(state(), { type: 'manual' });
  const w = JSON.parse(fs.readFileSync(r.file, 'utf8')); w.data.xp = 999999; fs.writeFileSync(r.file, JSON.stringify(w));
  assert.equal(s.read(r.id).ok, false);
  assert.match(s.read(r.id).error, /damaged/i);
  fs.writeFileSync(r.file, '{not json');
  assert.equal(s.read(r.id).ok, false);
  assert.equal(s.list().find(b => b.id === r.id).invalid, true);
});

test('rejects files that are not S.A.G.E. backups', () => {
  const dir = tmp(); const s = B.createStore({ dir });
  fs.writeFileSync(path.join(dir, 'sage-manual-x.json'), JSON.stringify({ hello: 'world' }));
  assert.equal(s.read('sage-manual-x').ok, false);
  assert.equal(s.read('does-not-exist').ok, false);
});

test('a failed backup does not damage earlier backups', () => {
  const dir = tmp(); const s = B.createStore({ dir });
  const good = s.create(state(), { type: 'manual' });
  assert.equal(good.ok, true);
  const bad = s.create(null, { type: 'manual' });
  assert.equal(bad.ok, false);
  const bad2 = s.create(state(), { type: 'bogus' });
  assert.equal(bad2.ok, false);
  assert.equal(s.read(good.id).ok, true);
  assert.equal(s.list().length, 1);
});

test('a backup into an unwritable location fails cleanly', () => {
  const file = path.join(tmp(), 'iam-a-file'); fs.writeFileSync(file, 'x');
  const s = B.createStore({ dir: path.join(file, 'sub') });      // parent is a file, so the folder cannot exist
  const r = s.create(state(), { type: 'manual' });
  assert.equal(r.ok, false);
  assert.ok(r.error);
});

test('two backups in the same second do not overwrite each other', () => {
  const s = B.createStore({ dir: tmp() }); const now = day(2026, 12, 1);
  const a = s.create(state(), { type: 'manual', now }), b = s.create(state({ xp: 5 }), { type: 'manual', now });
  assert.notEqual(a.id, b.id);
  assert.equal(s.list().length, 2);
});

test('needsDaily: true until one automatic backup exists for today', () => {
  const s = B.createStore({ dir: tmp() }); const now = day(2026, 12, 10);
  assert.equal(s.needsDaily(now), true);
  s.create(state(), { type: 'manual', now });
  assert.equal(s.needsDaily(now), true, 'a manual backup does not count as the daily one');
  s.create(state(), { type: 'daily', now });
  assert.equal(s.needsDaily(now), false);
  assert.equal(s.needsDaily(day(2026, 12, 11)), true, 'next day needs a new one');
});

test('retention keeps 7 daily, 4 weekly, 3 monthly and never touches manual backups', () => {
  const s = B.createStore({ dir: tmp() });
  // 120 consecutive days of automatic backups + 3 manual ones scattered in the past
  const start = day(2026, 1, 1);
  for (let i = 0; i < 120; i++) { const d = new Date(start); d.setDate(d.getDate() + i); s.create(state({ xp: i }), { type: 'daily', now: d }); }
  for (const dd of [day(2026, 1, 2), day(2026, 2, 3), day(2026, 3, 4)]) s.create(state(), { type: 'manual', now: dd });
  const removed = s.prune({ keepDaily: 7, keepWeekly: 4, keepMonthly: 3 });
  const left = s.list();
  const autos = left.filter(b => b.type === 'daily');
  assert.equal(left.filter(b => b.type === 'manual').length, 3, 'manual backups untouched');
  assert.ok(removed.length > 0);
  // newest 7 days are all present
  const lastDay = new Date(start); lastDay.setDate(lastDay.getDate() + 119);
  for (let i = 0; i < 7; i++) { const d = new Date(lastDay); d.setDate(d.getDate() - i); assert.ok(autos.some(b => b.localDate === B.localDate(d)), 'missing recent day ' + i); }
  assert.ok(autos.length >= 7 && autos.length <= 7 + 4 + 3, 'autos left: ' + autos.length);
  // every kept automatic backup still validates
  for (const b of autos) assert.equal(s.read(b.id).ok, true);
});

test('safety backups keep only the newest 10', () => {
  const s = B.createStore({ dir: tmp() });
  for (let i = 0; i < 14; i++) s.create(state(), { type: 'pre-import', now: day(2026, 5, 1 + i) });
  s.prune();
  assert.equal(s.list().filter(b => b.type === 'pre-import').length, 10);
});

test('delete removes only the chosen backup', () => {
  const s = B.createStore({ dir: tmp() });
  const a = s.create(state(), { type: 'manual', now: day(2026, 2, 1) }), b = s.create(state(), { type: 'manual', now: day(2026, 2, 2) });
  assert.equal(s.remove(a.id).ok, true);
  assert.deepEqual(s.list().map(x => x.id), [b.id]);
});

test('restoring an old (v1) backup migrates cleanly', () => {
  const s = B.createStore({ dir: tmp() });
  const v1 = { tasks: [{ id: 'x', title: 'old', est: 15, tag: 1, done: false }], habits: [], exams: [], xp: 55 };
  const r = s.create(v1, { type: 'manual' });
  const out = M.migrate(s.read(r.id).data);
  assert.equal(out.ok, true); assert.equal(out.data.xp, 55); assert.equal(out.data.xpBase, 55);
});

test('state mirror keeps the previous copy and recovers from a corrupt current file', () => {
  const dir = tmp();
  B.writeMirror(dir, JSON.stringify({ n: 1 }));
  B.writeMirror(dir, JSON.stringify({ n: 2 }));
  assert.equal(B.readMirror(dir).data.n, 2);
  fs.writeFileSync(path.join(dir, 'current.json'), '{broken');
  const r = B.readMirror(dir);
  assert.equal(r.ok, true); assert.equal(r.data.n, 1); assert.equal(r.from, 'previous.json');
});

test('ISO week keys group days correctly', () => {
  assert.equal(B.isoWeekKey('2026-12-28'), '2026-W53');
  assert.equal(B.isoWeekKey('2027-01-03'), '2026-W53');
  assert.equal(B.isoWeekKey('2027-01-04'), '2027-W01');
});
