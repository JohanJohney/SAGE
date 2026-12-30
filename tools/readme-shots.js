// Regenerates the README screenshots in docs/screenshots from a throwaway profile (never your real data).
// Usage: node tools/readme-shots.js
const fs = require('fs');
const path = require('path');
const { launch } = require('../tests/e2e/harness');

(async () => {
  const out = path.join(__dirname, '..', 'docs', 'screenshots'); fs.mkdirSync(out, { recursive: true });
  const app = await launch();
  const calm = () => app.ev("document.querySelectorAll('.celebrate,.toast,#sage-bar').forEach(e=>e.remove());1");
  const shot = async n => { await calm(); await app.wait(250); await app.shot(path.join(out, n + '.png')); console.log('wrote', n); };
  try {
    await app.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 880, deviceScaleFactor: 1, mobile: false });
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1200);
    await app.ev(`(()=>{
      const d=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
      SageUI.mutate(s=>{s.name='Johan';s.tasks=s.tasks.filter(t=>!t.sample);s.habits=[{id:'h1',name:'Workout',icon:'🏋',days:[]},{id:'h2',name:'Read 20 Minutes',icon:'📖',days:[]},{id:'h3',name:'Drink Water',icon:'💧',days:[]}]});
      SageApp.courses.add({name:'Engineering Materials',code:'ME 202',credits:3,weeklyGoalMin:300,color:'#46D1B8',icon:'book'});
      SageApp.courses.add({name:'Linear Algebra',code:'MATH 201',credits:4,weeklyGoalMin:240,color:'#00C5FD',icon:'target'});
      SageApp.semesters.add({name:'Spring',start:d(-40),end:d(80),finalsStart:d(65),finalsEnd:d(80)});
      const c=SageApp.courses.list();
      SageApp.tasks.add({title:'Finish the lab report',tag:0,est:60,course:c[0].id,deadline:{date:d(2),time:null},desc:'Beam deflection experiment'});
      SageApp.tasks.add({title:'Problem set 4',tag:1,est:60,course:c[1].id,deadline:{date:d(4),time:null}});
      SageApp.tasks.add({title:'Email the advisor',tag:2,est:15});
      SageApp.tasks.add({title:'Tidy the desk',tag:3,est:15});
      return 1})()`);
    await app.wait(800);
    await app.ev("SageUI.go('today')"); await app.wait(500);
    await app.click('#now .pri'); await app.wait(700);                 // Start My Day
    await app.ev("document.querySelector('#top .task .circ')&&0"); await calm();
    await shot('today');
    await app.ev("SageUI.go('courses')"); await app.wait(700); await shot('courses');
    await app.ev("SageApp.focus&&0"); await app.ev("sageHost.focus.start({minutes:25,taskTitle:'Finish the lab report'})"); await app.wait(900);
    await app.ev("SageUI.go('focus')"); await app.wait(900); await shot('focus');
    await app.ev("sageHost.focus.end({})"); await app.wait(500);
    await app.ev("SageUI.go('achievements')"); await app.wait(700); await shot('achievements');
    await app.ev("SageUI.go('settings')"); await app.wait(600);
    await app.ev("[...document.querySelectorAll('#v-settings .tabs button')].find(b=>b.textContent==='Appearance').click()"); await app.wait(900); await shot('settings');
    // click the real Light button: it saves the setting, so the next screen does not switch back to dark
    await app.ev("[...document.querySelectorAll('#v-settings button')].find(b=>b.textContent==='Light').click()"); await app.wait(900);
    await app.ev("SageUI.go('today')"); await app.wait(700); await shot('today-light');
  } finally { await app.close(); }
})();
