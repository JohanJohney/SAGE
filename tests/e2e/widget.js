// The floating widget in the real app: state delivery, mode switching, and the desktop-mode hover lift. Isolated profile.
// Uses the Node inspector (--inspect) to read the widget window's real properties from the main process.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { launch, suite } = require('./harness');

const get = url => new Promise((res, rej) => http.get(url, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => res(JSON.parse(s))); }).on('error', rej));
async function inspector(port) {
  const list = await get(`http://127.0.0.1:${port}/json/list`); const ws = new WebSocket(list[0].webSocketDebuggerUrl); let n = 0; const cb = {};
  await new Promise(r => ws.onopen = r); ws.onmessage = e => { const m = JSON.parse(e.data); if (cb[m.id]) cb[m.id](m.result); };
  return { ev: async expr => { const id = ++n; const r = await new Promise(res => { cb[id] = res; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(()=>{const E=process.mainModule.require('electron');const T=global.__sageTest;const W=()=>E.BrowserWindow.getAllWindows().find(w=>w.getTitle()==='S.A.G.E. widget');${expr}})()`, returnByValue: true } })); }); return r && r.result ? r.result.value : undefined; }, close: () => ws.close() };
}

(async () => {
  const t = suite('widget');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-widget-'));
  const dbg = 9500 + Math.floor(Math.random() * 400);
  const app = await launch({ profile, args: [`--inspect=${dbg}`] });
  let insp;
  const widgetTarget = async () => (await (await fetch(`http://127.0.0.1:${app.port}/json`)).json()).find(x => /widget\.html/.test(x.url));
  const widgetText = async () => { const w = await widgetTarget(); const ws = new WebSocket(w.webSocketDebuggerUrl); let n = 0; const cb = {}; await new Promise(r => ws.onopen = r); ws.onmessage = e => { const m = JSON.parse(e.data); if (cb[m.id]) cb[m.id](m.result); };
    const send = (m, p) => new Promise(r => { const id = ++n; cb[id] = r; ws.send(JSON.stringify({ id, method: m, params: p || {} })); }); return { send, text: async () => (await send('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })).result.value, close: () => ws.close() }; };
  try {
    await app.wait(1500);
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(2500);
    insp = await inspector(dbg);

    /* ---------- the widget gets its state ---------- */
    let w = await widgetText(); let txt = await w.text();
    t.check('a freshly opened widget shows the planner (not "Starting...")', !/Starting/i.test(txt) && /Sample|Next|Start My Day|Tasks/i.test(txt), txt.replace(/\s+/g, ' ').slice(0, 80));
    await w.send('Page.reload'); await app.wait(1500); w.close(); w = await widgetText(); txt = await w.text();
    t.check('after the widget page reloads, the state is sent again by itself', !/Starting/i.test(txt), txt.replace(/\s+/g, ' ').slice(0, 80));
    w.close();

    /* ---------- default and mode switching ---------- */
    const info = async () => JSON.parse(await insp.ev("const w=W();return JSON.stringify(w?{visible:w.isVisible(),top:w.isAlwaysOnTop(),b:w.getBounds(),focusable:w.isFocusable()}:null)"));
    let i = await info();
    t.check('a new install opens the widget as the island, on top of other windows', i && i.visible && i.top && i.b.height <= 60, JSON.stringify(i));
    await app.ev("sageHost.widget.setMode('desk')"); await app.wait(3000);
    i = await info();
    t.check('desktop mode puts the card behind other windows (not always on top)', i && i.visible && !i.top && i.b.height > 60, JSON.stringify(i));
    await app.ev("sageHost.widget.setMode('island')"); await app.wait(3000);
    i = await info();
    t.check('switching back to island floats it on top again', i && i.visible && i.top, JSON.stringify(i));

    /* ---------- desktop mode: lift over the desktop, never over app windows ---------- */
    await app.ev("sageHost.widget.setMode('desk')"); await app.wait(3000);
    const placeCursorOnWidget = async probe => insp.ev(`const b=W().getBounds();T.cursor={x:b.x+Math.round(b.width/2),y:b.y+Math.round(b.height/2)};T.probe=${JSON.stringify(probe)};T.log.length=0;return 1`);
    await placeCursorOnWidget('Chrome_WidgetWin_1'); await app.wait(1500);
    i = await info(); const log1 = await insp.ev("return JSON.stringify(T.log)");
    t.check('hovering over the widget while an app window is on top of it does NOT lift it (it never pops over your work)', !i.top && log1 === '[]', log1);
    await placeCursorOnWidget('Progman'); await app.wait(2200);
    i = await info(); const log2 = await insp.ev("return JSON.stringify(T.log)");
    t.check('hovering while the desktop itself is what is under the mouse lifts the widget so it can be clicked', i.top === true && /raised over Progman/.test(log2), log2 + ' ' + JSON.stringify(i));
    await insp.ev("T.cursor={x:5,y:5};T.probe=null;return 1"); await app.wait(3200);
    i = await info();
    t.check('moving the mouse away puts it back behind the windows', i.top === false, JSON.stringify(i));
    await insp.ev("delete T.cursor;delete T.probe;return 1");
    await app.ev("sageHost.widget.setMode('island')"); await app.wait(2500);
    t.check('no page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally { try { insp && insp.close(); } catch (e) {} await app.close(); }
  process.exit(t.done() ? 1 : 0);
})();
