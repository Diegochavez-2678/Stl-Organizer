const fs = require('node:fs/promises');
const path = require('node:path');
const { uniqueDest, moveFile } = require('./move');
const { friendlyError } = require('./errors');

const GONE = 'ya no está en la carpeta destino';

async function undoBatch(batch) {
  const reserved = new Set();
  const results = [];
  for (const r of batch.results) {
    if (r.status !== 'moved') continue;
    try {
      await fs.access(r.to);
    } catch {
      results.push({ from: r.to, to: null, category: r.category, status: 'error', reason: GONE });
      continue;
    }
    try {
      const dest = await uniqueDest(path.dirname(r.from), path.basename(r.from), reserved);
      await moveFile(r.to, dest);
      results.push({ from: r.to, to: dest, category: r.category, status: 'moved' });
    } catch (err) {
      results.push({ from: r.to, to: null, category: r.category, status: 'error', reason: friendlyError(err) });
    }
  }
  return results;
}

// Lo que no se pudo regresar (salvo lo que ya desapareció) queda como lote pendiente.
function remainingAfterUndo(batch, undoResults) {
  const retry = new Set(
    undoResults.filter((r) => r.status === 'error' && r.reason !== GONE).map((r) => r.from.toLowerCase()),
  );
  const results = batch.results.filter((r) => r.status === 'moved' && retry.has(r.to.toLowerCase()));
  return results.length ? { ...batch, results } : null;
}

module.exports = { undoBatch, remainingAfterUndo };
