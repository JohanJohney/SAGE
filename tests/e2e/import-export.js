// Import / export / automatic export against the real app, isolated profile.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch, suite } = require('./harness');

const listDir = (d, re) => { try { return fs.readdirSync(d).filter(n => re.test(n)); } catch (e) { return []; } };

(async () => {
  const t = suite('import-export');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-ie-'));
  const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sage-ie-out-'));
  fs.writeFileSync(path.join(profile, 'data-config.json'), JSON.stringify({ autoExport: { frequency: 'off', dir: exportDir, formats: ['json'], last: null } }));
  const app = await launch({ profile });
  const bdir = path.join(profile, 'backups');
  try {
    await app.ev("[...document.querySelectorAll('#sheet button')].find(b=>/Skip Setup/i.test(b.textContent)).click()");
    await app.wait(1000);
    await app.ev(`document.getElementById('dumptext').value="=cmd|' /C calc'!A0\\nPlain task";document.getElementById('dump').requestSubmit()`);
    await app.wait(500);
    await app.click('#habits .cbx:not(.on)'); await app.wait(400);
    let s = await app.state();

    // ---- JSON export
    const j = await app.ev("sageHost.export.content('json')");
    t.check('JSON export succeeds with a dated filename', j.ok && /^sage-full-export-\d{4}-\d{2}-\d{2}\.json$/.test(j.name), j.name);
    const jp = JSON.parse(j.content);
    t.check('JSON export has schema version, timestamp, app version', jp.format === 'sage-export' && jp.schemaVersion === 2 && !!jp.exportedAt && !!jp.appVersion);
    t.check('JSON export contains the live data', jp.data.xp === s.xp && jp.data.tasks.length === s.tasks.length);

    // ---- CSV exports + formula protection
    const c = await app.ev("sageHost.export.content('tasks')");
    t.check('tasks CSV exports with BOM + header', c.ok && c.content.startsWith('﻿Source,Date,Title'));
    t.check('CSV formula injection is neutralised', c.content.includes("'=cmd|") && !/(^|,)=cmd/m.test(c.content));
    const h = await app.ev("sageHost.export.content('habits')");
    t.check('habit history CSV has the check-in', /Workout,\d{4}-\d{2}-\d{2},done/.test(h.content));
    t.check('stats + session CSV exports work', (await app.ev("sageHost.export.content('stats')")).ok && (await app.ev("sageHost.export.content('sessions')")).ok);
    t.check('unknown export type is refused', (await app.ev("sageHost.export.content('nope')")).ok === false);

    // ---- bad imports change nothing
    const before = await app.ev("localStorage.getItem('quest-planner')");
    const g1 = await app.ev("sageHost.import.preview('this is not json')");
    const g2 = await app.ev(`sageHost.import.preview(${JSON.stringify(JSON.stringify({ format: 'something-else', data: {} }))})`);
    const g3 = await app.ev(`sageHost.import.preview(${JSON.stringify(JSON.stringify({ format: 'sage-export', data: { v: 99, tasks: [] } }))})`);
    t.check('corrupt / foreign / newer-version files are rejected', !g1.ok && !g2.ok && !g3.ok, JSON.stringify([g1.error, g2.error, g3.error]));
    t.check('rejected imports left data unchanged', (await app.ev("localStorage.getItem('quest-planner')")) === before);
    t.check('applying with no chosen file is refused', (await app.ev("sageHost.import.apply('merge', {})")).ok === false);

    // ---- merge import: preview, then apply
    const inc = JSON.parse(JSON.stringify(jp));
    const conflictTask = inc.data.tasks.find(x => x.title === 'Plain task');
    conflictTask.title = 'Plain task (edited in the file)';
    inc.data.tasks.push({ id: 'imp-1', title: 'Imported task', est: 15, tag: 1, rolled: 0, done: false, cat: null, desc: '', notes: '', subs: [], deadline: null, course: null });
    inc.data.xp = 99999; inc.data.xpBase = 99999;
    const incText = JSON.stringify(inc);
    const pv = await app.ev(`sageHost.import.preview(${JSON.stringify(incText)})`);
    t.check('preview reports what a merge would do', pv.ok && pv.merge.lists.tasks.add === 1 && pv.merge.lists.tasks.conflict === 1 && pv.merge.conflicts.length === 1, JSON.stringify(pv.merge && pv.merge.lists.tasks));
    t.check('preview reports what replace would do (incl. XP)', pv.replace.replaceSummary.incomingXp === 99999);
    t.check('previewing changes nothing', (await app.ev("localStorage.getItem('quest-planner')")) === before);
    const ap = await app.ev("sageHost.import.apply('merge', {})");
    t.check('merge apply succeeds', ap.ok, JSON.stringify(ap));
    await app.wait(2500);
    s = await app.state();
    t.check('merge added the new task', s.tasks.some(x => x.id === 'imp-1'));
    t.check('merge kept the current version of the conflicting task', s.tasks.some(x => x.title === 'Plain task') && !s.tasks.some(x => /edited in the file/.test(x.title)));
    t.check('merge did NOT change XP (no duplicate rewards)', s.xp === jp.data.xp && s.xpBase !== 99999, `xp=${s.xp}`);
    t.check('a pre-import backup was taken first', listDir(bdir, /^sage-pre-import-/).length === 1);

    // merging the same file again must not duplicate anything
    const n = s.tasks.length;
    await app.ev(`sageHost.import.preview(${JSON.stringify(incText)})`);
    await app.ev("sageHost.import.apply('merge', {})");
    await app.wait(2500);
    s = await app.state();
    t.check('re-importing the same file adds no duplicates', s.tasks.length === n && s.tasks.filter(x => x.id === 'imp-1').length === 1);

    // ---- replace import
    await app.ev(`sageHost.import.preview(${JSON.stringify(incText)})`);
    const rp = await app.ev("sageHost.import.apply('replace', {})");
    t.check('replace apply succeeds', rp.ok);
    await app.wait(2500);
    s = await app.state();
    const extra = s.ledger.filter(x => !jp.data.ledger.some(y => y.id === x.id));
    t.check('replace took XP and records from the file', s.xpBase === 99999 && s.tasks.some(x => /edited in the file/.test(x.title)), 'xpBase=' + s.xpBase);
    t.check('after replace the only extra XP is achievements the new level legitimately earned', s.xp === 99999 + extra.reduce((n, x) => n + x.xp, 0) && extra.every(x => x.src === 'achievement'), 'xp=' + s.xp + ' extra=' + JSON.stringify(extra.map(x => [x.src, x.xp])));
    t.check('every import (merge, merge, replace) took its own safety backup first', listDir(bdir, /^sage-pre-import-/).length === 3);

    // ---- automatic export (forced run; schedule logic is unit tested)
    await app.ev("sageHost.export.setConfig({frequency:'daily', formats:['json','tasks','habits']})");
    const cfg = await app.ev("sageHost.export.getConfig()");
    t.check('auto-export config saved', cfg.frequency === 'daily' && cfg.formats.length === 3);
    const run = await app.ev("sageHost.export.runNow()");
    t.check('automatic export writes the chosen files to the chosen folder', run.ok && listDir(exportDir, /^sage-full-export-/).length === 1 && listDir(exportDir, /^sage-tasks-/).length === 1 && listDir(exportDir, /^sage-habits-/).length === 1, JSON.stringify(run));
    t.check('automatic export file is a valid export', JSON.parse(fs.readFileSync(path.join(exportDir, listDir(exportDir, /^sage-full-export-/)[0]), 'utf8')).format === 'sage-export');
    t.check('no uncaught page errors', app.errors.length === 0, app.errors.join(' | '));
  } catch (e) {
    t.check('suite ran without crashing', false, e.stack || e.message);
  } finally {
    await app.close();
    try { fs.rmSync(exportDir, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(t.done() ? 1 : 0);
})();
