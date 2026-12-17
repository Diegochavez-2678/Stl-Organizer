const fs = require('node:fs/promises');
const path = require('node:path');
const { moveToUnique } = require('./move');
const { friendlyError } = require('./errors');

const GONE = 'ya no está en la carpeta destino';

async function undoBatch(batch) {
  const reserved = new Set();
  const results = [];
  // En orden inverso: así un archivo que llegó a un lugar del que salió otro libera el nombre primero.
  const moved = batch.results.filter((r) => r.status === 'moved').reverse();
  for (const r of moved) {
    try {
      await fs.access(r.to);
    } catch {
      results.push({ from: r.to, to: null, category: r.category, status: 'error', reason: GONE });
      continue;
    }
    try {
      const dest = await moveToUnique(r.to, path.dirname(r.from), path.basename(r.from), reserved);
      const renamed = dest.toLowerCase() !== r.from.toLowerCase();
      results.push({ from: r.to, to: dest, category: r.category, status: 'moved', renamed });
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

// Si un archivo del lote se movió a mano ("Mover a…"), el Deshacer del lote debe seguirlo
// y no llevarse otro archivo que luego ocupe su ruta vieja. Devuelve el mismo lote si no cambia.
function retargetBatch(batch, from, to) {
  if (!batch?.results) return batch;
  const key = from.toLowerCase();
  if (!batch.results.some((r) => r.status === 'moved' && r.to?.toLowerCase() === key)) return batch;
  return {
    ...batch,
    results: batch.results.map((r) => (r.status === 'moved' && r.to?.toLowerCase() === key ? { ...r, to } : r)),
  };
}

module.exports = { undoBatch, remainingAfterUndo, retargetBatch };
