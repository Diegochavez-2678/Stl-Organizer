const fs = require('node:fs');
const path = require('node:path');
const { isAllowed } = require('./scan');
const { filterFiles } = require('./filter');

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

function summarize(files) {
  const counts = new Map();
  for (const f of files) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  return [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'es'));
}

module.exports = { NO_CATEGORY, scanLibrary, summarize, filterFiles };
