const path = require('node:path');
const crypto = require('node:crypto');
const { collectFiles } = require('./scan');
const { classify, UNCATEGORIZED } = require('./match');
const { uniqueDest, moveFile } = require('./move');

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

async function organize(paths, { baseDir, rules, onProgress = () => {}, concurrency = 8 }) {
  const { files, ignored } = await collectFiles(paths);
  const results = ignored.map((i) => ({
    from: i.path,
    to: null,
    category: null,
    status: 'ignored',
    reason: i.reason,
  }));
  const reserved = new Set();
  const total = files.length;
  let done = 0;
  let next = 0;

  async function handle(file) {
    const category = classify(path.basename(file.path), file.folderName, rules) ?? UNCATEGORIZED;
    const targetDir = path.join(baseDir, category);
    if (samePath(path.dirname(file.path), targetDir)) {
      return { from: file.path, to: file.path, category, status: 'skipped' };
    }
    try {
      const dest = await uniqueDest(targetDir, path.basename(file.path), reserved);
      await moveFile(file.path, dest);
      return { from: file.path, to: dest, category, status: 'moved' };
    } catch (err) {
      return { from: file.path, to: null, category, status: 'error', reason: err.message };
    }
  }

  async function worker() {
    while (next < total) {
      const file = files[next++];
      results.push(await handle(file));
      done++;
      onProgress(done, total);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return { id: crypto.randomUUID(), date: new Date().toISOString(), results };
}

module.exports = { organize };
