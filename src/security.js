/* Security helpers for the Electron main process (pure functions, unit tested).
 *
 *  - which URLs may be handed to the user's browser
 *  - which URLs count as "this app's own pages"
 *  - a guard that makes every IPC handler refuse messages that do not come from the app's own pages
 */
const path = require('path');
const { fileURLToPath } = require('url');

const SAFE_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:', 'mailto:']);

/** True only for plain web and mail links. Never file:, javascript:, data:, ms-*:, custom protocols or UNC paths. */
function isSafeExternalUrl(raw) {
  try {
    const u = new URL(String(raw));
    if (!SAFE_EXTERNAL_PROTOCOLS.has(u.protocol)) return false;
    if (u.protocol !== 'mailto:' && !u.hostname) return false;
    return u.username === '' && u.password === '';        // no user:pass@host tricks
  } catch (e) { return false; }
}

/** True when `raw` is a local file inside the app folder (the only place S.A.G.E. loads pages from). */
function isTrustedAppUrl(raw, appDir) {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== 'file:' || u.hostname) return false;   // a host means a network share (\\server\share)
    const file = path.resolve(fileURLToPath(u)).toLowerCase();
    const root = path.resolve(appDir).toLowerCase() + path.sep;
    return file.startsWith(root);
  } catch (e) { return false; }
}

/** Wraps ipcMain.handle / ipcMain.on so handlers only run for messages sent by the app's own pages. Call once, before any handler is registered. */
function guardIpc(ipcMain, appDir, onBlocked) {
  const trusted = e => { const f = e && e.senderFrame; return !!f && isTrustedAppUrl(f.url, appDir); };
  const blocked = channel => { if (onBlocked) onBlocked(channel); };
  const handle = ipcMain.handle.bind(ipcMain), on = ipcMain.on.bind(ipcMain);
  ipcMain.handle = (channel, fn) => handle(channel, (e, ...args) => { if (!trusted(e)) { blocked(channel); throw new Error('Blocked: this message did not come from S.A.G.E.'); } return fn(e, ...args); });
  ipcMain.on = (channel, fn) => on(channel, (e, ...args) => { if (!trusted(e)) { blocked(channel); return; } fn(e, ...args); });
  return { trusted };
}

/** Permissions the app may use. Everything else (camera, microphone, location, clipboard-read, ...) is refused. */
const ALLOWED_PERMISSIONS = new Set(['notifications']);

/** Applies the permission policy to an Electron session. */
function lockDownSession(ses, appDir) {
  ses.setPermissionRequestHandler((wc, permission, callback, details) => callback(ALLOWED_PERMISSIONS.has(permission) && isTrustedAppUrl(details && details.requestingUrl || wc.getURL(), appDir)));
  ses.setPermissionCheckHandler((wc, permission, origin, details) => ALLOWED_PERMISSIONS.has(permission) && isTrustedAppUrl((details && details.requestingUrl) || (wc && wc.getURL()) || origin, appDir));
}

module.exports = { isSafeExternalUrl, isTrustedAppUrl, guardIpc, lockDownSession, ALLOWED_PERMISSIONS };
