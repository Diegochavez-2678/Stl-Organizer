const path = require('node:path');
const crypto = require('node:crypto');
const { collectFiles } = require('./scan');
const { classify, UNCATEGORIZED } = require('./match');
const { uniqueDest, moveFile } = require('./move');
const { friendlyError } = require('./errors');

const CHECKPOINT_EVERY = 50;

// Si el archivo ya vive dentro de la carpeta base, devuelve la carpeta de primer nivel
// donde está (ej. 'Caricaturas'), o '' si está suelto en la raíz. null si está fuera.
function topFolderInBase(file, baseDir) {
  const rel = path.relative(baseDir, file);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const parts = rel.split(path.sep);
  return parts.length >= 2 ? parts[0] : '';
}

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

async function organize(paths, { baseDir, rules, onProgress = () => {}, onCheckpoint = () => {}, concurrency = 8 }) {
  const batch = { id: crypto.randomUUID(), date: new Date().toISOString(), results: [] };
  const { files, ignored } = await collectFiles(paths);
  const results = batch.results;
  results.push(...ignored.map((i) => ({
    from: i.path,
    to: null,
    category: null,
    status: 'ignored',
    reason: i.reason,
  })));
  const reserved = new Set();
  const total = files.length;
  let done = 0;
  let next = 0;

  async function handle(file) {
    const category = classify(path.basename(file.path), file.folderName, rules) ?? UNCATEGORIZED;
    const targetDir = path.join(baseDir, category);
    const top = topFolderInBase(file.path, baseDir);
    const inUncategorized = top !== null && top.toLowerCase() === UNCATEGORIZED.toLowerCase();
    // Dentro de la carpeta base solo se reacomoda lo que está en "Sin clasificar" y ahora
    // coincide con una regla; lo acomodado a mano (y sus subcarpetas) no se toca.
    const keep = samePath(path.dirname(file.path), targetDir)
      || (top !== null && top !== '' && !inUncategorized)
      || (inUncategorized && category === UNCATEGORIZED);
    if (keep) {
      return { from: file.path, to: file.path, category: top || category, status: 'skipped' };
    }
    try {
      const dest = await uniqueDest(targetDir, path.basename(file.path), reserved);
      await moveFile(file.path, dest);
      return { from: file.path, to: dest, category, status: 'moved' };
    } catch (err) {
      return { from: file.path, to: null, category, status: 'error', reason: friendlyError(err) };
    }
  }

  async function worker() {
    while (next < total) {
      const file = files[next++];
      results.push(await handle(file));
      done++;
      onProgress(done, total);
      if (done % CHECKPOINT_EVERY === 0) onCheckpoint(batch);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  onCheckpoint(batch);
  return batch;
}

module.exports = { organize };
