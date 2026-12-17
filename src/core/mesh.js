const fs = require('node:fs/promises');
const path = require('node:path');
const { unzipSync, strFromU8 } = require('fflate');

const MAX_TRIANGLES = 300000;
// Tope del XML descomprimido de un 3MF (el límite de 150 MB es sobre el archivo comprimido).
const MAX_MODEL_BYTES = 256 * 1024 * 1024;

const unreadable = () => new Error('malla ilegible');

function parseBinaryStl(buf, n) {
  const pos = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50 + 12;
    for (let k = 0; k < 9; k++) pos[i * 9 + k] = buf.readFloatLE(o + k * 4);
  }
  return pos;
}

function parseAsciiStl(text) {
  const nums = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let m;
  while ((m = re.exec(text)) !== null) nums.push(+m[1], +m[2], +m[3]);
  if (nums.length === 0 || nums.length % 9 !== 0 || nums.some(Number.isNaN)) throw unreadable();
  return Float32Array.from(nums);
}

function parseStl(buf) {
  if (buf.length >= 84) {
    const n = buf.readUInt32LE(80);
    if (n > 0 && 84 + 50 * n === buf.length) return parseBinaryStl(buf, n);
  }
  const head = buf.subarray(0, 256).toString('latin1').trimStart();
  if (head.startsWith('solid')) return parseAsciiStl(buf.toString('latin1'));
  throw unreadable();
}

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
};

function meshesFromModel(xml, out) {
  const meshRe = /<(?:\w+:)?mesh\b[^>]*>([\s\S]*?)<\/(?:\w+:)?mesh>/g;
  let mm;
  while ((mm = meshRe.exec(xml)) !== null) {
    const body = mm[1];
    const verts = [];
    const vRe = /<(?:\w+:)?vertex\b[^>]*>/g;
    let v;
    while ((v = vRe.exec(body)) !== null) {
      verts.push(+attr(v[0], 'x'), +attr(v[0], 'y'), +attr(v[0], 'z'));
    }
    const tRe = /<(?:\w+:)?triangle\b[^>]*>/g;
    let t;
    while ((t = tRe.exec(body)) !== null) {
      for (const key of ['v1', 'v2', 'v3']) {
        const i = +attr(t[0], key) * 3;
        out.push(verts[i], verts[i + 1], verts[i + 2]);
      }
    }
  }
}

function parse3mfMesh(buf, { maxModelBytes = MAX_MODEL_BYTES } = {}) {
  let entries;
  let total = 0;
  let tooBig = false;
  try {
    entries = unzipSync(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), {
      filter: (f) => {
        if (!f.name.toLowerCase().endsWith('.model')) return false;
        total += f.originalSize;
        if (total > maxModelBytes) tooBig = true;
        return !tooBig;
      },
    });
  } catch {
    throw unreadable();
  }
  if (tooBig) throw new Error('malla demasiado grande');
  const out = [];
  for (const data of Object.values(entries)) meshesFromModel(strFromU8(data), out);
  if (out.length === 0 || out.some((x) => !Number.isFinite(x))) throw unreadable();
  return Float32Array.from(out);
}

function decimate(pos, max = MAX_TRIANGLES) {
  const n = pos.length / 9;
  if (n <= max) return pos;
  const step = Math.ceil(n / max);
  const keep = Math.ceil(n / step);
  const out = new Float32Array(keep * 9);
  for (let i = 0, j = 0; i < n && j < keep; i += step, j++) out.set(pos.subarray(i * 9, i * 9 + 9), j * 9);
  return out;
}

async function readMesh(filePath) {
  const buf = await fs.readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  return decimate(ext === '.3mf' ? parse3mfMesh(buf) : parseStl(buf));
}

module.exports = { MAX_TRIANGLES, MAX_MODEL_BYTES, parseStl, parse3mfMesh, decimate, readMesh };
