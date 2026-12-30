// Second visual pass: focus running, populated history/achievements, light theme, phone width, widget. Usage: node tests/e2e/ui-shots2.js [outDir]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch } = require('./harness');

async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let n = 0; const cb = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (cb[m.id]) cb[m.id](m.result); };
  const send = (method, params = {}) => new Promise(r => { const id = ++n; cb[id] = r; ws.send(JSON.stringify({ id, method, params })); });
  return { send, ev: async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.value,
    shot: async f => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); }, close: () => ws.close() };
}

(async () => {
  const out = process.argv[2] || path.join(os.tmpdir(), 'sage-shots'); fs.mkdirSync(out, { recursive: true });
  const app = await launch();
  const p = n => path.join(out, n);
  try {
    await app.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 960, deviceScaleFactor: 1, mobile: false });
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1200);
    // history with details, a few achievements, some sessions
    await app.ev(`(()=>{const d=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
      SageUI.mutate(s=>{s.history=[
        {date:d(-1),done:['Write lab report','Email advisor'],xp:75,cleared:true,left:0,items:[{id:'h1',title:'Write lab report',tag:0,est:60,cat:'academics',course:null,rolled:2,desc:'Beam deflection',notes:'Cited the rubric https://example.edu/rubric',subs:[{id:'a',title:'Plot graphs',done:true}],xp:100},{id:'h2',title:'Email advisor',tag:1,est:15,rolled:0,desc:'',notes:'',subs:[],xp:10}]},
        {date:d(-2),done:['Laundry'],xp:25,cleared:false,left:1,items:[{id:'h3',title:'Laundry',tag:3,est:30,cat:'household',rolled:0,desc:'',notes:'',subs:[],xp:25}]}];
        s.cleared=[d(-1)];
        for(let i=1;i<=6;i++){s.sessions.push({id:'ss'+i,kind:'focus',date:d(-i),start:new Date(Date.now()-i*864e5).toISOString(),end:new Date(Date.now()-i*864e5+36e5).toISOString(),seconds:1800+i*300,completed:true,courseId:null,cat:'academics',type:'Homework'})}
      });SageUI.progressTick();return 1})()`);
    await app.wait(600);
    await app.ev("SageUI.go('history')"); await app.wait(600); await app.ev("document.querySelector('#v-history .trow').click()"); await app.wait(400); await app.shot(p('dark-history.png'));
    await app.ev("SageUI.go('achievements')"); await app.wait(600); await app.shot(p('dark-achievements.png'));
    await app.ev("SageUI.go('stats')"); await app.wait(800); await app.ev("document.getElementById('st-xp').scrollIntoView()"); await app.wait(400); await app.shot(p('dark-stats-xp.png'));
    await app.ev("document.getElementById('st-heat').scrollIntoView()"); await app.wait(400); await app.shot(p('dark-stats-heat.png'));
    // focus running
    await app.ev("SageUI.go('focus')"); await app.wait(500);
    await app.ev("sageHost.focus.start({minutes:25,taskTitle:'ME 202 lab report',cat:'academics'})"); await app.wait(1800); await app.shot(p('dark-focus-running.png'));
    // widget
    const list = await (await fetch(`http://127.0.0.1:${app.port}/json`)).json(); const wt = list.find(t => /widget\.html/.test(t.url));
    if (wt) { const w = await cdp(wt.webSocketDebuggerUrl); await w.send('Runtime.enable'); await new Promise(r => setTimeout(r, 800)); await w.ev('expanded=true;render()'); await new Promise(r => setTimeout(r, 700)); await w.shot(p('dark-widget-open.png')); w.close(); }
    await app.ev("sageHost.focus.end({})"); await app.wait(400);
    // light theme
    await app.ev("SageApp.settings.set({appearance:{theme:'light'}});SageAppearance.set(SageApp.settings.get().appearance);SageUI.go('today')"); await app.wait(900); await app.shot(p('light-today.png'));
    await app.ev("SageUI.go('stats')"); await app.wait(700); await app.shot(p('light-stats.png'));
    await app.ev("SageApp.settings.set({appearance:{theme:'dark'}});SageAppearance.set(SageApp.settings.get().appearance)");
    // phone width
    await app.send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true }); await app.wait(600);
    await app.ev("SageUI.go('today')"); await app.wait(700); await app.shot(p('phone-today.png'));
    await app.ev("SageUI.go('courses')"); await app.wait(700); await app.shot(p('phone-courses.png'));
    console.log('errors:', app.errors.length ? app.errors.join(' || ') : 'none', '| shots in', out);
  } finally { await app.close(); }
})();
