const fs = require('node:fs/promises');
const path = require('node:path');
const { uniqueDest, moveFile } = require('./move');

async function undoBatch(batch) {
  const reserved = new Set();
  const results = [];
  for (const r of batch.results) {
    if (r.status !== 'moved') continue;
    try {
      await fs.access(r.to);
    } catch {
      results.push({ from: r.to, to: null, category: r.category, status: 'error', reason: 'ya no está en la carpeta destino' });
      continue;
    }
    try {
      const dest = await uniqueDest(path.dirname(r.from), path.basename(r.from), reserved);
      await moveFile(r.to, dest);
      results.push({ from: r.to, to: dest, category: r.category, status: 'moved' });
    } catch (err) {
      results.push({ from: r.to, to: null, category: r.category, status: 'error', reason: err.message });
    }
  }
  return results;
}

module.exports = { undoBatch };
