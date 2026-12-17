const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { zipSync, strToU8 } = require('fflate');
const { MAX_TRIANGLES, parseStl, parse3mfMesh, decimate, readMesh } = require('../src/core/mesh');

// Cubo unitario: 8 vértices, 12 triángulos.
const V = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const T = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]];

function binaryStl(tris = T) {
  const buf = Buffer.alloc(84 + 50 * tris.length);
  buf.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => {
    const o = 84 + i * 50;
    t.forEach((vi, k) => V[vi].forEach((c, j) => buf.writeFloatLE(c, o + 12 + k * 12 + j * 4)));
  });
  return buf;
}

function asciiStl() {
  const facets = T.map((t) => `facet normal 0 0 0\n outer loop\n${t.map((vi) => `  vertex ${V[vi].join(' ')}`).join('\n')}\n endloop\nendfacet`);
  return Buffer.from(`solid cubo\n${facets.join('\n')}\nendsolid cubo\n`);
}

function modelXml() {
  return `<?xml version="1.0"?><model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1"><mesh><vertices>${
    V.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')
  }</vertices><triangles>${T.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object></resources></model>`;
}

const threemf = (entries) => Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, strToU8(v)]))));

test('STL binario: 12 triángulos = 108 números', () => {
  const pos = parseStl(binaryStl());
  assert.ok(pos instanceof Float32Array);
  assert.equal(pos.length, 108);
  assert.deepEqual(Array.from(pos.slice(0, 9)), [0, 0, 0, 1, 1, 0, 1, 0, 0]);
});

test('STL ASCII da lo mismo que el binario', () => {
  assert.deepEqual(Array.from(parseStl(asciiStl())), Array.from(parseStl(binaryStl())));
});

test('3MF: lee la malla del modelo principal', () => {
  const pos = parse3mfMesh(threemf({ '3D/3dmodel.model': modelXml() }));
  assert.equal(pos.length, 108);
});

test('3MF: lee mallas en 3D/Objects (formato Bambu/Orca)', () => {
  const pos = parse3mfMesh(threemf({
    '3D/3dmodel.model': '<model><resources><object id="2"><components><component objectid="1" p:path="/3D/Objects/obj_1.model"/></components></object></resources></model>',
    '3D/Objects/obj_1.model': modelXml(),
  }));
  assert.equal(pos.length, 108);
});

test('datos corruptos dan "malla ilegible"', () => {
  assert.throws(() => parseStl(Buffer.from('0123456789')), /malla ilegible/);
  assert.throws(() => parseStl(binaryStl().subarray(0, 150)), /malla ilegible/);
  assert.throws(() => parse3mfMesh(threemf({ '3D/3dmodel.model': '<model></model>' })), /malla ilegible/);
  assert.throws(() => parse3mfMesh(Buffer.from('no es zip')), /malla ilegible/);
});

test('decimate limita la cantidad de triángulos', () => {
  const pos = new Float32Array(1000 * 9).map((_, i) => i);
  const out = decimate(pos, 100);
  assert.equal(out.length, 900);
  assert.deepEqual(Array.from(out.slice(9, 18)), Array.from(pos.slice(90, 99)));
  assert.equal(decimate(pos, 5000), pos);
  assert.equal(MAX_TRIANGLES, 300000);
});

test('readMesh elige por extensión', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mesh-'));
  fs.writeFileSync(path.join(dir, 'a.STL'), binaryStl());
  fs.writeFileSync(path.join(dir, 'b.3mf'), threemf({ '3D/3dmodel.model': modelXml() }));
  assert.equal((await readMesh(path.join(dir, 'a.STL'))).length, 108);
  assert.equal((await readMesh(path.join(dir, 'b.3mf'))).length, 108);
});
