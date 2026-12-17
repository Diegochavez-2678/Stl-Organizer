const fs = require('node:fs');
const path = require('node:path');
const { isAllowed } = require('./scan');
const { filterFiles, summarize } = require('./filter');

const NO_CATEGORY = 'Sin categoría';

async function scanLibrary(baseDir, fsImpl = fs.promises) {
  const files = [];
  const unreadable = [];

  async function walk(dir) {
    let entries;
    try {
      entries = await fsImpl.readdir(dir, { withFileTypes: true });
    } catch {
      unreadable.push(dir);
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && isAllowed(entry.name)) {
        let stat;
        try {
          stat = await fsImpl.stat(full);
        } catch {
          continue;
        }
        const parts = path.relative(baseDir, full).split(path.sep);
        const inCategory = parts.length >= 2;
        files.push({
          path: full,
          name: entry.name,
          ext: path.extname(entry.name).slice(1).toLowerCase(),
          size: stat.size,
          mtimeMs: stat.mtimeMs,
          category: inCategory ? parts[0] : NO_CATEGORY,
          subfolder: parts.length > 2 ? parts.slice(1, -1).join(path.sep) : null,
        });
      }
    }
  }

  await walk(baseDir);
  return { files, unreadable };
}

// Carpetas de primer nivel de la base (posibles destinos de "Mover a…").
async function listFolders(baseDir, fsImpl = fs.promises) {
  const entries = await fsImpl.readdir(baseDir, { withFileTypes: true });
  return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort((a, b) => a.localeCompare(b, 'es'));
}

// Destinos de "Mover a…": las carpetas que existen más las categorías que aún no tienen carpeta
// (se crea al mover). Sin repetir por mayúsculas: gana el nombre de la carpeta real.
async function listMoveTargets(baseDir, rules, fsImpl = fs.promises) {
  const folders = await listFolders(baseDir, fsImpl);
  const seen = new Set(folders.map((n) => n.toLowerCase()));
  const missing = (rules ?? []).map((r) => String(r?.name ?? '').trim()).filter((n) => n && !seen.has(n.toLowerCase()));
  return [...folders, ...missing].sort((a, b) => a.localeCompare(b, 'es'));
}

module.exports = { NO_CATEGORY, scanLibrary, summarize, filterFiles, listFolders, listMoveTargets };
