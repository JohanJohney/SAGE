const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const S = require('../../src/security.js');

const APP = path.resolve(__dirname, '..', '..', 'src');
const appUrl = f => pathToFileURL(path.join(APP, f)).href;

test('only web and mail links may be opened in the browser', () => {
  for (const ok of ['https://example.com', 'http://example.com/a?b=1', 'mailto:someone@example.com']) assert.equal(S.isSafeExternalUrl(ok), true, ok);
  for (const bad of ['javascript:alert(1)', 'file:///C:/Windows/win.ini', 'data:text/html,<script>alert(1)</script>', 'ms-msdt:/id PCWDiagnostic', 'vbscript:x', 'steam://run/1', 'about:blank', '\\\\server\\share\\x.exe', 'https://user:pass@example.com', 'https://', '', null, undefined, 42, 'not a url'])
    assert.equal(S.isSafeExternalUrl(bad), false, String(bad));
});

test("only files inside the app folder count as the app's own pages", () => {
  assert.equal(S.isTrustedAppUrl(appUrl('S.A.G.E.html'), APP), true);
  assert.equal(S.isTrustedAppUrl(appUrl('widget.html') + '?mode=desk', APP), true);
  assert.equal(S.isTrustedAppUrl(appUrl('ui/theme.css'), APP), true);
  for (const bad of ['file:///C:/Windows/win.ini', 'file://server/share/S.A.G.E.html', 'https://example.com/S.A.G.E.html', 'http://localhost/', 'about:blank', 'data:text/html,hi', 'javascript:1', '', null,
    pathToFileURL(path.join(APP, '..', 'package.json')).href,                      // sibling folder
    pathToFileURL(APP + '-evil/x.html').href,                                        // same prefix, different folder
    appUrl('../package.json')])                                                      // path traversal
    assert.equal(S.isTrustedAppUrl(bad, APP), false, String(bad));
});

function fakeIpc() {
  const handlers = {}, listeners = {};
  return { handlers, listeners, handle(ch, fn) { handlers[ch] = fn; }, on(ch, fn) { listeners[ch] = fn; } };
}

test('IPC handlers run for the app pages and refuse everything else', async () => {
  const ipc = fakeIpc(); const blocked = [];
  S.guardIpc(ipc, APP, ch => blocked.push(ch));
  let ran = 0;
  ipc.handle('a:get', () => { ran++; return 'ok'; });
  ipc.on('a:set', () => { ran++; });
  const good = { senderFrame: { url: appUrl('S.A.G.E.html') } };
  assert.equal(await ipc.handlers['a:get'](good), 'ok'); ipc.listeners['a:set'](good);
  assert.equal(ran, 2);
  for (const evil of [{ senderFrame: { url: 'https://example.com/' } }, { senderFrame: { url: 'file:///C:/Windows/x.html' } }, { senderFrame: null }, {}, null]) {
    await assert.rejects(async () => ipc.handlers['a:get'](evil), /did not come from S\.A\.G\.E\./);
    ipc.listeners['a:set'](evil);
  }
  assert.equal(ran, 2, 'untrusted senders never reach the handler');
  assert.equal(blocked.length, 10);
});

test('arguments are passed through to guarded handlers untouched', async () => {
  const ipc = fakeIpc(); S.guardIpc(ipc, APP);
  ipc.handle('x', (e, a, b) => [a, b]);
  assert.deepEqual(await ipc.handlers.x({ senderFrame: { url: appUrl('widget.html') } }, 1, { k: 2 }), [1, { k: 2 }]);
});

test('only notifications are allowed as a permission', () => {
  assert.deepEqual([...S.ALLOWED_PERMISSIONS], ['notifications']);
});
