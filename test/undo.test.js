const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { organize } = require('../src/core/organize');
const { undoBatch } = require('../src/core/undo');

const rules = [{ name: 'Caricaturas', keywords: ['snoopy'] }];

function setup(names) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'undo-'));
  const inbox = path.join(root, 'descargas');
  const baseDir = path.join(root, 'Modelos');
  fs.mkdirSync(inbox);
  const paths = names.map((n) => {
    const p = path.join(inbox, n);
    fs.writeFileSync(p, n);
    return p;
  });
  return { inbox, baseDir, paths };
}

test('deshacer regresa los archivos a su lugar', async () => {
  const { baseDir, paths } = setup(['snoopy.stl', 'pieza.3mf']);
  const batch = await organize(paths, { baseDir, rules });
  const results = await undoBatch(batch);
  assert.ok(results.every((r) => r.status === 'moved'));
  for (const p of paths) assert.ok(fs.existsSync(p));
  assert.deepEqual(fs.readdirSync(path.join(baseDir, 'Caricaturas')), []);
});

test('deshacer recrea la carpeta original si ya no existe', async () => {
  const { inbox, baseDir, paths } = setup(['snoopy.stl']);
  const batch = await organize(paths, { baseDir, rules });
  fs.rmSync(inbox, { recursive: true });
  await undoBatch(batch);
  assert.ok(fs.existsSync(paths[0]));
});

test('deshacer no sobrescribe si el lugar original está ocupado', async () => {
  const { inbox, baseDir, paths } = setup(['snoopy.stl']);
  const batch = await organize(paths, { baseDir, rules });
  fs.writeFileSync(paths[0], 'nuevo');
  const [r] = await undoBatch(batch);
  assert.equal(r.to, path.join(inbox, 'snoopy (2).stl'));
  assert.equal(fs.readFileSync(paths[0], 'utf8'), 'nuevo');
  assert.equal(fs.readFileSync(r.to, 'utf8'), 'snoopy.stl');
});

test('si el archivo ya no está en destino da error y sigue con los demás', async () => {
  const { baseDir, paths } = setup(['snoopy.stl', 'pieza.stl']);
  const batch = await organize(paths, { baseDir, rules });
  fs.unlinkSync(path.join(baseDir, 'Caricaturas', 'snoopy.stl'));
  const results = await undoBatch(batch);
  const byName = Object.fromEntries(results.map((r) => [path.basename(r.from), r]));
  assert.equal(byName['snoopy.stl'].status, 'error');
  assert.equal(byName['snoopy.stl'].reason, 'ya no está en la carpeta destino');
  assert.equal(byName['pieza.stl'].status, 'moved');
  assert.ok(fs.existsSync(paths[1]));
});

test('solo deshace los movidos', async () => {
  const batch = { id: 'x', date: new Date().toISOString(), results: [
    { from: 'a.txt', to: null, category: null, status: 'ignored', reason: 'tipo no permitido' },
  ] };
  assert.deepEqual(await undoBatch(batch), []);
});

const { remainingAfterUndo } = require('../src/core/undo');

test('final#6: lo que falló al deshacer queda pendiente para reintentar', () => {
  const batch = { id: 'b', date: '2026-12-05T00:00:00.000Z', results: [
    { from: 'C:\in\a.stl', to: 'C:\M\X\a.stl', category: 'X', status: 'moved' },
    { from: 'C:\in\b.stl', to: 'C:\M\X\b.stl', category: 'X', status: 'moved' },
    { from: 'C:\in\c.stl', to: 'C:\M\X\c.stl', category: 'X', status: 'moved' },
  ] };
  const undoResults = [
    { from: 'C:\M\X\a.stl', to: 'C:\in\a.stl', category: 'X', status: 'moved' },
    { from: 'C:\M\X\b.stl', to: null, category: 'X', status: 'error', reason: 'el archivo está abierto en otro programa' },
    { from: 'C:\M\X\c.stl', to: null, category: 'X', status: 'error', reason: 'ya no está en la carpeta destino' },
  ];
  const rest = remainingAfterUndo(batch, undoResults);
  assert.deepEqual(rest.results, [batch.results[1]]);
  assert.equal(rest.id, 'b');
  assert.equal(remainingAfterUndo(batch, undoResults.slice(0, 1)), null);
});


test('minor#1: deshace en orden inverso para que cada archivo recupere su nombre', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'undo-rev-'));
  const X = path.join(root, 'X');
  const Y = path.join(root, 'Y');
  fs.mkdirSync(X);
  fs.mkdirSync(Y);
  // Lote: primero X\a.stl → Y\a.stl, luego Z\a.stl → X\a.stl.
  fs.writeFileSync(path.join(Y, 'a.stl'), 'de X');
  fs.writeFileSync(path.join(X, 'a.stl'), 'de Z');
  const Z = path.join(root, 'Z');
  const batch = { id: 'r', date: 'x', results: [
    { from: path.join(X, 'a.stl'), to: path.join(Y, 'a.stl'), category: 'Y', status: 'moved' },
    { from: path.join(Z, 'a.stl'), to: path.join(X, 'a.stl'), category: 'X', status: 'moved' },
  ] };
  const results = await undoBatch(batch);
  assert.ok(results.every((r) => r.status === 'moved'));
  assert.equal(fs.readFileSync(path.join(X, 'a.stl'), 'utf8'), 'de X');
  assert.equal(fs.readFileSync(path.join(Z, 'a.stl'), 'utf8'), 'de Z');
});

test('minor#1: deshacer marca cuando regresa con otro nombre', async () => {
  const { inbox, baseDir, paths } = setup(['snoopy.stl']);
  const batch = await organize(paths, { baseDir, rules });
  fs.writeFileSync(paths[0], 'nuevo');
  const [r] = await undoBatch(batch);
  assert.equal(r.renamed, true);
  assert.equal(r.to, path.join(inbox, 'snoopy (2).stl'));
});

test('tras "Mover a…" el Deshacer del lote sigue al archivo y no toca a otro con el mismo nombre', async () => {
  const fsx = require('node:fs');
  const osx = require('node:os');
  const px = require('node:path');
  const { relocateFile } = require('../src/core/relocate');
  const { retargetBatch } = require('../src/core/undo');
  const root = fsx.mkdtempSync(px.join(osx.tmpdir(), 'retarget-'));
  const inbox = px.join(root, 'Descargas');
  const base = px.join(root, 'Modelos');
  fsx.mkdirSync(inbox);
  fsx.mkdirSync(px.join(base, 'Caricaturas'), { recursive: true });
  const placed = px.join(base, 'Caricaturas', 'snoopy.stl');
  fsx.writeFileSync(placed, 'del lote');
  let batch = { id: 'b', date: 'd', results: [{ from: px.join(inbox, 'snoopy.stl'), to: placed, category: 'Caricaturas', status: 'moved' }] };

  const moved = await relocateFile(placed, base, 'Llaveros');
  batch = retargetBatch(batch, moved.from, moved.to);
  fsx.writeFileSync(placed, 'otro archivo del usuario');

  const res = await undoBatch(batch);
  assert.equal(res[0].status, 'moved');
  assert.equal(fsx.readFileSync(px.join(inbox, 'snoopy.stl'), 'utf8'), 'del lote');
  assert.equal(fsx.readFileSync(placed, 'utf8'), 'otro archivo del usuario', 'el otro archivo se queda en la biblioteca');
});

test('retargetBatch no cambia nada si la ruta no es del lote', () => {
  const { retargetBatch } = require('../src/core/undo');
  const batch = { id: 'b', date: 'd', results: [{ from: 'a', to: 'C:\\M\\x.stl', status: 'moved' }] };
  assert.equal(retargetBatch(batch, 'C:\\M\\y.stl', 'C:\\M\\z.stl'), batch);
  assert.equal(retargetBatch(null, 'a', 'b'), null);
  assert.equal(retargetBatch(batch, 'c:\\m\\X.STL', 'C:\\M\\L\\x.stl').results[0].to, 'C:\\M\\L\\x.stl');
});
