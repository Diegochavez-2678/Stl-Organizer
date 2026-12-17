// Comprueba el servicio de miniaturas con la app real: STL dibujado, 3MF con imagen propia,
// rutas fuera de la carpeta base rechazadas y caché reutilizada. Uso: node scripts/thumb-check.js
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipSync } = require('fflate');
const { cacheKey, cachePath } = require('../src/core/thumbs');

const V = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const T = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]];

function cubeStl() {
  const buf = Buffer.alloc(84 + 50 * T.length);
  buf.writeUInt32LE(T.length, 80);
  T.forEach((t, i) => t.forEach((vi, k) => V[vi].forEach((c, j) => buf.writeFloatLE(c * 20, 84 + i * 50 + 12 + k * 12 + j * 4))));
  return buf;
}

// PNG 2x3 válido (rojo) para la miniatura propia del 3MF.
const PNG_2x3 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEUlEQVR4nGP4z8DwnwGMERQARNAF+7BYSawAAAAASUVORK5CYII=',
  'base64',
);

async function imgSize(page, file) {
  return page.evaluate((url) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ ok: true, w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ ok: false });
    img.src = url;
  }), `thumb://f/?p=${encodeURIComponent(file)}`);
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thumbchk-'));
  const userData = path.join(root, 'userData');
  const baseDir = path.join(root, 'Modelos');
  fs.mkdirSync(path.join(baseDir, 'Caricaturas'), { recursive: true });
  fs.mkdirSync(userData);
  fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({ baseDir }));
  const stl = path.join(baseDir, 'Caricaturas', 'cubo.stl');
  fs.writeFileSync(stl, cubeStl());
  const tmf = path.join(baseDir, 'Caricaturas', 'con_imagen.3mf');
  fs.writeFileSync(tmf, Buffer.from(zipSync({ 'Metadata/plate_1.png': PNG_2x3, 'Metadata/pick_1.png': PNG_2x3 })));
  const roto = path.join(baseDir, 'Caricaturas', 'roto.stl');
  fs.writeFileSync(roto, 'basura');
  const outside = path.join(root, 'fuera.stl');
  fs.writeFileSync(outside, cubeStl());

  const launch = () => electron.launch({ args: [path.join(__dirname, '..')], env: { ...process.env, ORGANIZADOR_USER_DATA: userData } });
  let app = await launch();
  let page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');

  const s = await imgSize(page, stl);
  assert.deepEqual(s, { ok: true, w: 256, h: 256 }, 'STL dibujado');
  const st = fs.statSync(stl);
  const cached = cachePath(path.join(userData, 'thumbs'), cacheKey(path.resolve(stl), st.size, st.mtimeMs));
  const pixels = await app.evaluate(({ nativeImage }, file) => {
    const bmp = nativeImage.createFromPath(file).toBitmap();
    let opaque = 0;
    for (let i = 3; i < bmp.length; i += 4) if (bmp[i] > 0) opaque++;
    return opaque;
  }, cached);
  assert.ok(pixels > 2000, `el dibujo tiene contenido (${pixels} píxeles)`);
  assert.deepEqual(await imgSize(page, tmf), { ok: true, w: 2, h: 3 }, '3MF usa su imagen');
  const broken = await imgSize(page, roto);
  assert.equal(broken.ok, true, 'archivo roto da ícono genérico');
  assert.equal((await imgSize(page, outside)).ok, false, 'fuera de la base se rechaza');
  assert.equal((await imgSize(page, path.join(baseDir, 'x.txt'))).ok, false, 'otro tipo se rechaza');

  const cacheDir = path.join(userData, 'thumbs');
  assert.equal(fs.readdirSync(cacheDir).length, 2, 'se guardan en caché el STL y el 3MF');

  // Si la ventana oculta de dibujo se cae, la siguiente miniatura se genera igual y pronto.
  const crashed = await app.evaluate(({ BrowserWindow }) => {
    const hidden = BrowserWindow.getAllWindows().find((w) => !w.isVisible());
    if (!hidden) return false;
    hidden.webContents.forcefullyCrashRenderer();
    return true;
  });
  assert.equal(crashed, true, 'existe la ventana oculta de dibujo');
  await new Promise((r) => setTimeout(r, 500));
  const stl2 = path.join(baseDir, 'Caricaturas', 'cubo2.stl');
  fs.writeFileSync(stl2, cubeStl());
  const tCrash = Date.now();
  assert.equal((await imgSize(page, stl2)).w, 256);
  assert.ok(Date.now() - tCrash < 10000, `tras la caída tardó ${Date.now() - tCrash} ms`);
  const before = fs.readdirSync(cacheDir).length;
  assert.equal(before, 3, 'la miniatura tras la caída es un dibujo real (en caché)');
  await app.close();

  app = await launch();
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  assert.equal((await imgSize(page, stl)).w, 256);
  assert.equal(fs.readdirSync(cacheDir).length, before, 'la segunda vez no genera nada nuevo');
  await app.close();

  // Sin WebGL (GPU desactivada): ícono genérico al momento, nunca una espera eterna.
  app = await electron.launch({
    args: ['--disable-gpu', '--disable-software-rasterizer', path.join(__dirname, '..')],
    env: { ...process.env, ORGANIZADOR_USER_DATA: userData },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  const stl3 = path.join(baseDir, 'Caricaturas', 'cubo3.stl');
  fs.writeFileSync(stl3, cubeStl());
  const tNoGpu = Date.now();
  assert.equal((await imgSize(page, stl3)).ok, true);
  assert.ok(Date.now() - tNoGpu < 20000, `sin WebGL tardó ${Date.now() - tNoGpu} ms`);
  assert.equal(fs.readdirSync(cacheDir).length, before, 'sin WebGL no se guarda nada en caché');
  await app.close();
  console.log('THUMBS OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
