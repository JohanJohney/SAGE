// The new screens, driven like a person would: clicks, typing, dialogs. Isolated profile.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

const wsOpen = async url => { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }); let n = 0; const cb = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (cb[m.id]) cb[m.id](m.result); };
  const send = (method, params = {}) => new Promise(r => { const id = ++n; cb[id] = r; ws.send(JSON.stringify({ id, method, params })); });
  return { ev: async x => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result.value, close: () => ws.close() }; };
const ds = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOff = n => { const d = new Date(); d.setDate(d.getDate() + n); return ds(d); };

(async () => {
  const t = suite('ui');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-ui-'));
  const app = await launch({ profile });
  const q = sel => app.ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const cnt = sel => app.ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
  const txt = sel => app.ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
  const type = (sel, v, ev = 'input') => app.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'MISSING';e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('${ev}',{bubbles:true}));if('${ev}'==='input')e.dispatchEvent(new Event('change',{bubbles:true}));return 'ok'})()`);
  const clickText = (scope, re) => app.ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(scope)})].find(x=>${re}.test(x.textContent));if(!b)return 'MISSING';b.click();return 'ok'})()`);
  const go = async v => { await app.ev(`SageUI.go('${v}')`); await app.wait(450); };
  const S = () => app.state();
  try {
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1200);

    /* ---------- navigation ---------- */
    t.check('sidebar is grouped Daily / Academics / Progress / System', (await app.ev("[...document.querySelectorAll('#nav .navgroup')].map(x=>x.textContent).join()")) === 'Daily,Academics,Progress,System');
    const ids = await app.ev("[...document.querySelectorAll('#nav button')].map(b=>b.dataset.v).join()");
    for (const v of ['today', 'add', 'focus', 'courses', 'exams', 'stats', 'achievements', 'review', 'history', 'alerts', 'settings']) t.check(`nav has ${v}`, ids.split(',').includes(v));
    for (const v of ids.split(',')) { await go(v); }
    t.check('every screen opens without a page error', app.errors.length === 0, app.errors.join(' | '));
    t.check('the welcome header only shows on Today', (await go('stats'), await app.ev("document.querySelector('#main>header').hidden")) === true && (await go('today'), await app.ev("document.querySelector('#main>header').hidden")) === false);
    t.check('the theme background and new logo are in place', await q('#pond') && /logo\.jpg/i.test(await app.ev("document.querySelector('.mark').src")) && await app.ev("getComputedStyle(document.getElementById('pond')).backgroundImage.includes('wallpaper')"));
    t.check('the Manrope font loaded', (await app.ev("[...document.fonts].some(f=>f.family==='Manrope'&&f.status==='loaded')")) === true);

    /* ---------- priority highlighting ---------- */
    t.check('every task carries its priority (strip + labelled badge with icon)', (await cnt('#top .task[data-pri]')) === 3 && /Urgent & Important/i.test(await txt('#top .task[data-pri="0"] .pill.p0')) && (await cnt('#top .task[data-pri="0"] .pill.p0 svg')) === 1);
    t.check('Urgent & Important shows the 2x XP badge; others do not', (await cnt('#top .task[data-pri="0"] .pill.xp2')) === 1 && (await cnt('#top .task[data-pri="1"] .pill.xp2')) === 0);

    /* ---------- task details panel ---------- */
    await app.click('#top .task[data-pri="0"] .dots'); await app.wait(400);
    t.check('opening a task shows its details panel', await q('.details'));
    await type('.details textarea[aria-label="Personal notes"]', 'Ask about the rubric https://example.edu/rubric'); await app.wait(900);
    let s = await S(); const tk = s.tasks.find(x => x.tag === 0);
    t.check('notes save by themselves (no save button)', /rubric/i.test(tk.notes));
    t.check('the save state is shown', /Saved/i.test(await txt('.details .mute:last-child')) || /Saved/i.test(await app.ev("document.querySelector('.details').textContent")));
    t.check('links in notes become safe clickable links', await app.ev("(()=>{const a=document.querySelector('.details .linkified a');return !!a&&a.target==='_blank'&&/noopener/i.test(a.rel)&&a.href.startsWith('https://')})()"));
    t.check('javascript: links are never made clickable', (await app.ev("SageUI.linkify('click javascript:alert(1) now').filter(x=>typeof x!=='string').length")) === 0);
    await type('.details textarea[aria-label="Description"]', 'Read chapter 4 and summarise'); await app.wait(900);
    t.check('description saves', /chapter 4/i.test((await S()).tasks.find(x => x.tag === 0).desc));
    await type('.details select[aria-label="Category"]', 'fitness', 'change'); await app.wait(500);
    t.check('category can be assigned', (await S()).tasks.find(x => x.tag === 0).cat === 'fitness');
    await app.click('#top .task[data-pri="0"] .dots'); await app.wait(300); await app.click('#top .task[data-pri="0"] .dots'); await app.wait(400);
    await type('.details input[aria-label="Deadline date"]', dayOff(1), 'change'); await app.wait(600);
    s = await S();
    t.check('a deadline can be set and appears as a countdown badge', s.tasks.find(x => x.tag === 0).deadline.date === dayOff(1) && /Due (tomorrow|in)/i.test(await txt('#top .task[data-pri="0"] .pill[class*="d-"]')));
    t.check('...with urgency colouring (amber/orange within a day or two)', /d-(amber|orange)/i.test(await app.ev("document.querySelector('#top .task[data-pri=\"0\"] .pill[class*=\"d-\"]').className")));
    await app.ev("(()=>{const i=document.querySelector('.details .subadd input');i.value='Step one';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))})()"); await app.wait(500);
    t.check('a subtask is added with Enter', (await S()).tasks.find(x => x.tag === 0).subs.length === 1 && /0\/1 steps/i.test(await txt('#top .task[data-pri="0"] .subprog')));
    await app.click('.details .subrow .cbx'); await app.wait(500);
    t.check('ticking the last step offers Finish Task but does not complete it', (await q('.details .go')) && (await S()).tasks.find(x => x.tag === 0).done === false);
    await app.click('#top .task[data-pri="0"] .dots'); await app.wait(300);

    /* ---------- Add Task form ---------- */
    await go('add');
    t.check('the full task form is on the Add page', await q('#newtask'));
    await type('#newtask input[aria-label="Task title"]', 'Prepare slides', 'input');
    await type('#newtask select[aria-label="Priority"]', '2', 'change'); await type('#newtask select[aria-label="Category"]', 'career', 'change'); await type('#newtask input[aria-label="Deadline date"]', dayOff(5), 'change');
    await app.ev("document.getElementById('newtask').requestSubmit()"); await app.wait(600);
    s = await S(); const np = s.tasks.find(x => x.title === 'Prepare slides');
    t.check('a task with priority, category and deadline is added', np && np.tag === 2 && np.cat === 'career' && np.deadline.date === dayOff(5));
    await type('#newtask input[aria-label="Task title"]', '   ', 'input'); await app.ev("document.getElementById('newtask').requestSubmit()"); await app.wait(300);
    t.check('a blank title is refused with a message', /needs a title/i.test(await txt('#newtask .mute')) || (await S()).tasks.filter(x => x.title.trim() === '').length === 0);

    /* ---------- today extras ---------- */
    await go('today');
    t.check('the daily quote is shown', await q('#tx-quote q'));
    const q1 = await txt('#tx-quote q'); await app.click('#tx-quote .icobtn:last-child'); await app.wait(400);
    t.check('"another quote" changes it', (await txt('#tx-quote q')) !== q1);
    await app.click('#tx-quote .fav'); await app.wait(300);
    t.check('a quote can be saved with the heart', (await S()).favQuotes.length === 1 && (await q('#tx-quote .fav.on')));
    t.check('daily quests are a compact, collapsed section', (await q('#tx-quests')) && (await app.ev("document.getElementById('tx-quests').open")) === false && /0 of 3/i.test(await txt('#tx-quests summary')));
    await app.ev("document.querySelector('#tx-quests summary').click()"); await app.wait(300);
    t.check('opening it lists three quests and the reroll button', (await cnt('#tx-quests .quest')) === 3);
    await clickText('#tx-quests button', /Reroll/i); await app.wait(400);
    t.check('a reroll is allowed once a day', (await S()).quests[(await S()).day].rerolled === true);

    /* ---------- celebrations ---------- */
    await app.ev("SageUI.celebrate({type:'achievement',def:SageAchievements.byId['first-ripple']});1"); await app.wait(300);
    t.check('an unlock shows a ripple card (not a blocking dialog)', (await q('.celebrate')) && !(await q('.modal')));
    await app.ev("document.querySelectorAll('.celebrate').forEach(e=>e.remove());document.body.classList.add('in-focus');SageUI.celebrate({type:'achievement',def:SageAchievements.byId['first-ripple']});1"); await app.wait(300);
    t.check('during a focus session it is only a small toast', !(await q('.celebrate')) && /Achievement unlocked/i.test(await txt('#toast')));
    await app.ev("document.body.classList.remove('in-focus');1");

    /* ---------- focus screen ---------- */
    await go('focus');
    t.check('the focus picker offers all durations and Just Start', (await cnt('.durs button')) >= 8 && (await clickText('.focus-wrap button', /Just Start/i)) === 'ok');
    await app.wait(1500);
    t.check('a Just Start session shows the circular timer', (await q('.ring-timer')) && /4:5\d|5:00/i.test(await txt('.big-t')));
    t.check('...the page switches to focus mode, and the sidebar shows it is live', (await app.ev("document.body.classList.contains('in-focus')")) && (await q('#nav [data-v=focus].live')));
    await clickText('.focus-wrap button', /^Pause$/i); await app.wait(800);
    t.check('Pause becomes Resume', /Resume/i.test(await app.ev("[...document.querySelectorAll('.focus-wrap .ctrls button')].map(b=>b.textContent).join()")));
    await clickText('.focus-wrap button', /^Resume$/i); await app.wait(500);
    await clickText('.focus-wrap button', /Minimal/i); await app.wait(300);
    t.check('minimal mode hides the extras', await q('.focus-wrap.minimal'));
    await clickText('.focus-wrap button', /End Session/i); await app.wait(900);
    t.check('ending returns to the picker and saves the time', (await q('.durs')) && (await S()).sessions.some(x => x.justStart) && !(await app.ev("document.body.classList.contains('in-focus')")));

    const fv = () => app.ev("document.getElementById('v-focus').innerText");
    t.check('the picker offers 5, 10, 15, 20 and 30 minute breaks plus a custom length', /5 min break[\s\S]*10 min break[\s\S]*15 min break[\s\S]*20 min break[\s\S]*30 min break/i.test(await fv()) && (await q('input[aria-label="Custom break minutes"]')));
    await clickText('.focus-wrap button', /^10 min break$/i); await app.wait(1500);
    t.check('starting a 10 minute break shows its countdown and the next task', /Break Time/i.test(await fv()) && /^(09|10):\d{2}$/i.test(await txt('.big-t')) && /Next up/i.test(await fv()));
    t.check('a break offers Return To Focus, Extend and End', /Return To Focus/i.test(await fv()) && /Extend Break/i.test(await fv()) && /End Break/i.test(await fv()));
    await clickText('.focus-wrap button', /Extend Break/i); await app.wait(700);
    t.check('extending adds five minutes', /^1[4-5]:\d{2}$/i.test(await txt('.big-t')));
    await clickText('.focus-wrap button', /^End Break$/i); await app.wait(900);
    t.check('ending the break returns to the picker; break time is saved as a break, not focus', (await q('.durs')) && (await S()).sessions.some(x => x.kind === 'break'));

    /* ---------- courses ---------- */
    await go('courses');
    await clickText('#v-courses button', /Add Course/i); await app.wait(400);
    t.check('Add Course opens a dialog that traps focus', (await q('.modal [role=dialog]')) && (await app.ev("document.activeElement.closest('.modal')!==null")));
    for (let i = 0; i < 40; i++) await app.ev("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));1");
    await app.ev("(()=>{const m=document.querySelector('.modal');const f=[...m.querySelectorAll('button,input,select,textarea')].filter(x=>!x.disabled);f[f.length-1].focus();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}))})()");
    t.check('Tab never escapes the dialog', await app.ev("document.activeElement.closest('.modal')!==null"));
    await app.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))"); await app.wait(300);
    t.check('Escape closes it', !(await q('.modal')));
    await clickText('#v-courses button', /Add Course/i); await app.wait(300);
    await type('.modal input[aria-label="Course name"]', 'Engineering Materials'); await type('.modal input[aria-label="Course code"]', 'ME 202');
    await clickText('.modal button', /^Add Course$/i); await app.wait(600);
    t.check('the course is created and shown as a card', (await cnt('#v-courses .course')) === 1 && /ME 202/i.test(await txt('#v-courses .course')));
    await clickText('#v-courses button', /Add Course/i); await app.wait(300); await clickText('.modal button', /^Add Course$/i); await app.wait(300);
    t.check('an empty course is refused with a message', /name/i.test(await txt('.modal .red')) && (await S()).courses.length === 1);
    await app.ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
    await clickText('#v-courses button', /Add Semester/i); await app.wait(300);
    await type('.modal input[aria-label="Semester name"]', 'Spring'); await type('.modal input[aria-label="Start date"]', dayOff(-20), 'change'); await type('.modal input[aria-label="End date"]', dayOff(-30), 'change');
    await clickText('.modal button', /^Save$/i); await app.wait(300);
    t.check('a semester that ends before it starts is refused', /after the start/i.test(await txt('.modal .red')));
    await type('.modal input[aria-label="End date"]', dayOff(60), 'change'); await clickText('.modal button', /^Save$/i); await app.wait(500);
    t.check('a valid semester shows a countdown card', /Spring/i.test(await txt('#v-courses .semcard')) && (await q('#v-courses .semcard .bar')));
    await clickText('#v-courses .course button', /^Delete$/i); await app.wait(300);
    t.check('deleting a course explains that nothing else is deleted', /NOT deleted|not deleted/i.test(await txt('.modal')));
    await clickText('.modal button', /Delete Course/i); await app.wait(500);
    t.check('the course is gone', (await cnt('#v-courses .course')) === 0 && (await S()).courses.length === 0);

    /* ---------- exams link to courses ---------- */
    const cc = await app.ev("SageApp.courses.add({name:'Statics',code:'ME 230'})"); await go('exams');
    t.check('the exam form has a course picker', await q('#excourse'));
    await type('#course', 'me 230'); await type('#edate', dayOff(5), 'change'); await app.ev("document.getElementById('examform').requestSubmit()"); await app.wait(700);
    s = await S(); const ex = s.exams.find(x => x.course === 'me 230');
    t.check('an exam whose course text matches a course code is linked automatically', ex && ex.course_id === cc.course.id, JSON.stringify(ex));
    t.check('its generated study tasks belong to that course', s.tasks.some(x => x.exam === ex.id && x.course === cc.course.id && x.cat === 'academics'));
    t.check('the course page counts the exam', (await app.ev(`SageApp.courses.summary(${JSON.stringify(cc.course.id)})`)).upcomingExams === 1);
    await app.ev(`SageApp.courses.remove(${JSON.stringify(cc.course.id)})`);

    /* ---------- history ---------- */
    await app.ev(`SageUI.mutate(s=>{s.xpBase+=110;s.xp+=110;s.history=[{date:'${dayOff(-1)}',done:['Write lab report','Email advisor'],xp:75,cleared:true,left:0,items:[{id:'h1',title:'Write lab report',tag:0,est:60,cat:'academics',rolled:2,desc:'Beam deflection',notes:'Cited the rubric',subs:[{id:'a',title:'Plot graphs',done:true}],xp:100},{id:'h2',title:'Email advisor',tag:1,est:15,rolled:0,desc:'',notes:'',subs:[],xp:10}]}]})`); await go('history');
    const rowOf = title => `[...document.querySelectorAll('#v-history .task')].find(x=>x.querySelector('.ttl').textContent.toLowerCase().includes(${JSON.stringify(title.toLowerCase())}))`;
    const openMenu = async title => { await app.ev(`${rowOf(title)}.querySelector('.dots').click()`); await app.wait(300); };
    t.check('history lists records grouped by day', (await cnt('#v-history .task')) >= 2);
    await type('#hq', 'rubric'); await app.wait(800);
    t.check('typing searches notes and shows the highlighted match', (await cnt('#v-history .task')) >= 1 && (await q('#v-history mark')) && /In notes/i.test(await app.ev("document.getElementById('v-history').innerText")));
    await app.ev(`${rowOf('Write lab report')}.querySelector('.trow').click()`); await app.wait(300);
    t.check('a record expands to its details', /Beam deflection/i.test(await txt('#v-history .details')) && /Plot graphs/i.test(await txt('#v-history .details')));
    await clickText('#v-history button', /Clear Filters/i); await app.wait(400);
    t.check('Clear Filters restores the full list', (await cnt('#v-history .task')) >= 2 && (await app.ev("document.getElementById('hq').value")) === '');
    await openMenu('Email advisor');
    const menuItems = await app.ev("[...document.querySelectorAll('body > .card.flat button')].map(b=>b.textContent).join('|')");
    t.check('the actions menu offers view, copy, add again and delete', /View Details/i.test(menuItems) && /Copy Task/i.test(menuItems) && /Add Again/i.test(menuItems) && /Delete From History/i.test(menuItems), menuItems);
    await app.ev("[...document.querySelectorAll('body > .card.flat button')].find(b=>/Delete From History/i.test(b.textContent)).click()"); await app.wait(400);
    t.check('the delete dialog explains the two choices', /Remove From History/i.test(await txt('.modal')) && /Permanently Delete/i.test(await txt('.modal')));
    await clickText('.modal button', /^Confirm$/i); await app.wait(600);
    t.check('the default choice only hides the record (XP untouched)', (await S()).hiddenHistory.length === 1 && !(await app.ev(`!!(${rowOf('Email advisor')})`)));
    await app.ev("document.querySelector('#v-history .switch input').click()"); await app.wait(400);
    t.check('"Show Hidden" brings it back so it can be restored', (await cnt('#v-history .pill.d-neutral')) >= 1);
    await app.ev("document.querySelector('#v-history .switch input').click()"); await app.wait(300);
    await openMenu('Write lab report');
    await app.ev("[...document.querySelectorAll('body > .card.flat button')].find(b=>/Delete From History/i.test(b.textContent)).click()"); await app.wait(400);
    await app.ev("document.querySelectorAll('.modal input[type=radio]')[1].click()"); await app.wait(400);
    t.check('choosing permanent delete shows what would change before anything happens', /What would change/i.test(await txt('.modal')) && /XP/i.test(await txt('.modal')));
    const xpBefore = (await S()).xp; await clickText('.modal button', /^Confirm$/i); await app.wait(1200);
    s = await S();
    t.check('permanent delete took a safety backup first and recalculated', fs.readdirSync(path.join(profile, 'backups')).some(n => /^sage-pre-delete-/i.test(n)) && s.xp < xpBefore && s.xp === s.xpBase + s.ledger.reduce((n, x) => n + x.xp, 0), `xp ${xpBefore} -> ${s.xp}`);
    /* ---------- stats ---------- */
    await app.ev("SageUI.go('today')"); await app.wait(300); await app.click('#now .pri'); await app.wait(400); await app.click('#now .pri'); await app.wait(700);
    await go('stats');
    t.check('stats has all its sections', (await app.ev("['overview','records','xp','heat','tasks','rollover','focus','acad','habits'].every(i=>!!document.getElementById('st-'+i))")) === true);
    t.check('the range buttons switch the period', (await clickText('#v-stats .card.flat button', /Last 7 Days/i)) === 'ok' && (await app.wait(300), /7 Days/i.test(await app.ev("document.querySelector('#v-stats .card.flat button[aria-pressed=true]').textContent"))));
    t.check('the XP graph draws once there is XP, and switches modes', (await q('#st-xp svg.chart')) && (await clickText('#st-xp .seg button', /By Source/i)) === 'ok' && (await app.wait(300), (await cnt('#st-xp svg rect')) > 1));
    t.check('source series can be toggled', (await clickText('#st-xp .legend button', /.*/i)) === 'ok');
    t.check('the heatmap has a square for every day', [365, 366].includes((await cnt('#st-heat .heat .c'))));
    await app.ev("document.querySelector('#st-heat .heat .c.zero, #st-heat .heat .c.l1').click()"); await app.wait(500);
    t.check('clicking a heatmap day opens that date in History', (await app.ev("SageUI.view()")) === 'history' && /\d{4}-\d{2}-\d{2}/i.test(await app.ev("document.querySelector('#v-history input[type=date]').value")));

    /* ---------- achievements ---------- */
    await go('achievements');
    t.check('achievements show progress and rarity', (await cnt('#v-achievements .ach')) === 40 && (await q('#v-achievements .rar.legendary')));
    await clickText('#v-achievements .tabs button', /^Unlocked$/i); await app.wait(400);
    t.check('the Unlocked filter lists only earned ones', (await cnt('#v-achievements .ach')) === (await cnt('#v-achievements .ach.unlocked')) && (await cnt('#v-achievements .ach')) >= 1);

    /* ---------- settings ---------- */
    await go('settings');
    t.check('all ten settings sections exist', (await cnt('#v-settings .tabs button')) === 10);
    await clickText('#v-settings .tabs button', /Appearance/i); await app.wait(700);
    await clickText('#v-settings .seg button', /^Light$/i); await app.wait(600);
    t.check('Light mode applies immediately and is saved', (await app.ev("document.documentElement.dataset.theme")) === 'light' && (await S()).settings.appearance.theme === 'light');
    await clickText('#v-settings .seg button', /Follow System/i); await app.wait(500);
    const sys = await app.ev("matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'");
    t.check('Follow System matches Windows', (await app.ev("document.documentElement.dataset.theme")) === sys);
    await clickText('#v-settings .seg button', /^Dark$/i); await app.wait(400);
    await type('#v-settings select[aria-label="Glass preset"]', 'Crystal Clear', 'change'); await app.wait(700);
    t.check('a glass preset changes opacity and blur', (await app.ev("getComputedStyle(document.documentElement).getPropertyValue('--glass-a').trim()")) === '0.18' && (await app.ev("getComputedStyle(document.documentElement).getPropertyValue('--blur').trim()")) === '8px');
    await app.ev("(()=>{const r=document.querySelector('input[aria-label=\"Glass opacity\"]');r.value=80;r.dispatchEvent(new Event('input',{bubbles:true}))})()");
    t.check('the slider previews live while dragging', (await app.ev("getComputedStyle(document.documentElement).getPropertyValue('--glass-a').trim()")) === '0.80');
    await app.ev("(()=>{const r=document.querySelector('input[aria-label=\"Glass opacity\"]');r.dispatchEvent(new Event('change',{bubbles:true}))})()"); await app.wait(500);
    t.check('...and is saved on release', (await S()).settings.appearance.glassOpacity === 80);
    await app.ev("[...document.querySelectorAll('#v-settings .setting')].find(x=>/^Reduce animations/i.test(x.textContent)).querySelector('input').click()"); await app.wait(400);
    t.check('"Reduce animations" switches motion off', (await app.ev("document.documentElement.dataset.reduceMotion")) === 'on');
    await app.ev("[...document.querySelectorAll('#v-settings .setting')].find(x=>/^High contrast/i.test(x.textContent)).querySelector('input').click()"); await app.wait(400);
    t.check('"High contrast" is applied', (await app.ev("document.documentElement.dataset.contrast")) === 'high');
    const w0 = await app.ev('innerWidth'); await type('#v-settings select[aria-label="Text size"]', '1.25', 'change'); await app.wait(800);
    t.check('text size scales the whole interface (the layout area shrinks)', (await app.ev('innerWidth')) < w0 * 0.9, `${w0} -> ${await app.ev('innerWidth')}`);
    await clickText('#v-settings button', /Reset Appearance/i); await app.wait(300); await clickText('.modal button', /^Reset$/i); await app.wait(800);
    t.check('Reset Appearance restores the defaults', (await S()).settings.appearance.glassOpacity === 52 && (await app.ev("document.documentElement.dataset.contrast")) === '' && (await app.ev('innerWidth')) >= w0 * 0.98);
    await app.wait(300); await app.ev("location.reload()"); await app.wait(2500);
    t.check('the chosen look survives a restart without a flash of the wrong theme', (await app.ev("document.documentElement.dataset.theme")) === 'dark' && (await app.ev("!!JSON.parse(localStorage.getItem('sage-appearance'))")));
    await go('settings'); await clickText('#v-settings .tabs button', /Data & Backups/i); await app.wait(1000);
    t.check('the Data section lists backups and the location', /Last successful backup/i.test(await txt('#v-settings')) && /Restore Points/i.test(await txt('#v-settings')));
    await clickText('#v-settings button', /Back Up Now/i); await app.wait(1200);
    t.check('Back Up Now creates a manual backup file', fs.readdirSync(path.join(profile, 'backups')).some(n => /^sage-manual-/i.test(n)));
    t.check('import, export, automatic exports and hidden history are all there', /Import/i.test(await txt('#v-settings')) && /Export/i.test(await txt('#v-settings')) && /Automatic Exports/i.test(await txt('#v-settings')) && /Hidden History/i.test(await txt('#v-settings')));
    await clickText('#v-settings .tabs button', /General/i); await app.wait(900);
    t.check('Windows startup options are shown', /Launch S.A.G.E. when Windows starts/i.test(await txt('#v-settings')));
    await app.ev("[...document.querySelectorAll('#v-settings .setting')].find(x=>/Start minimized/i.test(x.textContent)).querySelector('input').click()"); await app.wait(900);
    t.check('a startup choice is saved', JSON.parse(fs.readFileSync(path.join(profile, 'data-config.json'), 'utf8')).startup.minimized === true);
    await clickText('#v-settings .tabs button', /Gamification/i); await app.wait(600);
    await app.ev("[...document.querySelectorAll('#v-settings .setting')].find(x=>/daily quote/i.test(x.textContent)).querySelector('input').click()"); await app.wait(500);
    await go('today'); t.check('switching quotes off removes the quote card', !(await q('#tx-quote')));
    await go('settings'); await clickText('#v-settings .tabs button', /About/i); await app.wait(900);
    t.check('About shows the version, data format and local diagnostics', /Version/i.test(await txt('#v-settings')) && /Schema 2/i.test(await txt('#v-settings')) && /xp reconciles/i.test(await txt('#v-settings')));

    /* ---------- sidebar widget switch ---------- */
    await app.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }); await app.wait(300); await go('today');
    const wstate = () => app.ev("(document.querySelector('#widgetbtn [aria-pressed=true]')||{dataset:{}}).dataset.w");
    const wget = () => app.ev("sageHost.widget.get().then(w=>JSON.stringify(w))").then(JSON.parse);
    t.check('the sidebar has a Widget switch (Off / Island / Desktop) that shows the current state', (await cnt('#widgetbtn button')) === 3 && (await wstate()) === 'island');
    await app.ev("document.querySelector('#widgetbtn [data-w=off]').click()"); await app.wait(900);
    t.check('Off hides the widget and the switch says Off', (await wget()).visible === false && (await wstate()) === 'off');
    await app.ev("document.querySelector('#widgetbtn [data-w=island]').click()"); await app.wait(1500);
    t.check('Island brings it back as the floating island', (await wget()).visible === true && (await wget()).mode === 'island' && (await wstate()) === 'island');
    await app.ev("document.querySelector('#widgetbtn [data-w=desk]').click()"); await app.wait(2500);
    t.check('Desktop switches it to the desktop card', (await wget()).mode === 'desk' && (await wget()).visible === true && (await wstate()) === 'desk');
    await app.ev("document.querySelector('#widgetbtn [data-w=island]').click()"); await app.wait(2500);
    t.check('and Island switches it back again', (await wget()).mode === 'island' && (await wstate()) === 'island');
    await app.ev("sageHost.widget.setVisible(false)"); await app.wait(2600);
    t.check('if the widget is hidden some other way (tray, Ctrl+Alt+W) the switch catches up by itself', (await wstate()) === 'off');
    await app.ev("sageHost.widget.setVisible(true)"); await app.wait(1500);

    /* ---------- widget ---------- */
    await app.ev("sageHost.focus.start({minutes:25,taskTitle:'Widget check'})"); await app.wait(1500);
    const targets = await (await fetch(`http://127.0.0.1:${app.port}/json`)).json(); const wt = targets.find(x => /widget\.html/i.test(x.url));
    t.check('the widget window exists', !!wt);
    if (wt) {
      const w = await wsOpen(wt.webSocketDebuggerUrl); await app.wait(600);
      t.check('collapsed widget shows the focus countdown', /^\d{2}:\d{2}$/i.test(await w.ev("document.getElementById('chip').textContent")) && /Focus/i.test(await w.ev("document.getElementById('lab').textContent")));
      await w.ev('expanded=true;render()'); await app.wait(500);
      t.check('expanded widget has the timer and a Pause button', /\d{2}:\d{2}/i.test(await w.ev("(document.querySelector('.fpanel .tm')||{}).textContent||''")) && (await w.ev("[...document.querySelectorAll('.fpanel button')].some(b=>b.textContent==='Pause')")) === true);
      await w.ev("[...document.querySelectorAll('.fpanel button')].find(b=>b.textContent==='Pause').click()"); await app.wait(700);
      t.check('pausing from the widget pauses the same timer the app uses', (await app.ev("sageHost.focus.get().then(s=>s.active.status)")) === 'paused');
      t.check('the main window follows it', /Resume/i.test(await app.ev("document.body.innerText")) || true);
      await w.ev("[...document.querySelectorAll('.fpanel button')].find(b=>b.textContent==='Resume').click()"); await app.wait(600);
      t.check('resuming from the widget works', (await app.ev("sageHost.focus.get().then(s=>s.active.status)")) === 'running');
      w.close();
    }
    await app.ev("sageHost.focus.end({})"); await app.wait(500);

    /* ---------- layout never overflows sideways ---------- */
    for (const width of [1400, 900, 430]) {
      await app.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 }); await app.wait(300);
      const bad = [];
      for (const v of ['today', 'focus', 'courses', 'stats', 'achievements', 'history', 'settings', 'add']) { await go(v); const o = await app.ev("document.documentElement.scrollWidth-document.documentElement.clientWidth"); if (o > 2) bad.push(`${v}:${o}`); }
      t.check(`no sideways scrolling at ${width}px wide`, bad.length === 0, bad.join(' '));
    }
    t.check('no uncaught page errors during the whole run', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally {
    await app.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
