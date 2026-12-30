// Tiny end-to-end harness: launches the real app in an ISOLATED profile (never touches the user's data)
// and drives it through the Chrome DevTools protocol. No dependencies (uses Node's built-in WebSocket).
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..', '..');
const ELECTRON = require('electron');   // resolves (and, on first use, downloads) the Electron binary for this install
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch({ port = 9400 + Math.floor(Math.random() * 400), profile, args = [] } = {}) {
  const dir = profile || fs.mkdtempSync(path.join(os.tmpdir(), 'sage-e2e-'));
  const proc = spawn(ELECTRON, ['.', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, ...args], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, SAGE_TEST: '1' } });
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(500);
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = list.find(t => /S\.A\.G\.E\.html/.test(t.url));
    } catch (e) {}
  }
  if (!target) { proc.kill(); throw new Error('app did not start'); }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let n = 0; const cb = {}; const errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (cb[m.id]) cb[m.id](m.result || { error: m.error });
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise(r => { const id = ++n; cb[id] = r; ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r && r.result ? r.result.value : undefined; };   // undefined when the page context vanished mid-call (e.g. location.reload())
  const app = {
    ev, send, errors, profile: dir, port,
    state: async () => JSON.parse(await ev("localStorage.getItem('quest-planner')")),
    click: async sel => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'MISSING';e.click();return 'ok'})()`),
    text: async sel => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`),
    wait: sleep,
    shot: async file => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(s.data, 'base64')); },
    close: async ({ keep = false } = {}) => { try { ws.close(); } catch (e) {} proc.kill(); await sleep(800); if (!keep) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } },
  };
  // wait until the app has drawn its first screen (the setup wizard or the planner), so tests never act on a half-started page
  for (let i = 0; i < 50; i++) { if (await ev("(()=>{const l=document.getElementById('load');return !!l&&l.hidden})()") === true) break; await sleep(200); }
  return app;
}

function suite(name) {
  const results = [];
  return {
    check(label, cond, detail = '') { results.push({ label, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && detail ? '  -> ' + detail : ''}`); },
    done() { const f = results.filter(r => !r.ok).length; console.log(`\n${name}: ${results.length - f}/${results.length} passed${f ? `, ${f} FAILED` : ''}`); return f; },
  };
}

module.exports = { launch, suite, sleep, ROOT };
