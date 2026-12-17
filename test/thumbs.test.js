const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipSync } = require('fflate');
const { THUMB_CANDIDATES, MAX_RENDER_BYTES, readEmbeddedThumbnail, cacheKey, cachePath } = require('../src/core/thumbs');

function make3mf(entries) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'th-'));
  const file = path.join(dir, 'm.3mf');
  const files = Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, Buffer.from(v)]));
  fs.writeFileSync(file, Buffer.from(zipSync(files)));
  return file;
}

test('candidatos y límite según el diseño', () => {
  assert.deepEqual(THUMB_CANDIDATES, ['Metadata/plate_1.png', 'Metadata/thumbnail.png', 'Metadata/top_1.png', 'Auxiliaries/.thumbnails/thumbnail_middle.png']);
  assert.equal(MAX_RENDER_BYTES, 150 * 1024 * 1024);
});

test('prefiere plate_1 e ignora los mapas pick', async () => {
  const f = make3mf({ 'Metadata/pick_1.png': 'PICK', 'Metadata/plate_1.png': 'PLATE', '3D/3dmodel.model': '<model/>' });
  assert.equal((await readEmbeddedThumbnail(f)).toString(), 'PLATE');
});

test('solo con mapas pick no hay miniatura propia', async () => {
  assert.equal(await readEmbeddedThumbnail(make3mf({ 'Metadata/pick_1.png': 'PICK' })), null);
});

test('los nombres se comparan sin mayúsculas', async () => {
  assert.equal((await readEmbeddedThumbnail(make3mf({ 'metadata/Thumbnail.png': 'T' }))).toString(), 'T');
});

test('archivo que no es ZIP da null', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'th-')), 'x.3mf');
  fs.writeFileSync(f, 'no es zip');
  assert.equal(await readEmbeddedThumbnail(f), null);
});

test('cacheKey cambia con la fecha y no con mayúsculas de la ruta', () => {
  const a = cacheKey('C:\\M\\a.stl', 10, 1000);
  assert.match(a, /^[0-9a-f]{40}$/);
  assert.equal(cacheKey('c:\\m\\A.STL', 10, 1000), a);
  assert.notEqual(cacheKey('C:\\M\\a.stl', 10, 1001), a);
  assert.notEqual(cacheKey('C:\\M\\a.stl', 11, 1000), a);
  assert.equal(cachePath('D:\\cache', a), path.join('D:\\cache', `${a}.png`));
});
