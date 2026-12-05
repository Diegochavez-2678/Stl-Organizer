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
    link: async () => {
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
    link: async () => {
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
    link: async () => { throw Object.assign(new Error('x'), { code: 'EXDEV' }); },
    unlink: async (p) => {
      if (p === src) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      return fs.promises.unlink(p);
    },
  };
  await assert.rejects(moveFile(src, dest, fakeFs), (err) => err.code === 'EBUSY');
  assert.equal(fs.existsSync(dest), false);
  assert.equal(fs.existsSync(src), true);
});

const { moveToUnique } = require('../src/core/move');

test('minor#2: moveFile nunca reemplaza un destino que ya existe', async () => {
  const dir = tmp();
  const src = path.join(dir, 'a.stl');
  const dest = path.join(dir, 'b.stl');
  fs.writeFileSync(src, 'nuevo');
  fs.writeFileSync(dest, 'viejo');
  await assert.rejects(moveFile(src, dest), (err) => err.code === 'EEXIST');
  assert.equal(fs.readFileSync(dest, 'utf8'), 'viejo');
  assert.equal(fs.readFileSync(src, 'utf8'), 'nuevo');
});

test('minor#2: moveToUnique elige otro nombre si alguien ocupó el destino a último momento', async () => {
  const dir = tmp();
  const src = path.join(dir, 'in', 'a.stl');
  fs.mkdirSync(path.dirname(src));
  fs.writeFileSync(src, 'x');
  const target = path.join(dir, 'Cat');
  let raced = false;
  const fakeFs = {
    ...fs.promises,
    link: async (a, b) => {
      if (!raced) {
        raced = true;
        fs.mkdirSync(target, { recursive: true });
        fs.writeFileSync(b, 'de otro programa');
      }
      return fs.promises.link(a, b);
    },
  };
  const dest = await moveToUnique(src, target, 'a.stl', new Set(), fakeFs);
  assert.equal(dest, path.join(target, 'a (2).stl'));
  assert.equal(fs.readFileSync(path.join(target, 'a.stl'), 'utf8'), 'de otro programa');
  assert.equal(fs.existsSync(src), false);
});
