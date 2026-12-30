// First run, as a brand new person would see it: name -> habits -> tasks -> tour -> last touches. Isolated profile.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

const dayOff = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

(async () => {
  const t = suite('onboarding');
  const shots = process.argv[2];
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-ob-'));
  const app = await launch({ profile });
  const q = sel => app.ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const cnt = sel => app.ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const txt = sel => app.ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
  const sheetText = () => app.ev("document.getElementById('sheetbody').innerText");
  const set = (sel, v, ev = 'input') => app.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'MISSING';e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('${ev}',{bubbles:true}));return 'ok'})()`);
  const press = re => app.ev(`(()=>{const b=[...document.querySelectorAll('#sheet button')].find(x=>${re}.test(x.textContent.trim()));if(!b)return 'MISSING';b.click();return 'ok'})()`);
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); const r = await app.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, n + '.png'), Buffer.from(r.data, 'base64')); };
  try {
    await app.send('Emulation.setDeviceMetricsOverride', { width: 1300, height: 900, deviceScaleFactor: 1, mobile: false }); await app.wait(1500);

    t.check('a new install opens the setup, not the planner', !(await app.ev("document.getElementById('sheet').hidden")) && /Welcome To S.A.G.E./i.test(await sheetText()) && (await app.ev("document.getElementById('main').hidden")) === true);
    t.check('it explains what S.A.G.E. is', /Smart Assistant/i.test(await sheetText()));
    await shot('1-name');

    await press(/^Get Started$/i); await app.wait(300);
    t.check('a name is required (with a clear message)', /enter your name/i.test(await sheetText()) && /Welcome To/i.test(await sheetText()));
    await set('input[aria-label="Your name"]', '   ', 'input'); await press(/^Get Started$/i); await app.wait(300);
    t.check('spaces alone do not count as a name', /enter your name/i.test(await sheetText()));
    await set('input[aria-label="Your name"]', 'Ada'); await press(/^Get Started$/i); await app.wait(300);
    t.check('step 2 is Daily Habits with three starter habits and ideas', /Daily Habits/i.test(await sheetText()) && (await cnt('#sheet input[aria-label="Habit"]')) === 3 && (await cnt('#sheet [aria-label="Habit ideas"] button')) === 8);
    await shot('2-habits');

    await press(/^Back$/i); await app.wait(300);
    t.check('Back returns to the name and keeps what was typed', (await app.ev("document.querySelector('input[aria-label=\"Your name\"]').value")) === 'Ada');
    await press(/^Get Started$/i); await app.wait(300);
    await set('#sheet input[aria-label="Habit"]', 'Run 5K'); await press(/^\+ Read 20 Minutes$/i); await app.wait(200); await press(/^\+ Read 20 Minutes$/i); await app.wait(200);
    t.check('an idea chip fills a habit once (never twice)', (await app.ev("[...document.querySelectorAll('#sheet input[aria-label=Habit]')].map(i=>i.value).filter(v=>v==='Read 20 Minutes').length")) === 1);
    await press(/^Add Another Habit$/i); await app.wait(200);
    await press(/^Continue$/i); await app.wait(300);
    t.check('step 3 is First Tasks', /Your First Tasks/i.test(await sheetText()) && (await cnt('#sheet input[aria-label="Task title"]')) === 3);
    await shot('3-tasks');
    await set('#sheet input[aria-label="Task title"]', 'Finish lab report');
    await app.ev("(()=>{const r=document.querySelector('#sheet [aria-label=Priority]');r.value='0';r.dispatchEvent(new Event('change',{bubbles:true}));const e=document.querySelector('#sheet [aria-label=\"Time needed\"]');e.value='60';e.dispatchEvent(new Event('change',{bubbles:true}))})()");
    await press(/^Continue$/i); await app.wait(300);

    t.check('then a six-part tour of what S.A.G.E. does', /Tour 1 Of 6/i.test(await sheetText()) && /Your Day, On One Page/i.test(await sheetText()));
    await shot('4-tour');
    const titles = [];
    for (let i = 0; i < 6; i++) { titles.push((await txt('#sheetbody h3')).trim()); if (i < 5) { await press(/^Next$/i); await app.wait(200); } }
    t.check('the tour covers planning, tasks, focus, courses, XP & achievements, and privacy', ['Your Day', 'Tasks That', 'Focus Mode', 'Courses & Exams', 'XP, Levels', 'Yours, On This'].every((k, i) => titles[i].toLowerCase().includes(k.toLowerCase())), titles.join(' | '));
    await shot('5-tour-end');
    await press(/^Back$/i); await app.wait(200); await press(/^Next$/i); await app.wait(200);
    await press(/^Next$/i); await app.wait(300);
    t.check('after the last slide comes Last Touches (morning nudge, optional exams)', /Last Touches/i.test(await sheetText()) && (await q('#ob-time')));
    await shot('6-last');
    await set('#sheet input[aria-label="Course"]', 'MATH 101'); await set('#sheet input[aria-label="Exam date"]', dayOff(3), 'change');
    await press(/^Build My Planner$/i); await app.wait(1500);

    const s = await app.state();
    t.check('the setup closes and the planner opens', (await app.ev("document.getElementById('sheet').hidden")) === true && (await app.ev("document.getElementById('main').hidden")) === false);
    t.check('the name was saved and is shown in the greeting', s.name === 'Ada' && /Ada/i.test(await txt('#hello')));
    t.check('the habit they typed replaced the first starter and the other starters stayed', s.habits.map(h => h.name).slice(0, 3).join('|') === 'Run 5K|Study 1 Hour|No Phone First 30 Minutes', s.habits.map(h => h.name).join('|'));
    t.check('...including the idea chip, and no empty habit', s.habits.some(h => h.name === 'Read 20 Minutes') && s.habits.every(h => h.name.trim()));
    const mine = s.tasks.find(x => x.title === 'Finish lab report');
    t.check('their own task was saved with its priority and size', mine && mine.tag === 0 && mine.est === 60 && mine.done === false);
    t.check('no sample tasks were added when they wrote their own', !s.tasks.some(x => x.sample));
    t.check('the exam was saved and generated study tasks', s.exams.some(x => x.course === 'MATH 101') && s.tasks.some(x => x.exam), JSON.stringify({ exams: s.exams, day: s.day, tasks: s.tasks.map(x => x.title) }));
    t.check('the morning nudge time was kept', s.nudge === '08:00');
    t.check('XP, level and streak start clean', s.xp === 0 && !app.errors.length, app.errors.join(' | '));

    /* replay from Settings */
    await app.ev("SageUI.go('settings')"); await app.wait(500);
    await app.ev("[...document.querySelectorAll('#v-settings .tabs button')].find(b=>/About/i.test(b.textContent)).click()"); await app.wait(800);
    t.check('Settings > About has a Replay The Tour button', (await app.ev("[...document.querySelectorAll('#v-settings button')].some(b=>/Replay The Tour/i.test(b.textContent))")) === true);
    await app.ev("[...document.querySelectorAll('#v-settings button')].find(b=>/Replay The Tour/i.test(b.textContent)).click()"); await app.wait(400);
    t.check('the replay shows the tour only (no name or habit questions)', /Tour 1 Of 6/i.test(await sheetText()) && !(await q('input[aria-label="Your name"]')));
    for (let i = 0; i < 5; i++) { await press(/^Next$/i); await app.wait(120); }
    t.check('the last slide has a Done button that closes it without changing data', (await press(/^Done$/i)) === 'ok' && (await app.ev("document.getElementById('sheet').hidden")) === true && (await app.state()).habits.length === s.habits.length);

    /* phone width: the wizard must fit */
    await app.send('Emulation.setDeviceMetricsOverride', { width: 400, height: 800, deviceScaleFactor: 1, mobile: true }); await app.wait(300);
    await app.ev("SageUI.tour()"); await app.wait(400);
    t.check('at phone width the setup card fits without sideways scrolling', (await app.ev("document.documentElement.scrollWidth-document.documentElement.clientWidth")) <= 2 && (await app.ev("document.querySelector('#sheet>div').getBoundingClientRect().right<=innerWidth+1")) === true);
    await shot('7-phone');
    t.check('no page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally { await app.close(); }

  /* skipping: a working planner with defaults, no name */
  const p2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-ob2-'));
  const a2 = await launch({ profile: p2 });
  try {
    await a2.wait(1500);
    await a2.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await a2.wait(1200);
    const s2 = await a2.state();
    t.check('Skip Setup gives a working planner with default habits and sample tasks', s2.setup && s2.habits.length === 3 && s2.tasks.length === 3 && s2.tasks.every(x => x.sample));
    t.check('...and a friendly fallback name that can be changed in Settings', /Friend/i.test(await a2.ev("document.getElementById('hello').textContent")));
    // the wizard never reappears once finished
    await a2.ev('location.reload()'); await a2.wait(2500);
    t.check('after a restart the setup does not come back', (await a2.ev("document.getElementById('sheet').hidden")) === true && (await a2.state()).setup === true);
  } catch (e) { t.check('skip flow ran', false, e.stack || e.message); } finally { await a2.close(); }

  /* an install that already has data but never gave a name (for example one set up by an older version) gets a one-time welcome */
  const p3 = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-ob3-'));
  const a3 = await launch({ profile: p3 });
  try {
    await a3.wait(1500);
    await a3.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await a3.wait(1200);
    await a3.ev("SageUI.mutate(s=>{s.habits=[{id:'keep1',name:'Keep Me',icon:'x',days:[]}];delete s.welcomed;s.name=''})"); await a3.wait(500);
    const before = await a3.state();
    await a3.ev('location.reload()'); await a3.wait(3200);
    const txt3 = () => a3.ev("document.getElementById('sheetbody').innerText");
    t.check('existing data without a name: the planner opens and then offers a welcome (name + tour)', (await a3.ev("document.getElementById('sheet').hidden")) === false && /Welcome To S\.A\.G\.E\./i.test(await txt3()) && /Nothing you have saved is changed/i.test(await txt3()));
    t.check('...it does not ask about habits or tasks', !(await a3.ev("!!document.querySelector('#sheet input[aria-label=Habit]')")));
    await a3.ev("(()=>{const i=document.querySelector('#sheet input[aria-label=\"Your name\"]');i.value='Sam';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await a3.ev("[...document.querySelectorAll('#sheet button')].find(b=>/^Show Me Around$/i.test(b.textContent.trim())).click()"); await a3.wait(300);
    t.check('the tour follows', /Tour 1 Of 6/i.test(await txt3()));
    for (let i = 0; i < 5; i++) { await a3.ev("[...document.querySelectorAll('#sheet button')].find(b=>/^Next$/i.test(b.textContent.trim())).click()"); await a3.wait(120); }
    await a3.ev("[...document.querySelectorAll('#sheet button')].find(b=>/^Done$/i.test(b.textContent.trim())).click()"); await a3.wait(800);
    const after = await a3.state();
    t.check('the name is saved and shown, the welcome closes', after.name === 'Sam' && after.welcomed === true && (await a3.ev("document.getElementById('sheet').hidden")) === true && /Sam/i.test(await a3.ev("document.getElementById('hello').textContent")));
    t.check('nothing else was touched (habits, tasks, XP)', JSON.stringify(after.habits.map(h => h.name)) === JSON.stringify(before.habits.map(h => h.name)) && after.tasks.length === before.tasks.length && after.xp === before.xp);
    await a3.ev('location.reload()'); await a3.wait(3200);
    t.check('it never comes back', (await a3.ev("document.getElementById('sheet').hidden")) === true);
    // "Not Now" also means never again
    await a3.ev("SageUI.mutate(s=>{delete s.welcomed;s.name=''})"); await a3.ev('location.reload()'); await a3.wait(3200);
    await a3.ev("[...document.querySelectorAll('#sheet button')].find(b=>/^Not Now$/i.test(b.textContent.trim())).click()"); await a3.wait(700);
    await a3.ev('location.reload()'); await a3.wait(3200);
    t.check('"Not Now" closes it and it does not return', (await a3.ev("document.getElementById('sheet').hidden")) === true && (await a3.state()).welcomed === true);
    t.check('no page errors', a3.errors.length === 0, a3.errors.join(' | '));

    /* Start Over (Settings > About): safety backup first, then the full first-time setup again; restore brings everything back */
    await a3.ev("SageUI.mutate(s=>{s.name='Sam';s.xp=40;s.xpBase=40;s.habits=[{id:'k',name:'Keep Me',icon:'x',days:[]}];s.settings=Object.assign({},s.settings,{appearance:Object.assign({},(s.settings||{}).appearance,{glassOpacity:77})})})"); await a3.wait(600);
    await a3.ev("SageUI.go('settings')"); await a3.wait(500);
    await a3.ev("[...document.querySelectorAll('#v-settings .tabs button')].find(b=>/About/i.test(b.textContent)).click()"); await a3.wait(900);
    await a3.ev("[...document.querySelectorAll('#v-settings button')].find(b=>/Start Over/i.test(b.textContent)).click()"); await a3.wait(500);
    t.check('Start Over asks first, and says a restore point is saved', /restore point/i.test(await a3.ev("(document.querySelector('.modal')||{}).textContent||''")));
    await a3.ev("[...document.querySelectorAll('.modal button')].find(b=>/^Start Over$/i.test(b.textContent.trim())).click()"); await a3.wait(1800);
    t.check('the full first-time setup opens (name first)', (await a3.ev("document.getElementById('sheet').hidden")) === false && /Welcome To S\.A\.G\.E\./i.test(await txt3()) && /Setup takes about two minutes/i.test(await txt3()));
    const reset = await a3.state();
    t.check('the planner is blank again, but appearance settings are kept', reset.setup === false && reset.xp === 0 && reset.habits.length === 0 && reset.settings && reset.settings.appearance && reset.settings.appearance.glassOpacity === 77);
    const bk = await a3.ev("sageHost.backups.list().then(b=>JSON.stringify(b.items.map(i=>[i.type,i.id])))");
    t.check('a "before start over" restore point was saved', /pre-reset/.test(bk), bk);
    const rid = JSON.parse(bk).find(x => x[0] === 'pre-reset')[1];
    await a3.ev(`sageHost.backups.restore(${JSON.stringify(rid)})`); await a3.wait(3500);
    const back = await a3.state();
    t.check('restoring that point brings back the name, XP and habits', back.name === 'Sam' && back.xp === 40 && back.habits.some(h => h.name === 'Keep Me') && back.setup === true);
  } catch (e) { t.check('welcome flow ran', false, e.stack || e.message); } finally { await a3.close(); }
  process.exit(t.done() ? 1 : 0);
})();
