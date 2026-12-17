const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { relocateFile, returnFile, insideBase, isModel } = require('../src/core/relocate');
const { listFolders } = require('../src/core/library');

function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'reloc-'));
  const put = (rel, content = 'x') => {
    const p = path.join(base, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
    return p;
  };
  return { base, put };
}
const dirs = (base) => fs.readdirSync(base).sort();

test('mueve a una carpeta existente', async () => {
  const { base, put } = setup();
  const src = put('Sin clasificar/x.stl', 'A');
  fs.mkdirSync(path.join(base, 'Llaveros'));
  const r = await relocateFile(src, base, 'Llaveros');
  assert.equal(r.to, path.join(base, 'Llaveros', 'x.stl'));
  assert.equal(r.from, src);
  assert.equal(r.folder, 'Llaveros');
  assert.equal(r.renamed, false);
  assert.equal(fs.existsSync(src), false);
  assert.equal(fs.readFileSync(r.to, 'utf8'), 'A');
});

test('con el mismo nombre en destino nunca reemplaza', async () => {
  const { base, put } = setup();
  const src = put('Sin clasificar/x.stl', 'nuevo');
  const old = put('Llaveros/x.stl', 'viejo');
  const r = await relocateFile(src, base, 'Llaveros');
  assert.equal(r.to, path.join(base, 'Llaveros', 'x (2).stl'));
  assert.equal(r.renamed, true);
  assert.equal(fs.readFileSync(old, 'utf8'), 'viejo');
  assert.equal(fs.readFileSync(r.to, 'utf8'), 'nuevo');
});

test('crea una carpeta nueva', async () => {
  const { base, put } = setup();
  const src = put('Sin clasificar/x.3mf');
  const r = await relocateFile(src, base, '  Piezas raras ');
  assert.equal(r.to, path.join(base, 'Piezas raras', 'x.3mf'));
  assert.equal(r.folder, 'Piezas raras');
});

test('desde una subcarpeta va a la raíz de la categoría', async () => {
  const { base, put } = setup();
  const src = put('Caricaturas/Set/a.stl');
  const r = await relocateFile(src, base, 'Caricaturas');
  assert.equal(r.to, path.join(base, 'Caricaturas', 'a.stl'));
});

test('si ya está en esa carpeta avisa', async () => {
  const { base, put } = setup();
  const src = put('Llaveros/x.stl');
  await assert.rejects(relocateFile(src, base, 'llaveros'), /ya está en llaveros/i);
  assert.ok(fs.existsSync(src));
});

test('rechaza nombres inválidos y archivos no permitidos sin crear nada', async () => {
  const { base, put } = setup();
  const src = put('Sin clasificar/x.stl');
  const txt = put('Sin clasificar/nota.txt');
  const before = dirs(base);
  for (const bad of ['..\\x', 'a/b', 'CON', 'nota.', '  ', 'com3.txt']) {
    await assert.rejects(relocateFile(src, base, bad), Error, `debió rechazar ${JSON.stringify(bad)}`);
  }
  await assert.rejects(relocateFile(txt, base, 'Llaveros'), /modelo/);
  const outside = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'out-')), 'f.stl');
  fs.writeFileSync(outside, 'x');
  await assert.rejects(relocateFile(outside, base, 'Llaveros'), /carpeta de modelos/);
  assert.deepEqual(dirs(base), before);
  assert.ok(fs.existsSync(src));
});

test('returnFile deshace y no reemplaza si el lugar quedó ocupado', async () => {
  const { base, put } = setup();
  const src = put('Sin clasificar/x.stl', 'movido');
  const r = await relocateFile(src, base, 'Llaveros');
  put('Sin clasificar/x.stl', 'otro');
  const back = await returnFile(r.to, r.from, base);
  assert.equal(back.to, path.join(base, 'Sin clasificar', 'x (2).stl'));
  assert.equal(back.renamed, true);
  assert.equal(fs.readFileSync(back.to, 'utf8'), 'movido');
  assert.equal(fs.readFileSync(src, 'utf8'), 'otro');
});

test('returnFile rechaza rutas fuera de la base', async () => {
  const { base, put } = setup();
  const f = put('Llaveros/x.stl');
  await assert.rejects(returnFile(f, 'C:\\Windows\\x.stl', base), /carpeta de modelos/);
});

test('insideBase e isModel', () => {
  assert.equal(insideBase('C:\\M\\a\\b.stl', 'C:\\M'), true);
  assert.equal(insideBase('c:\\m\\A.stl', 'C:\\M'), true);
  assert.equal(insideBase('C:\\M', 'C:\\M'), false);
  assert.equal(insideBase('C:\\Otro\\a.stl', 'C:\\M'), false);
  assert.equal(isModel('a.STL'), true);
  assert.equal(isModel('a.txt'), false);
});

test('listFolders lista solo carpetas, ordenadas', async () => {
  const { base, put } = setup();
  put('Llaveros/a.stl');
  put('Caricaturas/b.stl');
  put('raiz.stl');
  fs.mkdirSync(path.join(base, 'Árboles'));
  assert.deepEqual(await listFolders(base), ['Árboles', 'Caricaturas', 'Llaveros']);
});
