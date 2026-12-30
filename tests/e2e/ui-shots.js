// Visits every screen, reports page errors and writes a screenshot of each (for visual review). Usage: node tests/e2e/ui-shots.js [outDir] [theme]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch } = require('./harness');

(async () => {
  const out = process.argv[2] || path.join(os.tmpdir(), 'sage-shots'); fs.mkdirSync(out, { recursive: true });
  const theme = process.argv[3] || 'dark';
  const app = await launch();
  const errs = () => app.errors.splice(0);
  try {
    await app.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 960, deviceScaleFactor: 1, mobile: false });
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1200);
    // some realistic content
    await app.ev(`(async()=>{
      SageApp.courses.add({name:'Engineering Materials',code:'ME 202',credits:3,weeklyGoalMin:300,color:'#46D1B8',icon:'book'});
      SageApp.courses.add({name:'Engineering Mechanics',code:'ENG 301',credits:4,color:'#00C5FD',icon:'target'});
      const d=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
      SageApp.semesters.add({name:'Spring 2027',start:d(-40),end:d(80),finalsStart:d(65),finalsEnd:d(80)});
      const c=SageApp.courses.list();
      SageApp.tasks.add({title:'ME 202 lab report',tag:0,est:60,course:c[0].id,deadline:{date:d(2),time:null},desc:'Beam deflection experiment'});
      SageApp.tasks.update(SageUI.read().tasks[0].id,{notes:'Use the new rubric https://example.edu/rubric'});
      SageApp.tasks.addSub(SageUI.read().tasks.find(t=>t.title==='ME 202 lab report').id,'Plot the graphs');
      return 1})()`);
    await app.wait(600);
    const views = ['today', 'add', 'focus', 'courses', 'exams', 'stats', 'achievements', 'review', 'history', 'alerts', 'settings'];
    const log = [];
    for (const v of views) {
      await app.ev(`SageUI.go('${v}')`); await app.wait(700);
      if (v === 'today') { await app.click('#now .pri'); await app.wait(500); await app.ev("document.querySelector('#top .task .dots').click()"); await app.wait(400); }
      await app.shot(path.join(out, `${theme}-${v}.png`));
      const e = errs(); log.push([v, e.length ? e.join(' || ') : 'ok']);
    }
    // settings tabs
    for (const tab of ['Appearance', 'Focus', 'Notifications', 'Gamification', 'Academics', 'Tasks', 'Widget', 'Data & Backups', 'About']) {
      await app.ev(`[...document.querySelectorAll('#v-settings .tabs button')].find(b=>b.textContent==='${tab}').click()`); await app.wait(900);
      await app.shot(path.join(out, `${theme}-settings-${tab.replace(/\W+/g, '')}.png`)); const e = errs(); log.push(['settings/' + tab, e.length ? e.join(' || ') : 'ok']);
    }
    for (const [v, r] of log) console.log((r === 'ok' ? 'ok   ' : 'ERR  ') + v + (r === 'ok' ? '' : '  ' + r));
    console.log('shots in', out);
  } finally { await app.close(); }
})();
