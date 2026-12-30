// The SageApp layer end to end (isolated profile): tasks, subtasks, categories, courses, rollover, history, stats, quotes, reminders.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

const reconciles = s => s.xp === s.xpBase + s.ledger.reduce((n, x) => n + x.xp, 0);
const ds = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shiftDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return ds(d); };

(async () => {
  const t = suite('app-api');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-api-'));
  const app = await launch({ profile });
  const A = (expr) => app.ev(`(async()=>JSON.parse(JSON.stringify(await (${expr}))))()`);
  try {
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()");
    await app.wait(1200);
    let s = await app.state();
    const id = s.tasks[0].id;

    /* ---------- task details ---------- */
    t.check('description, notes, priority and duration update', (await A(`SageApp.tasks.update(${JSON.stringify(id)},{desc:'Read chapter 4',notes:'Ask about the rubric https://example.edu',tag:2,est:60})`)).ok);
    s = await app.state(); const tk = s.tasks.find(x => x.id === id);
    t.check('...and are saved', tk.desc === 'Read chapter 4' && /rubric/.test(tk.notes) && tk.tag === 2 && tk.est === 60);
    t.check('bad input is refused with a reason', (await A(`SageApp.tasks.update(${JSON.stringify(id)},{cat:'ghost'})`)).ok === false && (await A(`SageApp.tasks.update(${JSON.stringify(id)},{deadline:{date:'2026-02-31'}})`)).ok === false && (await A(`SageApp.tasks.update(${JSON.stringify(id)},{title:'  '})`)).ok === false && (await A(`SageApp.tasks.update(${JSON.stringify(id)},{est:7})`)).ok === false);
    t.check('deadline (date + time) saves; countdown label is real', (await A(`SageApp.tasks.update(${JSON.stringify(id)},{deadline:{date:'${shiftDays(3)}',time:null}})`)).ok && /Due in (2|3) days/.test((await A(`SageApp.deadlines.describe(${JSON.stringify(id)})`)).label));

    /* ---------- subtasks ---------- */
    for (const n of ['Review', 'Calculations', 'Write-up']) await A(`SageApp.tasks.addSub(${JSON.stringify(id)},'${n}')`);
    s = await app.state(); const subs = s.tasks.find(x => x.id === id).subs;
    t.check('three subtasks added in order', subs.map(x => x.title).join() === 'Review,Calculations,Write-up');
    await A(`SageApp.tasks.toggleSub(${JSON.stringify(id)},${JSON.stringify(subs[0].id)})`); await A(`SageApp.tasks.toggleSub(${JSON.stringify(id)},${JSON.stringify(subs[1].id)})`);
    const last = await A(`SageApp.tasks.toggleSub(${JSON.stringify(id)},${JSON.stringify(subs[2].id)})`);
    t.check('finishing the last subtask reports allDone but does NOT complete the parent', last.allDone === true && last.progress.done === 3 && (await app.state()).tasks.find(x => x.id === id).done === false);
    await A(`SageApp.tasks.toggleSub(${JSON.stringify(id)},${JSON.stringify(subs[2].id)})`);
    await A(`SageApp.tasks.moveSub(${JSON.stringify(id)},${JSON.stringify(subs[2].id)},0)`);
    t.check('subtasks can be reordered and renamed/removed', (await A(`SageApp.tasks.renameSub(${JSON.stringify(id)},${JSON.stringify(subs[0].id)},'Skim')`)).ok && (await A(`SageApp.tasks.removeSub(${JSON.stringify(id)},${JSON.stringify(subs[1].id)})`)).ok && (await app.state()).tasks.find(x => x.id === id).subs.map(x => x.title).join() === 'Write-up,Skim');

    /* ---------- completing a parent with open subtasks needs confirmation ---------- */
    await A(`SageApp.tasks.update(${JSON.stringify(id)},{tag:0,est:15})`);                  // make it the first task so Done targets it
    await app.click('#now .pri'); await app.wait(300);                          // Start My Day
    const firstDone = async () => (await app.state()).tasks.find(x => x.id === id).done;
    await app.ev("window.confirm=()=>false;1");
    await app.click('#now .pri'); await app.wait(400);
    t.check('declining the confirmation leaves the task open and pays nothing', (await firstDone()) === false && (await app.state()).ledger.every(x => x.src !== 'task'));
    await app.ev("window.confirm=()=>true;1");
    await app.click('#now .pri'); await app.wait(500);
    s = await app.state();
    t.check('confirming completes it once; unfinished subtasks stay as they were', (await firstDone()) === true && s.ledger.filter(x => x.key === `task:${id}:base`).length === 1 && s.tasks.find(x => x.id === id).subs.some(x => !x.done));
    t.check('balance reconciles', reconciles(s));

    /* ---------- categories ---------- */
    const cat = await A("SageApp.categories.add('Side Projects',{color:'#8899aa'})");
    t.check('custom category created; duplicates refused', cat.ok && (await A("SageApp.categories.add('side projects')")).ok === false);
    const other = s.tasks.find(x => x.id !== id).id;
    await A(`SageApp.tasks.update(${JSON.stringify(other)},{cat:${JSON.stringify(cat.id)}})`);
    const del = await A(`SageApp.categories.remove(${JSON.stringify(cat.id)})`);
    s = await app.state();
    t.check('deleting a category keeps its tasks (they become Uncategorized)', del.ok && del.moved === 1 && s.tasks.find(x => x.id === other).cat === null && !s.categories.some(c => c.id === cat.id));

    /* ---------- courses ---------- */
    const bad = await A("SageApp.courses.add({name:'',credits:3})");
    const course = await A("SageApp.courses.add({name:'Statics',code:'ME 230',credits:3,weeklyGoalMin:300})");
    t.check('course validation and creation', bad.ok === false && course.ok);
    await A(`SageApp.tasks.update(${JSON.stringify(other)},{course:${JSON.stringify(course.course.id)}})`);
    s = await app.state();
    t.check('a course task defaults to the Academics category', s.tasks.find(x => x.id === other).cat === 'academics');
    const sem = await A("SageApp.semesters.add({name:'Spring',start:'" + shiftDays(-30) + "',end:'" + shiftDays(60) + "',finalsStart:'" + shiftDays(50) + "',finalsEnd:'" + shiftDays(60) + "'})");
    const si = await A(`SageApp.semesters.info(${JSON.stringify(sem.semester.id)})`);
    t.check('semester countdown works', sem.ok && si.status === 'active' && si.percent > 25 && si.percent < 40 && si.daysUntilFinals === 50, JSON.stringify(si));
    t.check('invalid semester dates are refused', (await A("SageApp.semesters.add({name:'Bad',start:'2027-05-01',end:'2027-01-01'})")).ok === false);
    const msess = await A(`SageApp.sessions.addManual({start:'${new Date(Date.now() - 3 * 3600e3).toISOString()}',end:'${new Date(Date.now() - 2 * 3600e3).toISOString()}',courseId:${JSON.stringify(course.course.id)},type:'Homework'})`);
    t.check('a manual study session is saved', msess.ok && msess.session.seconds === 3600);
    t.check('an overlapping session is refused (no double counting)', (await A(`SageApp.sessions.addManual({start:'${new Date(Date.now() - 2.5 * 3600e3).toISOString()}',end:'${new Date(Date.now() - 1.5 * 3600e3).toISOString()}',courseId:${JSON.stringify(course.course.id)}})`)).ok === false);
    t.check('study statistics include it exactly once', (await A('SageApp.sessions.study()')).totalMin === 60 && (await A(`SageApp.courses.summary(${JSON.stringify(course.course.id)})`)).totalStudyMin === 60);
    t.check('weekly goal progress', (await A(`SageApp.courses.weeklyGoal(${JSON.stringify(course.course.id)})`)).goalMin === 300);
    const rm = await A(`SageApp.courses.remove(${JSON.stringify(course.course.id)})`);
    s = await app.state();
    t.check('deleting a course detaches (not deletes) its task and keeps study history', rm.ok && rm.detached.tasks === 1 && s.tasks.some(x => x.id === other && x.course === null && /Statics/.test(x.courseName)) && s.sessions.some(x => x.manual));

    /* ---------- rollover keeps every detail; the deadline never moves ---------- */
    const yesterday = shiftDays(-1);
    await app.ev(`(()=>{const q=JSON.parse(localStorage.getItem('quest-planner'));q.day='${yesterday}';q.started=true;
      q.tasks=[{id:'done1',title:'Finished thing',est:30,tag:0,rolled:0,done:true,cat:'academics',desc:'Beam lab',notes:'Cited the rubric',subs:[{id:'x',title:'Plot',done:true}],deadline:null,course:null},
               {id:'open1',title:'Carry me',est:30,tag:1,rolled:0,done:false,cat:'career',desc:'Keep this description',notes:'Keep these notes',subs:[{id:'y',title:'Step',done:false}],deadline:{date:'${shiftDays(5)}',time:'14:00'},course:null}];
      q.history=[];q.xp=q.xp;localStorage.setItem('quest-planner',JSON.stringify(q));location.reload();return 1})()`);
    await app.wait(2800);
    s = await app.state();
    const carried = s.tasks.find(x => x.id === 'open1');
    t.check('rollover carried the open task forward with description, notes, subtasks and category', carried && carried.rolled === 1 && carried.desc === 'Keep this description' && carried.notes === 'Keep these notes' && carried.subs.length === 1 && carried.cat === 'career');
    t.check('the deadline did not move when the task rolled over', carried.deadline.date === shiftDays(5) && carried.deadline.time === '14:00');
    t.check('the finished task went to History with its details', s.history[0].items && s.history[0].items[0].desc === 'Beam lab' && s.history[0].items[0].notes === 'Cited the rubric' && s.history[0].items[0].subs[0].done === true);

    /* ---------- history: search, hide, permanent delete ---------- */
    const hits = await A("SageApp.history.search({q:'rubric'})");
    t.check('history search finds text in notes', hits.length === 1 && hits[0].title === 'Finished thing' && hits[0].marks.notes.length > 0);
    const key = hits[0].key;
    t.check('hide removes it from the list; restore brings it back', (await A(`SageApp.history.hide(${JSON.stringify(key)})`)).ok && (await A("SageApp.history.search({q:'rubric'})")).length === 0 && (await A(`SageApp.history.restore(${JSON.stringify(key)})`)).ok && (await A("SageApp.history.search({q:'rubric'})")).length === 1);
    const xpBefore = (await app.state()).xp;
    const pv = await A(`SageApp.history.preview(${JSON.stringify(key)})`);
    t.check('delete preview explains the impact and changes nothing', pv.ok && pv.report.title === 'Finished thing' && (await app.state()).xp === xpBefore);
    const rmv = await A(`SageApp.history.remove(${JSON.stringify(key)})`);
    s = await app.state();
    t.check('permanent delete removes the record', rmv.ok && (await A("SageApp.history.search({q:'rubric'})")).length === 0);
    t.check('...took a safety backup first', fs.readdirSync(path.join(profile, 'backups')).some(n => /^sage-pre-delete-/.test(n)));
    t.check('...and the balance still reconciles', reconciles(s));
    t.check('active tasks were not touched', s.tasks.some(x => x.id === 'open1'));

    /* ---------- statistics ---------- */
    const ov = await A("SageApp.stats.overview('30d')");
    t.check('overview returns real numbers', typeof ov.totalXp === 'number' && ov.level >= 1 && 'completionRate' in ov);
    const hm = await A("SageApp.stats.heatmap('tasks')");
    t.check('heatmap has one cell per day', hm.cells.length === 365 || hm.cells.length === 366);
    const xs = await A("SageApp.stats.xpSeries('daily')");
    t.check('XP graph reconciles with the live balance', xs.reconciles === true, JSON.stringify({ end: xs.endBalance, live: (await app.state()).xp }));
    t.check('records and habit/task/focus analytics all respond', (await A('SageApp.stats.records()')).length > 20 && Array.isArray((await A("SageApp.stats.habits('30d')")).habits) && 'completionRate' in (await A("SageApp.stats.tasks('30d')")) && 'totalMin' in (await A("SageApp.stats.focus('30d')")));
    t.check('first record check is a silent baseline', (await A('SageApp.stats.newRecords()')).length === 0);
    t.check('achievements and quests are listed', (await A('SageApp.achievements.all()')).length === 40 && (await A('SageApp.quests.today()')).length === 3);

    /* ---------- quotes + settings ---------- */
    const q1 = await A('SageApp.quotes.today()'), q2 = await A('SageApp.quotes.today()'), q3 = await A('SageApp.quotes.another()');
    t.check('daily quote is stable, "another" differs', q1.id === q2.id && q3.id !== q1.id);
    t.check('favourites work', (await A(`SageApp.quotes.favorite(${JSON.stringify(q3.id)})`)) === true && (await A('SageApp.quotes.favorites()')).length === 1);
    await A("SageApp.settings.set({quotes:{categories:['koi']}})");
    t.check('settings merge without losing other values', (await A('SageApp.settings.get()')).focus.defaultMinutes === 25 && (await A('SageApp.quotes.today()')).theme === 'koi');

    /* ---------- deadline reminders ---------- */
    await app.ev("window.__notes=[];window.Notification=function(t,o){window.__notes.push(o&&o.body)};Notification.permission='granted';1");
    const soon = new Date(Date.now() + 30 * 60e3); const hhmm = `${String(soon.getHours()).padStart(2, '0')}:${String(soon.getMinutes()).padStart(2, '0')}`;
    await A("SageApp.settings.set({reminders:{deadline:{on:true,offsets:['1h']},quietHours:{on:false}}})");
    await A(`SageApp.tasks.update('open1',{deadline:{date:'${ds(soon)}',time:'${hhmm}'}})`);
    await app.ev("document.dispatchEvent(new Event('visibilitychange'));1"); await app.wait(600);
    t.check('a deadline inside the reminder window sends one notification', (await app.ev('window.__notes.length')) === 1 && /Carry me: Due in/.test(await app.ev('window.__notes[0]')));
    await app.ev("document.dispatchEvent(new Event('visibilitychange'));1"); await app.wait(600);
    t.check('it is never sent twice', (await app.ev('window.__notes.length')) === 1);
    await A("SageApp.tasks.add({title:'Quiet one',deadline:{date:'" + ds(soon) + "',time:'" + hhmm + "'}})");
    const now = new Date(); const from = `${String((now.getHours() + 23) % 24).padStart(2, '0')}:00`, to = `${String((now.getHours() + 1) % 24).padStart(2, '0')}:59`;
    await A(`SageApp.settings.set({reminders:{quietHours:{on:true,from:'${from}',to:'${to}'}}})`);
    await app.ev("document.dispatchEvent(new Event('visibilitychange'));1"); await app.wait(600);
    t.check('during quiet hours reminders stay silent...', (await app.ev('window.__notes.length')) === 1);
    await A("SageApp.settings.set({reminders:{quietHours:{on:false}}})");
    await app.ev("document.dispatchEvent(new Event('visibilitychange'));1"); await app.wait(600);
    t.check('...and the missed one is not replayed afterwards', (await app.ev('window.__notes.length')) === 1);
    t.check('no uncaught page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally {
    await app.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
