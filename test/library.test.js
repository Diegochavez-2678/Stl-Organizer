const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanLibrary, summarize, filterFiles, NO_CATEGORY } = require('../src/core/library');

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-'));
  const put = (rel, content = 'x') => {
    const p = path.join(base, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
    return p;
  };
  put('Caricaturas/snoopy.stl', 'aaaa');
  put('Caricaturas/Snoopy set/parte1.STL', 'a');
  put('Llaveros/llavero_luna.3mf', 'aaaaaaaaaa');
  put('Llaveros/snoopy.stl', 'aa');
  put('Sin clasificar/x.stl', 'aaa');
  put('raiz.stl', 'aaaaa');
  put('Llaveros/nota.txt');
  return base;
}

const names = (files) => files.map((f) => f.name).sort();

test('scanLibrary lista solo stl y 3mf con su categoría', async () => {
  const base = setup();
  const { files, unreadable } = await scanLibrary(base);
  assert.equal(files.length, 6);
  assert.deepEqual(unreadable, []);
  assert.ok(!files.some((f) => f.name === 'nota.txt'));
  const parte = files.find((f) => f.name === 'parte1.STL');
  assert.equal(parte.ext, 'stl');
  assert.equal(parte.category, 'Caricaturas');
  assert.equal(parte.subfolder, 'Snoopy set');
  assert.equal(parte.size, 1);
  assert.ok(parte.mtimeMs > 0);
  const raiz = files.find((f) => f.name === 'raiz.stl');
  assert.equal(raiz.category, NO_CATEGORY);
  assert.equal(raiz.subfolder, null);
  assert.equal(files.find((f) => f.name === 'llavero_luna.3mf').ext, '3mf');
});

test('scanLibrary salta carpetas ilegibles', async () => {
  const base = setup();
  const real = fs.promises;
  const fakeFs = {
    ...real,
    readdir: async (p, o) => {
      if (path.basename(p) === 'Llaveros') throw Object.assign(new Error('no'), { code: 'EPERM' });
      return real.readdir(p, o);
    },
  };
  const { files, unreadable } = await scanLibrary(base, fakeFs);
  assert.deepEqual(unreadable, [path.join(base, 'Llaveros')]);
  assert.equal(files.length, 4);
});

test('summarize ordena de mayor a menor y por nombre en empates', async () => {
  const { files } = await scanLibrary(setup());
  assert.deepEqual(summarize(files), [
    { category: 'Caricaturas', count: 2 },
    { category: 'Llaveros', count: 2 },
    { category: 'Sin categoría', count: 1 },
    { category: 'Sin clasificar', count: 1 },
  ]);
});

test('filterFiles busca sin acentos ni mayúsculas', async () => {
  const { files } = await scanLibrary(setup());
  assert.deepEqual(names(filterFiles(files, { query: 'LLÁVE' })), ['llavero_luna.3mf']);
});

test('filterFiles conserva la ruta de archivos con el mismo nombre', async () => {
  const { files } = await scanLibrary(setup());
  const found = filterFiles(files, { query: 'snoopy' });
  assert.equal(found.length, 2);
  assert.equal(new Set(found.map((f) => f.path)).size, 2);
});

test('filterFiles por categoría y tipo', async () => {
  const { files } = await scanLibrary(setup());
  assert.deepEqual(names(filterFiles(files, { category: 'Llaveros', type: '3mf' })), ['llavero_luna.3mf']);
  assert.equal(filterFiles(files, { type: 'stl' }).length, 5);
});

test('filterFiles ordena por tamaño, nombre y recientes', async () => {
  const { files } = await scanLibrary(setup());
  assert.deepEqual(filterFiles(files, { sort: 'size' }).map((f) => f.size), [10, 5, 4, 3, 2, 1]);
  assert.deepEqual(filterFiles(files, { sort: 'name' }).map((f) => f.name),
    ['llavero_luna.3mf', 'parte1.STL', 'raiz.stl', 'snoopy.stl', 'snoopy.stl', 'x.stl']);
  const times = filterFiles(files, { sort: 'recent' }).map((f) => f.mtimeMs);
  assert.deepEqual(times, [...times].sort((a, b) => b - a));
});

test('filterFiles no modifica la lista original', async () => {
  const { files } = await scanLibrary(setup());
  const before = files.map((f) => f.path);
  filterFiles(files, { sort: 'size' });
  assert.deepEqual(files.map((f) => f.path), before);
});

test('topCategories muestra 10 y cuenta el resto', () => {
  const { topCategories } = require('../src/core/filter');
  const files = [];
  for (let c = 0; c < 12; c++) for (let i = 0; i <= c; i++) files.push({ category: `C${String(c).padStart(2, '0')}` });
  const { shown, rest } = topCategories(files, 10);
  assert.equal(shown.length, 10);
  assert.equal(rest, 2);
  assert.deepEqual(shown[0], { category: 'C11', count: 12 });
  assert.equal(shown[9].category, 'C02');
  assert.equal(topCategories(files.slice(0, 6), 10).rest, 0);
});
