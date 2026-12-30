// Windows startup behaviour. The real login-item registration is SIMULATED under test (never touches your Windows settings).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

const setupPlanner = async app => { await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()"); await app.wait(1000); };

(async () => {
  const t = suite('startup');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-startup-'));
  let app = await launch({ profile });
  try {
    await setupPlanner(app);
    const g = await app.ev('sageHost.startup.get()');
    t.check('off by default', g.conf.launch === false && g.conf.minimized === false && g.conf.showWidget === true && g.conf.desktopMode === false && g.status.state === 'off');
    const r = await app.ev("sageHost.startup.set({launch:true,minimized:true,showWidget:true,desktopMode:true})");
    t.check('turning it on succeeds and is reflected in the status', r.ok && r.conf.launch && (await app.ev('sageHost.startup.get()')).status.state === 'ok');
    const saved = JSON.parse(fs.readFileSync(path.join(profile, 'data-config.json'), 'utf8'));
    t.check('the choice is saved to disk', saved.startup.launch === true && saved.startup.minimized === true && saved.startup.desktopMode === true);
    const off = await app.ev("sageHost.startup.set({launch:false})");
    t.check('turning it off works and keeps the other choices', off.ok && off.conf.launch === false && off.conf.minimized === true);
    t.check('junk values are cleaned to true/false', (await app.ev("sageHost.startup.set({launch:'yes',minimized:0})")).conf.launch === true);
    await app.ev("sageHost.startup.set({launch:true,minimized:true,showWidget:true,desktopMode:true})");

    // ---- a normal launch is never affected
    await app.close({ keep: true });
    app = await launch({ profile });
    t.check('a normal (double-click) launch still opens the window', (await app.ev('sageHost.window.state()')).visible === true);

    // ---- a launch started by Windows: minimized to the tray, widget shown in desktop mode
    await app.close({ keep: true });
    app = await launch({ profile, args: ['--sage-startup'] });
    t.check('a Windows-started launch stays in the tray (window hidden)', (await app.ev('sageHost.window.state()')).visible === false);
    const targets = await (await fetch(`http://127.0.0.1:${app.port}/json`)).json();
    const widget = targets.find(x => /widget\.html/.test(x.url));
    t.check('...the widget opens, in the mode chosen for startup', !!widget && /mode=desk/.test(widget.url), widget && widget.url);
    t.check('...and background features still run (planner loads, state readable)', (await app.state()).setup === true);
    const wcfg = path.join(profile, 'widget.json');
    t.check('startup overrides are not written back to the saved widget settings', !fs.existsSync(wcfg) || JSON.parse(fs.readFileSync(wcfg, 'utf8')).mode !== 'desk');
    t.check('no uncaught page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally {
    await app.close();
  }
  process.exit(t.done() ? 1 : 0);
})();
