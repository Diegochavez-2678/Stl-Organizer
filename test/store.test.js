const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_RULES, loadConfig, saveConfig, loadLastBatch, saveLastBatch } = require('../src/core/store');

const tmpFile = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'store-')), name);

test('las reglas por defecto son las del diseño, en orden', () => {
  assert.deepEqual(DEFAULT_RULES, [
    { name: 'Caricaturas', keywords: ['snoopy'] },
    { name: 'Deporte', keywords: ['voleiball', 'volleyball'] },
    { name: 'Clikers', keywords: ['swich', 'cliker', 'switch', 'clicker'] },
    { name: 'Llaveros', keywords: ['llavero', 'keychain'] },
    { name: 'Personalizados', keywords: ['personalizado'] },
  ]);
});

const DEFAULTS = { baseDir: null, rules: DEFAULT_RULES, slicerPaths: {}, preferredSlicer: null, lastSection: 'inicio' };

test('sin archivo de configuración usa los valores por defecto', async () => {
  assert.deepEqual(await loadConfig(tmpFile('config.json')), DEFAULTS);
});

test('con JSON corrupto usa los valores por defecto', async () => {
  const f = tmpFile('config.json');
  fs.writeFileSync(f, '{no es json');
  assert.deepEqual(await loadConfig(f), DEFAULTS);
});

test('guardar y cargar devuelve lo mismo', async () => {
  const f = tmpFile('config.json');
  const cfg = {
    baseDir: 'D:\\Modelos',
    rules: [{ name: 'X', keywords: ['y'] }],
    slicerPaths: { orca: 'D:\\Orca\\orca-slicer.exe' },
    preferredSlicer: 'orca',
    lastSection: 'explorar',
  };
  await saveConfig(f, cfg);
  assert.deepEqual(await loadConfig(f), cfg);
  assert.equal(fs.existsSync(f + '.tmp'), false);
});

test('v2: valores de tipo inválido vuelven a su default sin perder el resto', async () => {
  const f = tmpFile('config.json');
  fs.writeFileSync(f, JSON.stringify({ baseDir: 'D:\\M', lastSection: 'otra', slicerPaths: 5, preferredSlicer: 7 }));
  assert.deepEqual(await loadConfig(f), { ...DEFAULTS, baseDir: 'D:\\M' });
});

test('v2: slicerPaths solo conserva rutas de texto', async () => {
  const f = tmpFile('config.json');
  fs.writeFileSync(f, JSON.stringify({ slicerPaths: { bambu: 'C:\\b.exe', orca: 3 } }));
  assert.deepEqual((await loadConfig(f)).slicerPaths, { bambu: 'C:\\b.exe' });
});

test('el último lote se guarda, se carga y se borra', async () => {
  const f = tmpFile('last-batch.json');
  assert.equal(await loadLastBatch(f), null);
  const batch = { id: '1', date: '2026-12-05T00:00:00.000Z', results: [] };
  await saveLastBatch(f, batch);
  assert.deepEqual(await loadLastBatch(f), batch);
  await saveLastBatch(f, null);
  assert.equal(await loadLastBatch(f), null);
});

const { sanitizeRules } = require('../src/core/store');

test('sanitizeRules recorta espacios y quita palabras vacías', () => {
  assert.deepEqual(sanitizeRules([{ name: ' Deporte ', keywords: [' voleiball ', '', '  '] }]), [
    { name: 'Deporte', keywords: ['voleiball'] },
  ]);
});

test('sanitizeRules rechaza nombres vacíos', () => {
  assert.throws(() => sanitizeRules([{ name: '  ', keywords: ['a'] }]), /nombre/);
});

test('sanitizeRules rechaza caracteres no válidos para carpetas', () => {
  assert.throws(() => sanitizeRules([{ name: 'A/B', keywords: ['a'] }]), /no puede llevar/);
  assert.throws(() => sanitizeRules([{ name: 'Cosa?', keywords: ['a'] }]), /no puede llevar/);
  assert.throws(() => sanitizeRules([{ name: 'Fin.', keywords: ['a'] }]), /no puede llevar/);
});

test('sanitizeRules rechaza nombres repetidos sin importar mayúsculas', () => {
  assert.throws(
    () => sanitizeRules([{ name: 'Deporte', keywords: ['a'] }, { name: 'deporte', keywords: ['b'] }]),
    /repetid/,
  );
});

test('sanitizeRules rechaza usar Sin clasificar como categoría', () => {
  assert.throws(() => sanitizeRules([{ name: 'sin clasificar', keywords: ['a'] }]), /reservad/);
});

test('sanitizeRules rechaza la barra invertida', () => {
  assert.throws(() => sanitizeRules([{ name: 'A\\B', keywords: ['a'] }]), /no puede llevar/);
});

test('sanitizeRules acepta guiones y espacios', () => {
  assert.deepEqual(sanitizeRules([{ name: 'Sci-Fi Naves', keywords: ['nave'] }]), [{ name: 'Sci-Fi Naves', keywords: ['nave'] }]);
});

test('minor#3: sanitizeRules rechaza nombres reservados de Windows', () => {
  for (const n of ['CON', 'nul', 'Com1', 'LPT9', 'aux', 'PRN']) {
    assert.throws(() => sanitizeRules([{ name: n, keywords: ['a'] }]), /reservado/, n);
  }
  assert.deepEqual(sanitizeRules([{ name: 'Consolas', keywords: [] }]), [{ name: 'Consolas', keywords: [] }]);
});

test('minor#4: guardados simultáneos no chocan', async () => {
  const f = tmpFile('config.json');
  await Promise.all(Array.from({ length: 20 }, (_, i) => saveConfig(f, { baseDir: null, rules: [{ name: `R${i}`, keywords: [] }] })));
  const cfg = await loadConfig(f);
  assert.equal(cfg.rules.length, 1);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['config.json']);
});

test('validateFolderName recorta y permite Sin clasificar', () => {
  const { validateFolderName } = require('../src/core/store');
  assert.equal(validateFolderName(' Naves '), 'Naves');
  assert.equal(validateFolderName('Sin clasificar'), 'Sin clasificar');
  assert.throws(() => validateFolderName('LPT1'), /reservado de Windows/);
  assert.throws(() => validateFolderName('a:b'), /no puede llevar/);
  assert.throws(() => validateFolderName(''), /nombre/);
});

test('categoryAfterMove avisa si no se pudo guardar la categoría, sin deshacer el movimiento', async () => {
  const { categoryAfterMove } = require('../src/core/store');
  const ok = await categoryAfterMove(async (mutate) => mutate({ rules: [{ name: 'A', keywords: [] }] }), 'Nueva');
  assert.deepEqual(ok, { category: 'Nueva' });
  const same = await categoryAfterMove(async (mutate) => mutate({ rules: [{ name: 'nueva', keywords: [] }] }), 'Nueva');
  assert.deepEqual(same, {});
  const fail = await categoryAfterMove(async () => { throw Object.assign(new Error('x'), { code: 'EBUSY' }); }, 'Nueva');
  assert.deepEqual(fail, { categoryError: true });
});
