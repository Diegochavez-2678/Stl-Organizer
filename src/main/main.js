const { app, BrowserWindow, ipcMain, dialog, shell, protocol } = require('electron');
const { createThumbnailer } = require('./thumbnailer');
const path = require('node:path');
const { organize } = require('../core/organize');
const { undoBatch, remainingAfterUndo } = require('../core/undo');
const { recordMoves, forgetPaths } = require('../core/history');
const { loadConfig, saveConfig, loadLastBatch, saveLastBatch, sanitizeRules } = require('../core/store');

// Permite a las pruebas de humo usar una carpeta de datos aislada.
if (process.env.ORGANIZADOR_USER_DATA) app.setPath('userData', process.env.ORGANIZADOR_USER_DATA);

const dataFile = (name) => path.join(app.getPath('userData'), name);
const CONFIG = () => dataFile('config.json');
const LAST_BATCH = () => dataFile('last-batch.json');
const HISTORY = () => dataFile('history.json');

protocol.registerSchemesAsPrivileged([
  { scheme: 'thumb', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
let thumbnailer;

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
  // No cerrar a medio lote: lo movido hasta ahora ya está guardado para deshacer, pero avisar.
  win.on('close', (e) => {
    if (!busy) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Seguir acomodando', 'Cerrar de todos modos'],
      defaultId: 0,
      cancelId: 0,
      message: 'Todavía se están acomodando archivos.',
      detail: 'Si cierras ahora, lo que ya se movió se puede deshacer al volver a abrir la app.',
    });
    if (choice === 0) e.preventDefault();
  });
  // Que soltar un archivo fuera de la zona no navegue a él.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => {
    thumbnailer?.destroy();
    app.quit();
  });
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
    if (!Array.isArray(paths) || !paths.every((x) => typeof x === 'string')) throw new Error('Entrada no válida.');
    // Guardar avances durante el lote para poder deshacer aunque se interrumpa.
    let saving = Promise.resolve();
    const onCheckpoint = (b) => {
      if (!b.results.some((r) => r.status === 'moved')) return;
      const snapshot = { ...b, results: [...b.results] };
      saving = saving.then(() => saveLastBatch(LAST_BATCH(), snapshot)).catch(() => {});
    };
    const batch = await organize(paths, { baseDir, rules, onProgress: progressSender(), onCheckpoint });
    await saving;
    await recordMoves(HISTORY(), batch.results, batch.date).catch(() => {});
    return batch;
  }),
);

ipcMain.handle('undo', () =>
  runExclusive(async () => {
    const batch = await loadLastBatch(LAST_BATCH());
    if (!batch) return null;
    const results = await undoBatch(batch);
    await forgetPaths(HISTORY(), results.filter((r) => r.status === 'moved').map((r) => r.from)).catch(() => {});
    await saveLastBatch(LAST_BATCH(), remainingAfterUndo(batch, results));
    return results;
  }),
);

ipcMain.handle('batch:last', () => loadLastBatch(LAST_BATCH()));

app.whenReady().then(() => {
  thumbnailer = createThumbnailer({
    cacheDir: dataFile('thumbs'),
    getBaseDir: async () => (await loadConfig(CONFIG())).baseDir,
  });
  protocol.handle('thumb', (req) => thumbnailer.handle(req));
  createWindow();
});
// La ventana oculta de miniaturas no cuenta: al cerrar la principal se sale.
app.on('window-all-closed', () => app.quit());
