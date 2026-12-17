const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { unzipSync } = require('fflate');

// Solo imágenes que son vistas previas reales; pick_N.png y similares son mapas internos.
const THUMB_CANDIDATES = [
  'Metadata/plate_1.png',
  'Metadata/thumbnail.png',
  'Metadata/top_1.png',
  'Auxiliaries/.thumbnails/thumbnail_middle.png',
];
const MAX_RENDER_BYTES = 150 * 1024 * 1024;

const wanted = new Set(THUMB_CANDIDATES.map((n) => n.toLowerCase()));

async function readEmbeddedThumbnail(filePath) {
  try {
    const buf = await fs.readFile(filePath);
    const entries = unzipSync(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), {
      filter: (f) => wanted.has(f.name.toLowerCase()),
    });
    const byName = new Map(Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]));
    for (const name of THUMB_CANDIDATES) {
      const data = byName.get(name.toLowerCase());
      if (data && data.length) return Buffer.from(data);
    }
    return null;
  } catch {
    return null;
  }
}

function cacheKey(filePath, size, mtimeMs) {
  return crypto.createHash('sha1').update(`${filePath.toLowerCase()}|${size}|${mtimeMs}`).digest('hex');
}

function cachePath(dir, key) {
  return path.join(dir, `${key}.png`);
}

module.exports = { THUMB_CANDIDATES, MAX_RENDER_BYTES, readEmbeddedThumbnail, cacheKey, cachePath };
