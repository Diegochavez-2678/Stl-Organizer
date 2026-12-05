const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('node:path');
const { organize } = require('../core/organize');
const { undoBatch } = require('../core/undo');
const { loadConfig, saveConfig, loadLastBatch, saveLastBatch, sanitizeRules } = require('../core/store');

// Permite a las pruebas de humo usar una carpeta de datos aislada.
if (process.env.ORGANIZADOR_USER_DATA) app.setPath('userData', process.env.ORGANIZADOR_USER_DATA);

const dataFile = (name) => path.join(app.getPath('userData'), name);
const CONFIG = () => dataFile('config.json');
const LAST_BATCH = () => dataFile('last-batch.json');

let win;
let busy = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 860,
    minHeight: 560,
    title: 'Organizador de modelos 3D',
    backgroundColor: '#14161a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // Que soltar un archivo fuera de la zona no navegue a él.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

async function runExclusive(fn) {
  if (busy) throw new Error('Ya hay un acomodo en curso.');
  busy = true;
  try {
    return await fn();
  } finally {
    busy = false;
  }
}

function progressSender() {
  let last = 0;
  return (done, total) => {
    const now = Date.now();
    if (done === total || now - last >= 100) {
      last = now;
      win?.webContents.send('progress', done, total);
    }
  };
}

ipcMain.handle('config:get', () => loadConfig(CONFIG()));

ipcMain.handle('rules:save', async (_e, rules) => {
  const cfg = await loadConfig(CONFIG());
  cfg.rules = sanitizeRules(rules);
  await saveConfig(CONFIG(), cfg);
  return cfg.rules;
});

ipcMain.handle('base:choose', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Elige la carpeta donde se acomodarán tus modelos',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const cfg = await loadConfig(CONFIG());
  cfg.baseDir = res.filePaths[0];
  await saveConfig(CONFIG(), cfg);
  return cfg.baseDir;
});

ipcMain.handle('base:open', async () => {
  const { baseDir } = await loadConfig(CONFIG());
  if (baseDir) await shell.openPath(baseDir);
});

ipcMain.handle('organize', (_e, paths) =>
  runExclusive(async () => {
    const { baseDir, rules } = await loadConfig(CONFIG());
    if (!baseDir) throw new Error('Primero elige la carpeta base.');
    const batch = await organize(paths, { baseDir, rules, onProgress: progressSender() });
    if (batch.results.some((r) => r.status === 'moved')) await saveLastBatch(LAST_BATCH(), batch);
    return batch;
  }),
);

ipcMain.handle('undo', () =>
  runExclusive(async () => {
    const batch = await loadLastBatch(LAST_BATCH());
    if (!batch) return null;
    const results = await undoBatch(batch);
    await saveLastBatch(LAST_BATCH(), null);
    return results;
  }),
);

ipcMain.handle('batch:last', () => loadLastBatch(LAST_BATCH()));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
