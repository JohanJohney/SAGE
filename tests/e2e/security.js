// Electron security configuration, checked in the real app: isolation, navigation, links, permissions, CSP. Isolated profile.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

(async () => {
  const t = suite('security');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-sec-'));
  const app = await launch({ profile });
  const logFile = path.join(profile, 'external-opened.log');
  const opened = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean) : []);
  const stillApp = () => app.ev("location.protocol==='file:'&&/S\\.A\\.G\\.E\\.html$/.test(location.pathname)&&!!document.getElementById('app')");
  try {
    await app.wait(1500);
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1000);

    /* ---------- isolation ---------- */
    t.check('the page has no Node.js access (no require, process or Buffer)', (await app.ev("[typeof require, typeof process, typeof Buffer, typeof module].join()")) === 'undefined,undefined,undefined,undefined');
    t.check('the bridge exposes app functions only, not Electron internals', (await app.ev("typeof sageHost==='object'&&!('ipcRenderer' in sageHost)&&!('require' in window)")) === true);
    t.check('the page cannot reach the file system or a shell through the bridge', (await app.ev("Object.keys(sageHost).filter(k=>/fs|exec|spawn|shell|eval/i.test(k)).length")) === 0);

    /* ---------- links and navigation ---------- */
    const targetsBefore = (await (await fetch(`http://127.0.0.1:${app.port}/json`)).json()).filter(x => x.type === 'page').length;
    await app.ev("window.open('https://example.com/from-window-open');1"); await app.wait(600);
    t.check('a web link from window.open goes to the default browser (logged in tests) and no new window appears', opened().includes('https://example.com/from-window-open') && (await (await fetch(`http://127.0.0.1:${app.port}/json`)).json()).filter(x => x.type === 'page').length === targetsBefore);
    await app.ev("window.open('mailto:friend@example.com');1"); await app.wait(300);
    t.check('mailto links are allowed', opened().includes('mailto:friend@example.com'));
    await app.ev("location.href='https://example.com/navigate';1"); await app.wait(800);
    t.check('navigating the app window to a website is blocked, the link opens in the browser, and the app stays put', opened().includes('https://example.com/navigate') && (await stillApp()) === true);
    const before = opened().length;
    for (const evil of ['javascript:alert(1)', 'file:///C:/Windows/win.ini', 'ms-msdt:/id PCWDiagnostic', 'data:text/html,<h1>x</h1>', 'vbscript:msgbox(1)', 'https://user:pass@example.com/']) { await app.ev(`window.open(${JSON.stringify(evil)});1`); await app.wait(150); }
    t.check('dangerous or non-web link types are refused (nothing opened)', opened().length === before, opened().slice(before).join(' '));
    await app.ev("location.href='file:///C:/Windows/win.ini';1"); await app.wait(600);
    t.check('navigating to another local file is blocked', (await stillApp()) === true && opened().length === before);
    await app.ev("(()=>{const a=document.createElement('a');a.href='https://example.com/anchor';a.target='_blank';document.body.append(a);a.click();a.remove()})()"); await app.wait(500);
    t.check('a target=_blank link behaves the same way', opened().includes('https://example.com/anchor'));
    // notes links created by the app itself
    await app.ev("SageApp.tasks.add({title:'Link check',tag:1,est:15})"); await app.wait(300);
    await app.ev("SageApp.tasks.update(SageUI.read().tasks.find(t=>t.title==='Link check').id,{notes:'see https://example.com/notes-link'})"); await app.wait(300);
    await app.ev("SageUI.go('today')"); await app.wait(400);
    t.check('the app is still the same page after all of that, with no page errors', (await stillApp()) === true && app.errors.length === 0, app.errors.join(' | '));

    /* ---------- permissions ---------- */
    t.check('notifications can be granted (the one thing the app needs)', (await app.ev("Notification.requestPermission().then(p=>p)")) === 'granted');
    t.check('location is refused', (await app.ev("new Promise(r=>navigator.geolocation.getCurrentPosition(()=>r('granted'),e=>r('denied:'+e.code),{timeout:3000}))")) === 'denied:1');
    t.check('camera and microphone are refused', /NotAllowedError|NotFoundError/.test(await app.ev("navigator.mediaDevices.getUserMedia({video:true,audio:true}).then(()=>'granted',e=>e.name)")) && (await app.ev("navigator.permissions.query({name:'camera'}).then(r=>r.state,()=>'denied')")) !== 'granted');
    t.check('reading the clipboard is refused', (await app.ev("navigator.clipboard.readText().then(()=>'granted',e=>e.name)")) !== 'granted');

    /* ---------- content security policy ---------- */
    t.check('the main page declares a Content-Security-Policy that blocks network access', (await app.ev("(document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')||{}).content||''")).includes("connect-src 'none'"));
    t.check('the page cannot call out to a website', (await app.ev("fetch('https://example.com/').then(()=>'reached',e=>'blocked')")) === 'blocked');
    t.check('the page cannot read local files through fetch', (await app.ev("fetch('file:///C:/Windows/win.ini').then(()=>'reached',e=>'blocked')")) === 'blocked');
    t.check('injected remote scripts do not run', (await app.ev("new Promise(r=>{window.__x=0;const s=document.createElement('script');s.src='https://example.com/x.js';s.onload=()=>r('loaded');s.onerror=()=>r('blocked');document.head.append(s);setTimeout(()=>r('blocked'),1500)})")) === 'blocked');
    t.check('no widget or page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally { await app.close(); }
  process.exit(t.done() ? 1 : 0);
})();
