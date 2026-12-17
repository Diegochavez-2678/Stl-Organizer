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

// Las escrituras a un mismo archivo van en fila: en Windows dos rename simultáneos al
// mismo destino fallan con EPERM.
const queues = new Map();

function enqueue(file, run) {
  const next = (queues.get(file) ?? Promise.resolve()).then(run, run);
  queues.set(file, next.catch(() => {}));
  return next;
}

function writeJson(file, value) {
  const data = JSON.stringify(value, null, 2);
  return enqueue(file, async () => {
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    try {
      await fs.writeFile(tmp, data, 'utf8');
      await fs.rename(tmp, file);
    } catch (err) {
      await fs.rm(tmp, { force: true });
      throw err;
    }
  });
}

function isValidRules(rules) {
  return Array.isArray(rules) && rules.every(
    (r) => r && typeof r.name === 'string' && Array.isArray(r.keywords) && r.keywords.every((k) => typeof k === 'string'),
  );
}

const SECTIONS = ['inicio', 'ordenar', 'explorar'];

function cleanSlicerPaths(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'string' && v));
}

async function loadConfig(file) {
  const data = await readJson(file);
  const d = data && typeof data === 'object' ? data : {};
  return {
    baseDir: typeof d.baseDir === 'string' ? d.baseDir : null,
    rules: isValidRules(d.rules) ? d.rules : clone(DEFAULT_RULES),
    slicerPaths: cleanSlicerPaths(d.slicerPaths),
    preferredSlicer: typeof d.preferredSlicer === 'string' ? d.preferredSlicer : null,
    lastSection: SECTIONS.includes(d.lastSection) ? d.lastSection : 'inicio',
  };
}

async function saveConfig(file, cfg) {
  await writeJson(file, {
    baseDir: cfg.baseDir,
    rules: cfg.rules,
    slicerPaths: cleanSlicerPaths(cfg.slicerPaths),
    preferredSlicer: cfg.preferredSlicer ?? null,
    lastSection: SECTIONS.includes(cfg.lastSection) ? cfg.lastSection : 'inicio',
  });
}

async function loadLastBatch(file) {
  const data = await readJson(file);
  return data && Array.isArray(data.results) ? data : null;
}

async function saveLastBatch(file, batch) {
  if (batch === null) {
    await enqueue(file, () => fs.rm(file, { force: true }));
    return;
  }
  await writeJson(file, batch);
}

// Reglas de Windows para un nombre de carpeta. Devuelve el nombre recortado o lanza un error en español.
const MAX_FOLDER_NAME = 100;

function validateFolderName(raw) {
  const name = String(raw ?? '').trim();
  if (!name) throw new Error('La carpeta necesita un nombre.');
  if (name.length > MAX_FOLDER_NAME) throw new Error(`El nombre es demasiado largo (máximo ${MAX_FOLDER_NAME} letras).`);
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name) || name.endsWith('.')) {
    throw new Error(`"${name}" no puede llevar < > : " / \\ | ? * ni terminar en punto.`);
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) {
    throw new Error(`"${name}" es un nombre reservado de Windows.`);
  }
  return name;
}

function sanitizeRules(rules) {
  const seen = new Set();
  return rules.map((r) => {
    const raw = String(r.name ?? '').trim();
    if (!raw) throw new Error('Cada categoría necesita un nombre.');
    const name = validateFolderName(raw);
    const key = name.toLowerCase();
    if (key === UNCATEGORIZED.toLowerCase()) throw new Error(`"${UNCATEGORIZED}" es un nombre reservado.`);
    if (seen.has(key)) throw new Error(`La categoría "${name}" está repetida.`);
    seen.add(key);
    const keywords = (r.keywords ?? []).map((k) => String(k).trim()).filter(Boolean);
    return { name, keywords };
  });
}

// Agrega una categoría vacía al final (la carpeta nueva de "Mover a…"), sin duplicar.
function withCategory(rules, name) {
  const list = rules ?? [];
  const key = String(name).trim().toLowerCase();
  if (!key || key === UNCATEGORIZED.toLowerCase() || list.some((r) => r.name.toLowerCase() === key)) return rules ?? list;
  return [...list, { name: String(name).trim(), keywords: [] }];
}

// Tras "Crear y mover": agrega la categoría. Si falla no se deshace el movimiento; solo se avisa.
async function categoryAfterMove(updateConfig, folder) {
  try {
    let added = false;
    await updateConfig((cfg) => {
      const next = withCategory(cfg.rules, folder);
      added = next !== cfg.rules;
      cfg.rules = next;
      return cfg.rules;
    });
    return added ? { category: folder } : {};
  } catch {
    return { categoryError: true };
  }
}

module.exports = { categoryAfterMove, withCategory, writeJsonQueued: writeJson, validateFolderName, sanitizeRules, DEFAULT_RULES, loadConfig, saveConfig, loadLastBatch, saveLastBatch };
