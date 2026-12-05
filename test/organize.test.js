const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { organize } = require('../src/core/organize');

const rules = [
  { name: 'Caricaturas', keywords: ['snoopy'] },
  { name: 'Deporte', keywords: ['voleiball'] },
  { name: 'Llaveros', keywords: ['llavero'] },
];

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'org-'));
  const inbox = path.join(root, 'descargas');
  const baseDir = path.join(root, 'Modelos');
  fs.mkdirSync(inbox);
  fs.mkdirSync(baseDir);
  const put = (rel, content = 'x') => {
    const p = path.join(inbox, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
    return p;
  };
  return { inbox, baseDir, put };
}

const byFrom = (batch) => Object.fromEntries(batch.results.map((r) => [path.basename(r.from), r]));

test('acomoda por categoría, sin clasificar e ignora otros tipos', async () => {
  const { baseDir, put } = setup();
  const paths = [put('snoopy.stl'), put('voleiball.3MF'), put('pieza.stl'), put('nota.txt')];
  const batch = await organize(paths, { baseDir, rules });
  const r = byFrom(batch);
  assert.equal(r['snoopy.stl'].to, path.join(baseDir, 'Caricaturas', 'snoopy.stl'));
  assert.equal(r['voleiball.3MF'].to, path.join(baseDir, 'Deporte', 'voleiball.3MF'));
  assert.equal(r['pieza.stl'].to, path.join(baseDir, 'Sin clasificar', 'pieza.stl'));
  assert.equal(r['nota.txt'].status, 'ignored');
  assert.equal(r['nota.txt'].reason, 'tipo no permitido');
  assert.ok(fs.existsSync(path.join(baseDir, 'Caricaturas', 'snoopy.stl')));
  assert.ok(fs.existsSync(paths[3]));
  assert.ok(typeof batch.id === 'string' && batch.id.length > 0);
  assert.ok(!Number.isNaN(Date.parse(batch.date)));
});

test('dos archivos iguales en el mismo lote no se pisan', async () => {
  const { baseDir, put } = setup();
  const paths = [put('a/snoopy.stl', 'uno'), put('b/snoopy.stl', 'dos')];
  const batch = await organize(paths, { baseDir, rules });
  assert.ok(batch.results.every((r) => r.status === 'moved'));
  const dir = path.join(baseDir, 'Caricaturas');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['snoopy (2).stl', 'snoopy.stl']);
  const contents = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).sort();
  assert.deepEqual(contents, ['dos', 'uno']);
});

test('soltar la carpeta base deja lo ya acomodado y reubica lo nuevo', async () => {
  const { baseDir } = setup();
  fs.mkdirSync(path.join(baseDir, 'Caricaturas'));
  fs.mkdirSync(path.join(baseDir, 'Sin clasificar'));
  fs.writeFileSync(path.join(baseDir, 'Caricaturas', 'snoopy.stl'), 'x');
  fs.writeFileSync(path.join(baseDir, 'Sin clasificar', 'llavero.stl'), 'x');
  const batch = await organize([baseDir], { baseDir, rules });
  const r = byFrom(batch);
  assert.equal(r['snoopy.stl'].status, 'skipped');
  assert.equal(r['llavero.stl'].status, 'moved');
  assert.ok(fs.existsSync(path.join(baseDir, 'Caricaturas', 'snoopy.stl')));
  assert.ok(fs.existsSync(path.join(baseDir, 'Llaveros', 'llavero.stl')));
});

test('un archivo que desaparece da error y el lote sigue', async () => {
  const { baseDir, put } = setup();
  const paths = [put('snoopy.stl'), put('voleiball.stl')];
  let first = true;
  const batch = await organize(paths, {
    baseDir,
    rules,
    concurrency: 1,
    onProgress: () => {
      if (first) {
        first = false;
        fs.unlinkSync(paths[1]);
      }
    },
  });
  const r = byFrom(batch);
  assert.equal(r['snoopy.stl'].status, 'moved');
  assert.equal(r['voleiball.stl'].status, 'error');
  assert.ok(r['voleiball.stl'].reason);
});

test('aguanta 2000 archivos con progreso', async () => {
  const { baseDir, put } = setup();
  const paths = [];
  for (let i = 0; i < 2000; i++) paths.push(put(`modelo_${i}.stl`));
  const calls = [];
  const start = Date.now();
  const batch = await organize(paths, { baseDir, rules, onProgress: (d, t) => calls.push([d, t]) });
  assert.ok(Date.now() - start < 30000);
  assert.equal(batch.results.filter((r) => r.status === 'moved').length, 2000);
  assert.deepEqual(calls.at(-1), [2000, 2000]);
  assert.equal(fs.readdirSync(path.join(baseDir, 'Sin clasificar')).length, 2000);
});

test('final#1: no saca archivos acomodados a mano en una categoría', async () => {
  const { baseDir } = setup();
  fs.mkdirSync(path.join(baseDir, 'Caricaturas', 'Snoopy set'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'Caricaturas', 'pieza.stl'), 'x');
  fs.writeFileSync(path.join(baseDir, 'Caricaturas', 'Snoopy set', 'parte1.stl'), 'x');
  const batch = await organize([baseDir], { baseDir, rules });
  assert.ok(batch.results.every((r) => r.status === 'skipped'));
  assert.ok(fs.existsSync(path.join(baseDir, 'Caricaturas', 'pieza.stl')));
  assert.ok(fs.existsSync(path.join(baseDir, 'Caricaturas', 'Snoopy set', 'parte1.stl')));
});

test('final#1: en Sin clasificar sin coincidencia no aplana subcarpetas', async () => {
  const { baseDir } = setup();
  fs.mkdirSync(path.join(baseDir, 'Sin clasificar', 'grupo'), { recursive: true });
  fs.writeFileSync(path.join(baseDir, 'Sin clasificar', 'grupo', 'raro.stl'), 'x');
  const batch = await organize([baseDir], { baseDir, rules });
  assert.equal(batch.results[0].status, 'skipped');
  assert.ok(fs.existsSync(path.join(baseDir, 'Sin clasificar', 'grupo', 'raro.stl')));
});

test('final#5: onCheckpoint recibe el lote parcial con lo movido', async () => {
  const { baseDir, put } = setup();
  const paths = [];
  for (let i = 0; i < 120; i++) paths.push(put(`snoopy_${i}.stl`));
  const seen = [];
  const batch = await organize(paths, { baseDir, rules, onCheckpoint: (b) => seen.push(b.results.length) });
  assert.ok(seen.length >= 2, 'debe guardar avances durante el lote');
  assert.ok(seen[0] < 120);
  assert.equal(seen.at(-1), 120);
  assert.equal(batch.results.length, 120);
});

test('final#3: los errores salen en español', async () => {
  const { baseDir, put } = setup();
  const paths = [put('snoopy.stl'), put('voleiball.stl')];
  let first = true;
  const batch = await organize(paths, {
    baseDir, rules, concurrency: 1,
    onProgress: () => { if (first) { first = false; fs.unlinkSync(paths[1]); } },
  });
  assert.equal(batch.results.find((r) => r.status === 'error').reason, 'el archivo ya no existe');
});
