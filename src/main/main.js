const { app, BrowserWindow, ipcMain, dialog, shell, protocol } = require('electron');
const { createThumbnailer } = require('./thumbnailer');
const { insideBase, isModel, relocateFile, returnFile, createMoveLog } = require('../core/relocate');
const { friendlyError } = require('../core/errors');
const { readUninstallEntries } = require('./uninstall-entries');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { scanLibrary, listMoveTargets } = require('../core/library');
const { detectSlicers, preferredSlicer, launchSlicer } = require('../core/slicers');
const { organize } = require('../core/organize');
const { undoBatch, remainingAfterUndo, retargetBatch } = require('../core/undo');
const { recordMoves, forgetPaths, renamePath, loadHistory, recentFiles } = require('../core/history');
const { loadConfig, saveConfig, loadLastBatch, saveLastBatch, sanitizeRules, withCategory } = require('../core/store');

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

// Leer-modificar-guardar la configuración de uno en uno, para no perder cambios simultáneos.
let configChain = Promise.resolve();
function updateConfig(mutate) {
  const run = configChain.then(async () => {
    const cfg = await loadConfig(CONFIG());
    const out = await mutate(cfg);
    await saveConfig(CONFIG(), cfg);
    return out;
  });
  configChain = run.catch(() => {});
  return run;
}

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
  return updateConfig((cfg) => {
    cfg.rules = sanitizeRules(rules);
    return cfg.rules;
  });
});

ipcMain.handle('base:choose', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Elige la carpeta donde se acomodarán tus modelos',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return updateConfig((cfg) => {
    cfg.baseDir = res.filePaths[0];
    return cfg.baseDir;
  });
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

// ---- Biblioteca ----
async function libraryFiles() {
  const { baseDir } = await loadConfig(CONFIG());
  if (!baseDir) return { files: [], unreadable: [] };
  return scanLibrary(baseDir);
}

ipcMain.handle('library:scan', () => libraryFiles());

ipcMain.handle('library:recent', async () => {
  const [history, { files }] = await Promise.all([loadHistory(HISTORY()), libraryFiles()]);
  return recentFiles(history, files, 10);
});

// Solo se abren/muestran modelos que estén dentro de la carpeta base.
async function checkedModel(filePath) {
  const { baseDir } = await loadConfig(CONFIG());
  if (typeof filePath !== 'string' || !isModel(filePath) || !insideBase(path.resolve(filePath), baseDir)) {
    throw new Error('Ese archivo no está en tu carpeta de modelos.');
  }
  return path.resolve(filePath);
}

// ---- Mover a otra carpeta (mismo candado que Ordenar) ----
ipcMain.handle('library:folders', async () => {
  const { baseDir, rules } = await loadConfig(CONFIG());
  return baseDir ? listMoveTargets(baseDir, rules) : [];
});

// El historial y el último lote de Ordenar siguen al archivo movido a mano.
const moveLog = createMoveLog();

async function followMovedFile(from, to) {
  await renamePath(HISTORY(), from, to).catch(() => {});
  const batch = await loadLastBatch(LAST_BATCH());
  const next = retargetBatch(batch, from, to);
  if (next !== batch) await saveLastBatch(LAST_BATCH(), next).catch(() => {});
}

function readableMoveError(err) {
  if (!err?.code) return err;
  const why = friendlyError(err);
  return new Error(why.startsWith('no se pudo mover') ? `No se pudo mover el archivo (${err.code}).` : `No se pudo mover: ${why}.`);
}

ipcMain.handle('file:move', (_e, filePath, folder, opts) =>
  runExclusive(async () => {
    const { baseDir } = await loadConfig(CONFIG());
    try {
      const moved = await relocateFile(filePath, baseDir, folder);
      await followMovedFile(moved.from, moved.to);
      moveLog.remember(moved);
      if (opts?.asCategory) {
        // La carpeta nueva de "Mover a…" también se vuelve categoría (sin nombres de filtrado).
        const rules = await updateConfig((cfg) => {
          cfg.rules = withCategory(cfg.rules, moved.folder);
          return cfg.rules;
        }).catch(() => null);
        if (rules) return { ...moved, rules };
      }
      return moved;
    } catch (err) {
      throw readableMoveError(err);
    }
  }),
);

ipcMain.handle('file:undo-move', (_e, move) =>
  runExclusive(async () => {
    const { baseDir } = await loadConfig(CONFIG());
    try {
      const known = moveLog.take(move);
      let back;
      try {
        back = await returnFile(known.to, known.from, baseDir);
      } catch (err) {
        moveLog.remember(known);
        throw err;
      }
      await followMovedFile(back.from, back.to);
      return back;
    } catch (err) {
      throw readableMoveError(err);
    }
  }),
);

ipcMain.handle('file:reveal', async (_e, filePath) => {
  shell.showItemInFolder(await checkedModel(filePath));
});

// ---- Slicers ----
let uninstallEntries = null;
let slicerList = null;

async function refreshSlicers() {
  uninstallEntries ??= await readUninstallEntries();
  const cfg = await loadConfig(CONFIG());
  slicerList = detectSlicers({ entries: uninstallEntries, manualPaths: cfg.slicerPaths, exists: fs.existsSync });
  return slicerList;
}

async function slicerState() {
  const list = slicerList ?? (await refreshSlicers());
  const cfg = await loadConfig(CONFIG());
  return { list, preferred: preferredSlicer(list, cfg.preferredSlicer)?.id ?? null, manualPaths: cfg.slicerPaths };
}

// Al listar se vuelve a revisar el disco (por si se instaló o borró algo); abrir usa lo ya detectado.
ipcMain.handle('slicers:list', async () => {
  await refreshSlicers();
  return slicerState();
});

ipcMain.handle('slicers:choose', async (_e, id) => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Elige el programa del slicer',
    properties: ['openFile'],
    filters: [{ name: 'Programas', extensions: ['exe'] }],
  });
  if (!res.canceled && res.filePaths.length) {
    await updateConfig((cfg) => {
      cfg.slicerPaths = { ...cfg.slicerPaths, [id]: res.filePaths[0] };
    });
  }
  return refreshSlicers();
});

ipcMain.handle('slicers:clear', async (_e, id) => {
  await updateConfig((cfg) => {
    const { [id]: _removed, ...rest } = cfg.slicerPaths;
    cfg.slicerPaths = rest;
  });
  return refreshSlicers();
});

ipcMain.handle('slicers:prefer', async (_e, id) => {
  await updateConfig((cfg) => {
    cfg.preferredSlicer = typeof id === 'string' ? id : null;
  });
});

ipcMain.handle('slicers:open', async (_e, filePath, slicerId) => {
  const file = await checkedModel(filePath);
  const { list, preferred } = await slicerState();
  const slicer = list.find((x) => x.id === (slicerId ?? preferred) && x.path);
  if (!slicer) throw new Error('No hay ningún slicer configurado. Agrégalo en Ajustes.');
  launchSlicer(slicer, file, { exists: fs.existsSync, spawn });
});

ipcMain.handle('section:set', async (_e, section) => {
  await updateConfig((cfg) => {
    cfg.lastSection = section;
  });
});

app.whenReady().then(() => {
  thumbnailer = createThumbnailer({
    cacheDir: dataFile('thumbs'),
    getBaseDir: async () => (await loadConfig(CONFIG())).baseDir,
  });
  protocol.handle('thumb', (req) => thumbnailer.handle(req));
  createWindow();
  refreshSlicers().catch(() => {});
});
// La ventana oculta de miniaturas no cuenta: al cerrar la principal se sale.
app.on('window-all-closed', () => app.quit());
