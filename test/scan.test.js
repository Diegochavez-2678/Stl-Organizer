const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { collectFiles, isAllowed } = require('../src/core/scan');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
}

test('isAllowed acepta stl y 3mf sin importar mayúsculas', () => {
  assert.equal(isAllowed('A.STL'), true);
  assert.equal(isAllowed('a.3MF'), true);
  assert.equal(isAllowed('a.stl'), true);
});

test('isAllowed rechaza otros tipos', () => {
  assert.equal(isAllowed('a.stl.zip'), false);
  assert.equal(isAllowed('a.obj'), false);
  assert.equal(isAllowed('stl'), false);
});

test('collectFiles entra a carpetas y filtra por tipo', async () => {
  const dir = tmp();
  const snoopy = path.join(dir, 'snoopy');
  fs.mkdirSync(path.join(snoopy, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(snoopy, 'parte1.stl'), 'a');
  fs.writeFileSync(path.join(snoopy, 'leeme.txt'), 'a');
  fs.writeFileSync(path.join(snoopy, 'sub', 'parte2.3mf'), 'a');
  const obj = path.join(dir, 'x.obj');
  fs.writeFileSync(obj, 'a');
  const suelto = path.join(dir, 'Llavero.STL');
  fs.writeFileSync(suelto, 'a');

  const { files, ignored } = await collectFiles([snoopy, obj, suelto]);
  const byName = Object.fromEntries(files.map((f) => [path.basename(f.path), f.folderName]));
  assert.deepEqual(byName, { 'parte1.stl': 'snoopy', 'parte2.3mf': 'sub', 'Llavero.STL': null });
  assert.deepEqual(ignored, [{ path: obj, reason: 'tipo no permitido' }]);
});

test('collectFiles marca rutas inexistentes', async () => {
  const missing = path.join(tmp(), 'no-hay.stl');
  const { files, ignored } = await collectFiles([missing]);
  assert.deepEqual(files, []);
  assert.deepEqual(ignored, [{ path: missing, reason: 'no existe' }]);
});
