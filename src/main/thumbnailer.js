const { BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { readEmbeddedThumbnail, cacheKey, cachePath, MAX_RENDER_BYTES } = require('../core/thumbs');
const { readMeshOffThread } = require('../core/mesh-thread');

const ICONS = path.join(__dirname, '..', 'renderer', 'icons');
const CONCURRENCY = 2;

function insideBase(file, baseDir) {
  if (!baseDir) return false;
  const rel = path.relative(baseDir, file);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isModel(file) {
  return /\.(stl|3mf)$/i.test(file);
}

const READY_TIMEOUT = 15000;
const RENDER_TIMEOUT = 30000;

// Ventana oculta que dibuja con three.js. Se crea al primer uso y se recrea si se cae.
// Si el equipo no puede usar WebGL, se marca como no disponible y todo usa el ícono genérico.
function createRenderWindow() {
  let win = null;
  let ready = null;
  let unavailable = null;
  let nextId = 1;
  const pending = new Map();

  ipcMain.on('thumb:done', (_e, id, result) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (result?.dataUrl) p.resolve(Buffer.from(result.dataUrl.split(',')[1], 'base64'));
    else p.reject(new Error(result?.error ?? 'no se pudo dibujar'));
  });

  function failPending(reason) {
    for (const p of pending.values()) p.reject(new Error(reason));
    pending.clear();
  }

  function drop(reason) {
    const w = win;
    win = null;
    ready = null;
    failPending(reason);
    if (w && !w.isDestroyed()) w.destroy();
  }

  function ensure() {
    if (unavailable) return Promise.reject(new Error(unavailable));
    if (win && !win.isDestroyed() && ready) return ready;
    const w = new BrowserWindow({
      show: false,
      width: 256,
      height: 256,
      webPreferences: {
        preload: path.join(__dirname, 'thumb-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    win = w;
    const thisReady = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('la ventana de miniaturas no respondió'));
      }, READY_TIMEOUT);
      const onReady = (e, error) => {
        if (e.sender !== w.webContents) return;
        cleanup();
        if (error) {
          unavailable = `sin WebGL: ${error}`;
          reject(new Error(unavailable));
        } else {
          resolve();
        }
      };
      const cleanup = () => {
        clearTimeout(timer);
        ipcMain.removeListener('thumb:ready', onReady);
      };
      ipcMain.on('thumb:ready', onReady);
    });
    ready = thisReady;
    thisReady.catch((err) => { if (win === w) drop(err.message); });
    w.webContents.on('render-process-gone', () => { if (win === w) drop('la ventana de miniaturas se cerró'); });
    w.on('closed', () => { if (win === w) drop('ventana de miniaturas cerrada'); });
    w.loadFile(path.join(__dirname, '..', 'renderer', 'thumb', 'thumb.html')).catch(() => {});
    return thisReady;
  }

  async function render(positions) {
    await ensure();
    const target = win;
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('tiempo agotado al dibujar'));
      }, RENDER_TIMEOUT);
      pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      if (!target || target.isDestroyed()) {
        pending.get(id).reject(new Error('ventana de miniaturas cerrada'));
        pending.delete(id);
        return;
      }
      target.webContents.send('thumb:render', { id, positions });
    });
  }

  return { render, destroy: () => drop('saliendo') };
}

function createThumbnailer({ cacheDir, getBaseDir }) {
  const renderWindow = createRenderWindow();
  const inflight = new Map();
  const queue = [];
  let running = 0;

  function pump() {
    while (running < CONCURRENCY && queue.length) {
      const job = queue.shift();
      running++;
      job().finally(() => {
        running--;
        pump();
      });
    }
  }

  function enqueue(fn) {
    return new Promise((resolve, reject) => {
      queue.push(() => fn().then(resolve, reject));
      pump();
    });
  }

  async function generate(file, target) {
    let png = null;
    if (/\.3mf$/i.test(file)) png = await readEmbeddedThumbnail(file);
    if (!png) png = await renderWindow.render(await readMeshOffThread(file));
    await fs.mkdir(cacheDir, { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    await fs.writeFile(tmp, png);
    await fs.rename(tmp, target).catch(async () => fs.rm(tmp, { force: true }));
    return png;
  }

  async function genericIcon(file) {
    const svg = await fs.readFile(path.join(ICONS, /\.3mf$/i.test(file) ? '3mf.svg' : 'stl.svg'));
    return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' } });
  }

  async function handle(request) {
    const url = new URL(request.url);
    const file = url.searchParams.get('p');
    const baseDir = await getBaseDir();
    if (!file || !isModel(file) || !insideBase(path.resolve(file), baseDir)) {
      return new Response('no encontrado', { status: 404 });
    }
    let stat;
    try {
      stat = await fs.stat(file);
    } catch {
      // Dentro de la base pero ya no existe (se movió o borró): ícono genérico.
      return genericIcon(file);
    }
    if (stat.size > MAX_RENDER_BYTES) return genericIcon(file);

    const key = cacheKey(path.resolve(file), stat.size, stat.mtimeMs);
    const target = cachePath(cacheDir, key);
    try {
      const png = await fs.readFile(target);
      return new Response(png, { headers: { 'content-type': 'image/png' } });
    } catch {
      // no está en caché
    }
    if (!inflight.has(key)) {
      inflight.set(key, enqueue(() => generate(file, target)).finally(() => inflight.delete(key)));
    }
    try {
      const png = await inflight.get(key);
      return new Response(png, { headers: { 'content-type': 'image/png' } });
    } catch {
      return genericIcon(file);
    }
  }

  return { handle, destroy: renderWindow.destroy };
}

module.exports = { createThumbnailer, insideBase, isModel };
