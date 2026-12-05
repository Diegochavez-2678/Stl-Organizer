const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveRules: (rules) => ipcRenderer.invoke('rules:save', rules),
  chooseBaseDir: () => ipcRenderer.invoke('base:choose'),
  openBaseDir: () => ipcRenderer.invoke('base:open'),
  organize: (paths) => ipcRenderer.invoke('organize', paths),
  undo: () => ipcRenderer.invoke('undo'),
  getLastBatch: () => ipcRenderer.invoke('batch:last'),
  onProgress: (cb) => {
    const listener = (_e, done, total) => cb(done, total);
    ipcRenderer.on('progress', listener);
    return () => ipcRenderer.removeListener('progress', listener);
  },
  pathForFile: (file) => webUtils.getPathForFile(file),
});
