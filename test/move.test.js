const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { uniqueDest, moveFile } = require('../src/core/move');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'move-'));
}

test('uniqueDest devuelve la misma ruta si está libre', async () => {
  const dir = tmp();
  assert.equal(await uniqueDest(dir, 'a.stl'), path.join(dir, 'a.stl'));
});

test('uniqueDest agrega (2) si ya existe', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'a.stl'), 'x');
  assert.equal(await uniqueDest(dir, 'a.stl'), path.join(dir, 'a (2).stl'));
});

test('uniqueDest sigue con (3)', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'a.stl'), 'x');
  fs.writeFileSync(path.join(dir, 'a (2).stl'), 'x');
  assert.equal(await uniqueDest(dir, 'a.stl'), path.join(dir, 'a (3).stl'));
});

test('uniqueDest respeta las rutas reservadas sin distinguir mayúsculas', async () => {
  const dir = tmp();
  const reserved = new Set();
  assert.equal(await uniqueDest(dir, 'a.stl', reserved), path.join(dir, 'a.stl'));
  assert.equal(await uniqueDest(dir, 'A.stl', reserved), path.join(dir, 'A (2).stl'));
});

test('moveFile mueve y crea la carpeta destino', async () => {
  const dir = tmp();
  const src = path.join(dir, 'a.stl');
  fs.writeFileSync(src, 'contenido');
  const dest = path.join(dir, 'Cat', 'a.stl');
  await moveFile(src, dest);
  assert.equal(fs.existsSync(src), false);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'contenido');
});

test('moveFile copia y borra cuando rename falla con EXDEV', async () => {
  const dir = tmp();
  const src = path.join(dir, 'a.stl');
  fs.writeFileSync(src, 'contenido');
  const dest = path.join(dir, 'Cat', 'a.stl');
  const fakeFs = {
    ...fs.promises,
    rename: async () => {
      throw Object.assign(new Error('cross-device'), { code: 'EXDEV' });
    },
  };
  await moveFile(src, dest, fakeFs);
  assert.equal(fs.existsSync(src), false);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'contenido');
});

test('moveFile propaga otros errores sin tocar el origen', async () => {
  const dir = tmp();
  const src = path.join(dir, 'a.stl');
  fs.writeFileSync(src, 'contenido');
  const fakeFs = {
    ...fs.promises,
    rename: async () => {
      throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    },
  };
  await assert.rejects(moveFile(src, path.join(dir, 'Cat', 'a.stl'), fakeFs), /busy/);
  assert.equal(fs.existsSync(src), true);
});

test('final#2: si no se puede borrar el original tras copiar, quita la copia', async () => {
  const dir = tmp();
  const src = path.join(dir, 'a.stl');
  fs.writeFileSync(src, 'contenido');
  const dest = path.join(dir, 'Cat', 'a.stl');
  const fakeFs = {
    ...fs.promises,
    rename: async () => { throw Object.assign(new Error('x'), { code: 'EXDEV' }); },
    unlink: async (p) => {
      if (p === src) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      return fs.promises.unlink(p);
    },
  };
  await assert.rejects(moveFile(src, dest, fakeFs), (err) => err.code === 'EBUSY');
  assert.equal(fs.existsSync(dest), false);
  assert.equal(fs.existsSync(src), true);
});
