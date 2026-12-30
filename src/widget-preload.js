const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sageWidget', {
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  onMode: (cb) => ipcRenderer.on('widget:mode', (_e, m) => cb(m)),
  onFocus: (cb) => { ipcRenderer.on('focus:state', (_e, s) => cb(s)); ipcRenderer.invoke('focus:get').then(cb).catch(() => {}); },
  resize: (w, h) => ipcRenderer.send('widget:resize', w, h),
  action: (a) => ipcRenderer.send('widget:action', a),
  /** Focus commands go straight to the timer in the main process (the same one the app uses). */
  focus: (name, arg) => ipcRenderer.invoke('focus:' + name, arg),
  startFocus: async (opts, startDayFirst) => { if (startDayFirst) ipcRenderer.send('widget:action', 'start'); return ipcRenderer.invoke('focus:start', opts); },
  dragStart: () => ipcRenderer.send('widget:drag-start'),
  dragMove: (dx, dy) => ipcRenderer.send('widget:drag-move', dx, dy),
  dragEnd: () => ipcRenderer.send('widget:drag-end'),
  rzStart: () => ipcRenderer.send('widget:rz-start'),
  rzMove: (dx, dy) => ipcRenderer.send('widget:rz-move', dx, dy),
  rzEnd: () => ipcRenderer.send('widget:rz-end'),
});
