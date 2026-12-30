/* Local backup engine (main process, Node only).
 *  - every write is atomic (temp file + rename), so a crash can never leave a half-written backup
 *  - each backup carries a SHA-256 checksum of its data, verified before any restore
 *  - failure never touches existing backups
 *  - retention: automatic ("daily") backups keep 7 days / 4 weeks / 3 months (configurable);
 *    manual backups are never removed automatically; safety backups (pre-*) keep the newest 10
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Migrate = require('../core/migrate.js');

const FORMAT = 'sage-backup';
const AUTO = 'daily';
const SAFETY_KEEP = 10;
const TYPES = ['daily', 'manual', 'pre-migration', 'pre-import', 'pre-restore', 'pre-delete', 'pre-reset'];

const pad = n => String(n).padStart(2, '0');
const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

/** Write a file so that readers only ever see the old or the new complete content. */
function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  let fd;
  try {
    fd = fs.openSync(tmp, 'w');
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = undefined;
    fs.renameSync(tmp, file);
  } catch (e) {
    try { if (fd !== undefined) fs.closeSync(fd); } catch (_) {}
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
}

function isoWeekKey(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const week = Math.ceil(((t - new Date(Date.UTC(y, 0, 1))) / 864e5 + 1) / 7);
  return `${y}-W${pad(week)}`;
}

function counts(data) {
  const n = k => (Array.isArray(data && data[k]) ? data[k].length : 0);
  return { tasks: n('tasks'), habits: n('habits'), exams: n('exams'), courses: n('courses'), history: n('history'), sessions: n('sessions') };
}

function createStore({ dir, appVersion = '0.0.0' }) {
  if (!dir) throw new Error('backup directory is required');

  function create(state, { type = 'manual', reason = '', now = new Date() } = {}) {
    try {
      if (!TYPES.includes(type)) throw new Error('unknown backup type ' + type);
      if (state === null || typeof state !== 'object') throw new Error('nothing to back up');
      const data = JSON.parse(JSON.stringify(state));
      const json = JSON.stringify(data);
      const file0 = `sage-${type}-${stamp(now)}`;
      let name = file0 + '.json', i = 1;
      while (fs.existsSync(path.join(dir, name))) name = `${file0}-${++i}.json`;
      const wrapper = {
        format: FORMAT, formatVersion: 1, schemaVersion: Migrate.versionOf(data), appVersion,
        createdAt: now.toISOString(), localDate: localDate(now), type, reason, counts: counts(data), checksum: sha(json), data,
      };
      const text = JSON.stringify(wrapper);
      atomicWrite(path.join(dir, name), text);
      // read back to prove the file on disk is intact
      const check = read(name.replace(/\.json$/, ''));
      if (!check.ok) { try { fs.unlinkSync(path.join(dir, name)); } catch (_) {} throw new Error('backup could not be verified after writing'); }
      return { ok: true, id: name.replace(/\.json$/, ''), file: path.join(dir, name), meta: metaOf(name, wrapper, text.length) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  function metaOf(name, w, size) {
    return { id: name.replace(/\.json$/, ''), file: path.join(dir, name), type: w.type, reason: w.reason || '', createdAt: w.createdAt, localDate: w.localDate, size, appVersion: w.appVersion, schemaVersion: w.schemaVersion, counts: w.counts || {} };
  }

  function list() {
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => /^sage-.*\.json$/.test(n)); } catch (e) { return []; }
    const out = [];
    for (const n of names) {
      try {
        const text = fs.readFileSync(path.join(dir, n), 'utf8');
        const w = JSON.parse(text);
        if (w && w.format === FORMAT) out.push(metaOf(n, w, Buffer.byteLength(text)));
        else out.push({ id: n.replace(/\.json$/, ''), file: path.join(dir, n), type: 'unknown', invalid: true, createdAt: null, size: text.length });
      } catch (e) {
        out.push({ id: n.replace(/\.json$/, ''), file: path.join(dir, n), type: 'unknown', invalid: true, createdAt: null, size: 0 });
      }
    }
    return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  /** Validates checksum + structure. Returns the raw saved data (not yet migrated). */
  function read(id) {
    try {
      const file = path.join(dir, id.replace(/\.json$/, '') + '.json');
      if (!fs.existsSync(file)) return { ok: false, error: 'Backup file not found.' };
      const w = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!w || w.format !== FORMAT || !w.data) return { ok: false, error: 'This is not a S.A.G.E. backup file.' };
      if (sha(JSON.stringify(w.data)) !== w.checksum) return { ok: false, error: 'This backup is damaged (checksum mismatch).' };
      const v = Migrate.validate(w.data);
      if (!v.ok) return { ok: false, error: 'Backup contents are invalid: ' + v.problems.join('; ') };
      return { ok: true, data: w.data, meta: metaOf(path.basename(file), w, fs.statSync(file).size) };
    } catch (e) {
      return { ok: false, error: 'Backup could not be read: ' + e.message };
    }
  }

  function remove(id) {
    try {
      const file = path.join(dir, id.replace(/\.json$/, '') + '.json');
      if (path.dirname(file) !== path.resolve(dir) && path.dirname(path.resolve(file)) !== path.resolve(dir)) return { ok: false, error: 'Refusing to delete outside the backup folder.' };
      fs.unlinkSync(file); return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  /** Apply the retention policy. Returns ids that were removed. */
  function prune(ret = {}) {
    const keepDaily = ret.keepDaily ?? 7, keepWeekly = ret.keepWeekly ?? 4, keepMonthly = ret.keepMonthly ?? 3;
    const all = list().filter(b => !b.invalid);
    const autos = all.filter(b => b.type === AUTO);                 // newest first already
    const keep = new Set();
    const newestPer = (keyFn, n) => {
      const seen = new Map();
      for (const b of autos) { const k = keyFn(b); if (!seen.has(k)) seen.set(k, b); }
      [...seen.values()].slice(0, Math.max(0, n)).forEach(b => keep.add(b.id));
    };
    newestPer(b => b.localDate, keepDaily);
    newestPer(b => isoWeekKey(b.localDate), keepWeekly);
    newestPer(b => b.localDate.slice(0, 7), keepMonthly);
    const removed = [];
    for (const b of autos) if (!keep.has(b.id) && remove(b.id).ok) removed.push(b.id);
    const safety = all.filter(b => b.type.startsWith('pre-'));      // newest first
    for (const b of safety.slice(SAFETY_KEEP)) if (remove(b.id).ok) removed.push(b.id);
    return removed;                                                   // manual backups are never touched
  }

  function needsDaily(now = new Date()) {
    const today = localDate(now);
    return !list().some(b => b.type === AUTO && b.localDate === today);
  }

  function lastSuccessful() { const l = list().filter(b => !b.invalid); return l[0] || null; }

  return { dir, create, list, read, remove, prune, needsDaily, lastSuccessful };
}

/* ---- file mirror of the live state (a second copy outside the browser storage) ---- */
function writeMirror(dir, json) {
  const cur = path.join(dir, 'current.json'), prev = path.join(dir, 'previous.json');
  try { if (fs.existsSync(cur)) fs.copyFileSync(cur, prev); } catch (_) {}
  atomicWrite(cur, json);
}
function readMirror(dir) {
  for (const n of ['current.json', 'previous.json']) {
    try { const t = fs.readFileSync(path.join(dir, n), 'utf8'); const d = JSON.parse(t); if (d && typeof d === 'object') return { ok: true, data: d, from: n }; } catch (_) {}
  }
  return { ok: false };
}

module.exports = { createStore, atomicWrite, writeMirror, readMirror, localDate, isoWeekKey, TYPES };
