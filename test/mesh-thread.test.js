const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipSync, strToU8 } = require('fflate');
const { readMeshOffThread } = require('../src/core/mesh-thread');
const { parse3mfMesh } = require('../src/core/mesh');

function big3mf(tris) {
  const v = [];
  const t = [];
  for (let i = 0; i < tris; i++) {
    v.push(`<vertex x="${i}" y="${i % 97}" z="${i % 13}"/>`);
    t.push(`<triangle v1="${i}" v2="${(i + 1) % tris}" v3="${(i + 2) % tris}"/>`);
  }
  const xml = `<model><resources><object id="1"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object></resources></model>`;
  return Buffer.from(zipSync({ '3D/3dmodel.model': strToU8(xml) }));
}

test('leer una malla grande no bloquea el hilo principal', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mt-')), 'big.3mf');
  fs.writeFileSync(file, big3mf(250000));
  let maxGap = 0;
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    maxGap = Math.max(maxGap, now - last);
    last = now;
  }, 10);
  const pos = await readMeshOffThread(file);
  await new Promise((r) => setTimeout(r, 30)); // deja correr el reloj para medir un bloqueo previo
  clearInterval(timer);
  assert.equal(pos.length, 250000 * 9);
  assert.ok(pos instanceof Float32Array);
  assert.ok(maxGap < 100, `el hilo principal se bloqueó ${maxGap} ms`);
});

test('errores del hilo llegan como "malla ilegible"', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mt-')), 'roto.stl');
  fs.writeFileSync(file, 'basura');
  await assert.rejects(readMeshOffThread(file), /malla ilegible/);
});

test('3MF que descomprimido supera el límite se rechaza sin leerlo', () => {
  const zip = Buffer.from(zipSync({ '3D/3dmodel.model': strToU8('<model>' + ' '.repeat(5000) + '</model>') }));
  assert.throws(() => parse3mfMesh(zip, { maxModelBytes: 1000 }), /malla demasiado grande/);
});
