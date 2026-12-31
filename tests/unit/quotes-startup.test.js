const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../../src/core/quotes.js');
const S = require('../../src/core/startup.js');

const at = (d) => new Date(2026, 11, d, 10);

test('library: at least 100 quotes, every theme covered, unique ids and texts, none attributed', () => {
  assert.ok(Q.QUOTES.length >= 100, 'count ' + Q.QUOTES.length);
  assert.equal(new Set(Q.QUOTES.map(q => q.id)).size, Q.QUOTES.length);
  assert.equal(new Set(Q.QUOTES.map(q => q.text)).size, Q.QUOTES.length, 'no duplicates');
  for (const th of Q.THEMES) assert.ok(Q.QUOTES.filter(q => q.theme === th).length >= 9, th);
  for (const q of Q.QUOTES) { assert.ok(q.text.length > 15 && q.text.length < 140, q.id); assert.ok(!/[—–]\s*[A-Z][a-z]+ [A-Z]/.test(q.text) && !/\bsaid\b/i.test(q.text), 'looks attributed: ' + q.text); }
});

test('daily quote is stable all day and changes the next day', () => {
  const s = {};
  const a = Q.daily(s, at(1)), b = Q.daily(s, at(1)), c = Q.daily(s, new Date(2026, 11, 1, 23, 59));
  assert.equal(a.id, b.id); assert.equal(a.id, c.id);
  const d = Q.daily(s, at(2)); assert.notEqual(d.id, a.id);
});

test('quotes do not repeat for a long stretch', () => {
  const s = {}; const seen = []; for (let day = 1; day <= 28; day++) seen.push(Q.daily(s, new Date(2026, 0, day, 9)).id);
  assert.equal(new Set(seen).size, 28, 'no repeats in 28 days');
});

test('another quote differs from the current one and from recent ones', () => {
  const s = {}; const first = Q.daily(s, at(5)); const seen = new Set([first.id]);
  for (let i = 0; i < 25; i++) { const q = Q.another(s, at(5)); assert.ok(!seen.has(q.id), 'repeated ' + q.id); seen.add(q.id); }
});

test('can be switched off, and filtered by category', () => {
  assert.equal(Q.daily({ settings: { quotes: { on: false } } }, at(1)), null);
  assert.equal(Q.another({ settings: { quotes: { on: false } } }, at(1)), null);
  const s = { settings: { quotes: { on: true, categories: ['koi', 'rest'] } } };
  for (let day = 1; day <= 20; day++) { const q = Q.daily(s, new Date(2026, 5, day)); assert.ok(['koi', 'rest'].includes(q.theme), q.theme); }
  for (let i = 0; i < 10; i++) assert.ok(['koi', 'rest'].includes(Q.another(s, at(3)).theme));
  assert.ok(Q.daily({ settings: { quotes: { on: true, categories: ['bogus'] } } }, at(1)), 'unknown categories fall back to everything');
});

test('changing categories mid-day replaces a quote that no longer fits', () => {
  const s = {}; const a = Q.daily(s, at(7));
  const other = Q.THEMES.find(t => t !== a.theme);
  s.settings = { quotes: { on: true, categories: [other] } };
  assert.equal(Q.daily(s, at(7)).theme, other);
});

test('favourites toggle, persist by id, and ignore unknown ids', () => {
  const s = {}; const q = Q.QUOTES[3];
  assert.equal(Q.toggleFavorite(s, q.id), true); assert.deepEqual(Q.favorites(s).map(x => x.id), [q.id]);
  assert.equal(Q.toggleFavorite(s, q.id), false); assert.deepEqual(Q.favorites(s), []);
  assert.equal(Q.toggleFavorite(s, 'nope'), false); assert.deepEqual(s.favQuotes || [], []);
  s.favQuotes = [q.id, 'removed-id']; assert.equal(Q.favorites(s).length, 1);
});

/* ---------------- startup ---------------- */
test('startup: off by default and normal launches are never affected', () => {
  assert.deepEqual(S.clean(), { launch: false, minimized: false, showWidget: true, desktopMode: false });
  const conf = { launch: true, minimized: true, showWidget: false, desktopMode: true };
  assert.deepEqual(S.plan(conf, { startupLaunch: false, saved: { visible: true, mode: 'island' } }), { showWindow: true, widgetVisible: true, widgetMode: 'island' });
  assert.equal(S.plan(conf, { startupLaunch: false, saved: { visible: false } }).widgetVisible, false, 'respects the widget you hid last time');
});

test('startup launch: minimized to tray, widget shown or not, desktop mode', () => {
  assert.deepEqual(S.plan({ minimized: true, showWidget: true, desktopMode: false }, { startupLaunch: true }), { showWindow: false, widgetVisible: true, widgetMode: 'island' });
  assert.deepEqual(S.plan({ minimized: true, showWidget: true, desktopMode: true }, { startupLaunch: true }), { showWindow: false, widgetVisible: true, widgetMode: 'desk' });
  assert.deepEqual(S.plan({ minimized: false, showWidget: false }, { startupLaunch: true }), { showWindow: true, widgetVisible: false, widgetMode: 'island' });
  assert.equal(S.plan({}, { startupLaunch: true, saved: { mode: 'desk' } }).widgetMode, 'desk', 'keeps your saved mode when you did not ask for desktop mode');
});

test('startup flag detection', () => {
  assert.equal(S.isStartupLaunch(['x.exe', '--sage-startup']), true); assert.equal(S.isStartupLaunch(['x.exe']), false); assert.equal(S.isStartupLaunch(undefined), false);
});

test('login item: registers the real portable .exe (not the temp copy), one stable entry name, removal when off', () => {
  const on = S.loginItem({ launch: true }, { portablePath: 'C:\\Apps\\S.A.G.E 1.0.0.exe', execPath: 'C:\\Temp\\abc\\S.A.G.E.exe' });
  assert.deepEqual(on, { openAtLogin: true, path: 'C:\\Apps\\S.A.G.E 1.0.0.exe', args: ['--sage-startup'], name: 'S.A.G.E.' });
  assert.equal(S.loginItem({ launch: true }, { execPath: 'C:\\X\\S.A.G.E.exe' }).path, 'C:\\X\\S.A.G.E.exe', 'installed builds use their own path');
  assert.equal(S.loginItem({ launch: false }, { execPath: 'x' }).openAtLogin, false);
  assert.equal(S.loginItem({ launch: true }, { execPath: 'x' }).name, S.loginItem({ launch: false }, { execPath: 'x' }).name, 'same name so there is never a duplicate entry');
});

test('logon task: escaped path, startup flag, per-user name, and it wins over the Run key', () => {
  const xml = S.taskXml('PC\\me', 'C:\\A & B\\S.A.G.E.exe');
  assert.match(xml, /<Command>C:\\A &amp; B\\S\.A\.G\.E\.exe<\/Command><Arguments>--sage-startup<\/Arguments>/);
  assert.equal(S.taskName('PC\\me'), 'S.A.G.E. startup (me)');
  assert.deepEqual(S.taskState(xml), { enabled: true });
  assert.equal(S.taskState(null), null);
  assert.deepEqual(S.taskState('<Settings><Enabled>false</Enabled></Settings>'), { enabled: false });
  assert.deepEqual(S.status({ launch: true }, {}, { enabled: true }), { ok: true, state: 'ok' });
  assert.deepEqual(S.status({ launch: true }, {}, { enabled: false }), { ok: false, state: 'disabled-by-windows' });
  assert.deepEqual(S.status({ launch: false }, {}, { enabled: true }), { ok: false, state: 'registered-but-off' });
});

test('startup status reflects what Windows actually has', () => {
  // the shape Electron really returns for an entry registered under a custom name: openAtLogin stays false
  const item = { name: 'S.A.G.E.', args: [], enabled: true };   // switches are not listed in args
  const has = extra => ({ openAtLogin: false, launchItems: [{ ...item, ...extra }] });
  const none = { openAtLogin: false, launchItems: [] };
  assert.deepEqual(S.status({ launch: true }, has()), { ok: true, state: 'ok' });
  assert.deepEqual(S.status({ launch: true }, none), { ok: false, state: 'missing' });
  assert.deepEqual(S.status({ launch: true }, has({ name: 'Something else' })), { ok: false, state: 'missing' });
  assert.deepEqual(S.status({ launch: true }, has({ enabled: false })), { ok: false, state: 'disabled-by-windows' });
  assert.deepEqual(S.status({ launch: false }, none), { ok: true, state: 'off' });
  assert.deepEqual(S.status({ launch: false }, has()), { ok: false, state: 'registered-but-off' });
});
