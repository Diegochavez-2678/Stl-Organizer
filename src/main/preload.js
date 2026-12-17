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
  scanLibrary: () => ipcRenderer.invoke('library:scan'),
  recentFiles: () => ipcRenderer.invoke('library:recent'),
  listSlicers: () => ipcRenderer.invoke('slicers:list'),
  chooseSlicerPath: (id) => ipcRenderer.invoke('slicers:choose', id),
  clearSlicerPath: (id) => ipcRenderer.invoke('slicers:clear', id),
  setPreferredSlicer: (id) => ipcRenderer.invoke('slicers:prefer', id),
  openInSlicer: (filePath, slicerId) => ipcRenderer.invoke('slicers:open', filePath, slicerId),
  revealFile: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  listFolders: () => ipcRenderer.invoke('library:folders'),
  moveFile: (filePath, folder, opts) => ipcRenderer.invoke('file:move', filePath, folder, opts),
  undoMove: (move) => ipcRenderer.invoke('file:undo-move', move),
  setLastSection: (section) => ipcRenderer.invoke('section:set', section),
  thumbUrl: (filePath) => `thumb://f/?p=${encodeURIComponent(filePath)}`,
});
