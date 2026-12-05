const fs = require('node:fs/promises');
const path = require('node:path');

const ALLOWED = new Set(['.stl', '.3mf']);

function isAllowed(filePath) {
  return ALLOWED.has(path.extname(filePath).toLowerCase());
}

async function walk(dir, files, ignored, fsImpl) {
  let entries;
  try {
    entries = await fsImpl.readdir(dir, { withFileTypes: true });
  } catch {
    ignored.push({ path: dir, reason: 'no se pudo leer la carpeta' });
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, files, ignored, fsImpl);
    } else if (entry.isFile() && isAllowed(entry.name)) {
      files.push({ path: full, folderName: path.basename(dir) });
    }
  }
}

async function collectFiles(paths, fsImpl = fs) {
  const files = [];
  const ignored = [];
  for (const p of paths) {
    let stat;
    try {
      stat = await fsImpl.stat(p);
    } catch {
      ignored.push({ path: p, reason: 'no existe' });
      continue;
    }
    if (stat.isDirectory()) {
      await walk(p, files, ignored, fsImpl);
    } else if (isAllowed(p)) {
      files.push({ path: p, folderName: null });
    } else {
      ignored.push({ path: p, reason: 'tipo no permitido' });
    }
  }
  return { files, ignored };
}

module.exports = { collectFiles, isAllowed };
