const fs = require('node:fs/promises');
const { writeJsonQueued } = require('./store');

const HISTORY_LIMIT = 500;

async function loadHistory(file) {
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(data) ? data.filter((e) => e && typeof e.path === 'string') : [];
  } catch {
    return [];
  }
}

async function recordMoves(file, results, date) {
  const added = results.filter((r) => r.status === 'moved' && r.to).map((r) => ({ path: r.to, date }));
  if (added.length === 0) return;
  const history = await loadHistory(file);
  await writeJsonQueued(file, [...added.reverse(), ...history].slice(0, HISTORY_LIMIT));
}

async function forgetPaths(file, paths) {
  const drop = new Set(paths.map((p) => p.toLowerCase()));
  const history = await loadHistory(file);
  const kept = history.filter((e) => !drop.has(e.path.toLowerCase()));
  if (kept.length !== history.length) await writeJsonQueued(file, kept);
}

// Un archivo movido a mano conserva su lugar en "Agregados recientemente".
async function renamePath(file, from, to) {
  const key = from.toLowerCase();
  const history = await loadHistory(file);
  let changed = false;
  const next = history.map((e) => {
    if (e.path.toLowerCase() !== key) return e;
    changed = true;
    return { ...e, path: to };
  });
  if (changed) await writeJsonQueued(file, next);
}

function recentFiles(history, files, n = 10) {
  const byPath = new Map(files.map((f) => [f.path.toLowerCase(), f]));
  const out = [];
  for (const e of history) {
    const f = byPath.get(e.path.toLowerCase());
    if (f) out.push({ ...f, addedAt: e.date });
    if (out.length >= n) break;
  }
  return out;
}

module.exports = { HISTORY_LIMIT, loadHistory, recordMoves, forgetPaths, renamePath, recentFiles };
