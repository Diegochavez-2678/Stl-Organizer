const { BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { readEmbeddedThumbnail, cacheKey, cachePath, MAX_RENDER_BYTES } = require('../core/thumbs');
const { readMesh } = require('../core/mesh');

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

// Ventana oculta que dibuja con three.js. Se crea al primer uso.
function createRenderWindow() {
  let win = null;
  let ready = null;
  let nextId = 1;
  const pending = new Map();

  ipcMain.on('thumb:done', (_e, id, result) => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (result?.dataUrl) p.resolve(Buffer.from(result.dataUrl.split(',')[1], 'base64'));
    else p.reject(new Error(result?.error ?? 'no se pudo dibujar'));
  });

  function ensure() {
    if (win && !win.isDestroyed()) return ready;
    win = new BrowserWindow({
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
    ready = new Promise((resolve) => ipcMain.once('thumb:ready', resolve));
    win.loadFile(path.join(__dirname, '..', 'renderer', 'thumb', 'thumb.html'));
    win.on('closed', () => {
      win = null;
      for (const p of pending.values()) p.reject(new Error('ventana de miniaturas cerrada'));
      pending.clear();
    });
    return ready;
  }

  async function render(positions) {
    await ensure();
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('tiempo agotado al dibujar'));
      }, 30000);
      pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      win.webContents.send('thumb:render', { id, positions });
    });
  }

  return { render, destroy: () => win && !win.isDestroyed() && win.destroy() };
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
    if (!png) png = await renderWindow.render(await readMesh(file));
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
