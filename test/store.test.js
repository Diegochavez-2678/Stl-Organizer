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

test('sin archivo de configuración usa los valores por defecto', async () => {
  assert.deepEqual(await loadConfig(tmpFile('config.json')), { baseDir: null, rules: DEFAULT_RULES });
});

test('con JSON corrupto usa los valores por defecto', async () => {
  const f = tmpFile('config.json');
  fs.writeFileSync(f, '{no es json');
  assert.deepEqual(await loadConfig(f), { baseDir: null, rules: DEFAULT_RULES });
});

test('guardar y cargar devuelve lo mismo', async () => {
  const f = tmpFile('config.json');
  const cfg = { baseDir: 'D:\Modelos', rules: [{ name: 'X', keywords: ['y'] }] };
  await saveConfig(f, cfg);
  assert.deepEqual(await loadConfig(f), cfg);
  assert.equal(fs.existsSync(f + '.tmp'), false);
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
