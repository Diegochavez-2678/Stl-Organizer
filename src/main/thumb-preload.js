const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('thumbApi', {
  onRender: (cb) => ipcRenderer.on('thumb:render', (_e, job) => cb(job)),
  done: (id, result) => ipcRenderer.send('thumb:done', id, result),
  ready: (error) => ipcRenderer.send('thumb:ready', error ?? null),
});
