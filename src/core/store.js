const fs = require('node:fs/promises');
const { UNCATEGORIZED } = require('./match');

const DEFAULT_RULES = [
  { name: 'Caricaturas', keywords: ['snoopy'] },
  { name: 'Deporte', keywords: ['voleiball', 'volleyball'] },
  { name: 'Clikers', keywords: ['swich', 'cliker', 'switch', 'clicker'] },
  { name: 'Llaveros', keywords: ['llavero', 'keychain'] },
  { name: 'Personalizados', keywords: ['personalizado'] },
];

const clone = (v) => JSON.parse(JSON.stringify(v));

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
}

async function writeJson(file, value) {
  const tmp = file + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

function isValidRules(rules) {
  return Array.isArray(rules) && rules.every(
    (r) => r && typeof r.name === 'string' && Array.isArray(r.keywords) && r.keywords.every((k) => typeof k === 'string'),
  );
}

async function loadConfig(file) {
  const data = await readJson(file);
  if (!data || typeof data !== 'object') return { baseDir: null, rules: clone(DEFAULT_RULES) };
  return {
    baseDir: typeof data.baseDir === 'string' ? data.baseDir : null,
    rules: isValidRules(data.rules) ? data.rules : clone(DEFAULT_RULES),
  };
}

async function saveConfig(file, cfg) {
  await writeJson(file, { baseDir: cfg.baseDir, rules: cfg.rules });
}

async function loadLastBatch(file) {
  const data = await readJson(file);
  return data && Array.isArray(data.results) ? data : null;
}

async function saveLastBatch(file, batch) {
  if (batch === null) {
    await fs.rm(file, { force: true });
    return;
  }
  await writeJson(file, batch);
}

function sanitizeRules(rules) {
  const seen = new Set();
  return rules.map((r) => {
    const name = String(r.name ?? '').trim();
    if (!name) throw new Error('Cada categoría necesita un nombre.');
    if (/[<>:"/\\|?*\u0000-\u001f]/.test(name) || name.endsWith('.')) {
      throw new Error(`"${name}" no puede llevar < > : " / \\ | ? * ni terminar en punto.`);
    }
    const key = name.toLowerCase();
    if (key === UNCATEGORIZED.toLowerCase()) throw new Error(`"${UNCATEGORIZED}" es un nombre reservado.`);
    if (seen.has(key)) throw new Error(`La categoría "${name}" está repetida.`);
    seen.add(key);
    const keywords = (r.keywords ?? []).map((k) => String(k).trim()).filter(Boolean);
    return { name, keywords };
  });
}

module.exports = { sanitizeRules, DEFAULT_RULES, loadConfig, saveConfig, loadLastBatch, saveLastBatch };
