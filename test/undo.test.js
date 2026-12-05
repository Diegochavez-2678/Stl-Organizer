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
