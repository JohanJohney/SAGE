// Adds a title bar (drag area + minimize / maximize / close) that slides in only when the mouse is near the top edge.
const { ipcRenderer, contextBridge } = require('electron');

// Data services for the page (backups, file mirror, restore). The page keeps working if this is missing.
contextBridge.exposeInMainWorld('sageHost', {
  mirror: (json) => ipcRenderer.invoke('host:mirror', json),
  readMirror: () => ipcRenderer.invoke('host:readMirror'),
  backup: (type, json, reason) => ipcRenderer.invoke('host:backup', type, json, reason),
  backups: {
    list: () => ipcRenderer.invoke('host:backups:list'),
    create: () => ipcRenderer.invoke('host:backups:create'),
    remove: (id) => ipcRenderer.invoke('host:backups:remove', id),
    restore: (id) => ipcRenderer.invoke('host:backups:restore', id),
    openFolder: () => ipcRenderer.invoke('host:backups:openFolder'),
    chooseFolder: () => ipcRenderer.invoke('host:backups:chooseFolder'),
    resetFolder: () => ipcRenderer.invoke('host:backups:resetFolder'),
    setConfig: (c) => ipcRenderer.invoke('host:backups:setConfig', c),
  },
  export: {
    content: (kind) => ipcRenderer.invoke('host:export:content', kind),
    save: (kind) => ipcRenderer.invoke('host:export:save', kind),
    getConfig: () => ipcRenderer.invoke('host:export:getConfig'),
    setConfig: (c) => ipcRenderer.invoke('host:export:setConfig', c),
    chooseFolder: () => ipcRenderer.invoke('host:export:chooseFolder'),
    runNow: () => ipcRenderer.invoke('host:export:runNow'),
  },
  import: {
    pick: () => ipcRenderer.invoke('host:import:pick'),
    preview: (text) => ipcRenderer.invoke('host:import:preview', text),
    apply: (mode, resolutions) => ipcRenderer.invoke('host:import:apply', mode, resolutions),
  },
  window: { state: () => ipcRenderer.invoke('win:state'), setZoom: (f) => ipcRenderer.send('win:zoom', f), setFullscreen: (on) => ipcRenderer.send('win:fullscreen', on) },
  widget: { get: () => ipcRenderer.invoke('widget:get'), setMode: (m) => ipcRenderer.invoke('widget:setMode', m), setVisible: (v) => ipcRenderer.invoke('widget:setVisible', v) },
  about: () => ipcRenderer.invoke('host:about'), openDataDir: () => ipcRenderer.invoke('host:openDataDir'),
  startup: { get: () => ipcRenderer.invoke('host:startup:get'), set: (c) => ipcRenderer.invoke('host:startup:set', c) },
  focus: {
    get: () => ipcRenderer.invoke('focus:get'),
    start: (o) => ipcRenderer.invoke('focus:start', o),
    pause: () => ipcRenderer.invoke('focus:pause'),
    resume: () => ipcRenderer.invoke('focus:resume'),
    end: (o) => ipcRenderer.invoke('focus:end', o),
    dismiss: () => ipcRenderer.invoke('focus:dismiss'),
    continueJustStart: (choice) => ipcRenderer.invoke('focus:continue', choice),
    startBreak: (o) => ipcRenderer.invoke('focus:startBreak', o),
    extendBreak: (m) => ipcRenderer.invoke('focus:extendBreak', m),
    returnToFocus: (o) => ipcRenderer.invoke('focus:returnToFocus', o),
    resolve: (choice) => ipcRenderer.invoke('focus:resolve', choice),
    onState: (cb) => ipcRenderer.on('focus:state', (_e, s) => cb(s)),
  },
  onAlert: (cb) => ipcRenderer.on('host:alert', (_e, msg) => cb(msg)),
});

window.addEventListener('DOMContentLoaded', () => {
  const style = document.createElement('style');
  style.textContent = `
    #sage-bar{position:fixed;top:0;left:0;right:0;height:36px;z-index:2147483000;display:flex;align-items:stretch;
      background:rgba(11,11,13,.72);-webkit-backdrop-filter:blur(22px) saturate(1.5);backdrop-filter:blur(22px) saturate(1.5);border-bottom:1px solid rgba(255,255,255,.14);
      transform:translateY(-100%);opacity:0;pointer-events:none;transition:transform .18s ease,opacity .18s ease;
      -webkit-app-region:drag;font:700 12px Manrope,"Segoe UI",system-ui,sans-serif;color:#F5F5F7;letter-spacing:.14em;text-transform:none;user-select:none}
    #sage-bar,#sage-bar *{box-sizing:border-box}
    #sage-bar.show{transform:none;opacity:1;pointer-events:auto}
    #sage-bar .t{flex:1;display:flex;align-items:center;gap:8px;padding-left:14px}
    #sage-bar .t i{width:8px;height:8px;border-radius:50%;background:#FF0015;box-shadow:0 0 8px #FF0015}
    #sage-bar button{-webkit-app-region:no-drag;width:46px;height:100%;min-height:0;padding:0;margin:0;border:0;border-radius:0;background:none;color:#F5F5F7;cursor:pointer;font-size:14px;display:grid;place-items:center}
    #sage-bar button:hover{background:rgba(255,255,255,.14)}
    #sage-bar button.c:hover{background:#c42b1c}
    #sage-bar svg{width:11px;height:11px;stroke:currentColor;fill:none;stroke-width:1.2}
  `;
  document.head.append(style);
  const bar = document.createElement('div');
  bar.id = 'sage-bar';
  bar.innerHTML = `
    <div class="t"><i></i>S.A.G.E.</div>
    <button data-a="min" title="Minimize"><svg viewBox="0 0 10 10"><path d="M0 5h10"/></svg></button>
    <button data-a="max" title="Maximize / restore"><svg viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9"/></svg></button>
    <button data-a="close" class="c" title="Close"><svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10"/></svg></button>`;
  document.body.append(bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) ipcRenderer.send('win:' + b.dataset.a);
  });
  ipcRenderer.on('win:bar', (_e, show) => bar.classList.toggle('show', !!show));
});
