const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { HISTORY_LIMIT, loadHistory, recordMoves, forgetPaths, recentFiles } = require('../src/core/history');

const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hist-')), 'history.json');
const moved = (to) => ({ from: 'x', to, category: 'C', status: 'moved' });

test('sin archivo el historial está vacío', async () => {
  assert.deepEqual(await loadHistory(tmpFile()), []);
});

test('con JSON corrupto el historial está vacío', async () => {
  const f = tmpFile();
  fs.writeFileSync(f, '{no');
  assert.deepEqual(await loadHistory(f), []);
});

test('recordMoves guarda solo los movidos, lo más nuevo primero', async () => {
  const f = tmpFile();
  await recordMoves(f, [moved('C:\\M\\a.stl'), { from: 'n', to: null, status: 'ignored' }], '2026-12-01T00:00:00.000Z');
  await recordMoves(f, [moved('C:\\M\\b.stl')], '2026-12-02T00:00:00.000Z');
  assert.deepEqual(await loadHistory(f), [
    { path: 'C:\\M\\b.stl', date: '2026-12-02T00:00:00.000Z' },
    { path: 'C:\\M\\a.stl', date: '2026-12-01T00:00:00.000Z' },
  ]);
});

test('el historial se recorta a 500', async () => {
  const f = tmpFile();
  const results = Array.from({ length: 600 }, (_, i) => moved(`C:\\M\\${i}.stl`));
  await recordMoves(f, results, '2026-12-01T00:00:00.000Z');
  assert.equal(HISTORY_LIMIT, 500);
  assert.equal((await loadHistory(f)).length, 500);
});

test('forgetPaths quita rutas sin distinguir mayúsculas', async () => {
  const f = tmpFile();
  await recordMoves(f, [moved('c:\\m\\x\\a.stl'), moved('c:\\m\\x\\b.stl')], '2026-12-01T00:00:00.000Z');
  await forgetPaths(f, ['C:\\M\\X\\A.STL']);
  assert.deepEqual((await loadHistory(f)).map((e) => e.path), ['c:\\m\\x\\b.stl']);
});

test('recentFiles solo devuelve los que siguen en la biblioteca, en orden y hasta n', () => {
  const history = [
    { path: 'C:\\M\\c.stl', date: '3' },
    { path: 'C:\\M\\borrado.stl', date: '2' },
    { path: 'C:\\M\\a.stl', date: '1' },
  ];
  const files = [
    { path: 'C:\\M\\a.stl', name: 'a.stl' },
    { path: 'c:\\m\\C.STL', name: 'C.STL' },
  ];
  assert.deepEqual(recentFiles(history, files, 10).map((f) => [f.name, f.addedAt]), [['C.STL', '3'], ['a.stl', '1']]);
  assert.equal(recentFiles(history, files, 1).length, 1);
});

test('renamePath sigue al archivo y conserva la fecha', async () => {
  const { renamePath } = require('../src/core/history');
  const f = tmpFile();
  await recordMoves(f, [moved('C:\\M\\Sin clasificar\\x.stl'), moved('C:\\M\\b.stl')], '2026-12-01T00:00:00.000Z');
  await renamePath(f, 'c:\\m\\sin clasificar\\X.STL', 'C:\\M\\Llaveros\\x.stl');
  const h = await loadHistory(f);
  assert.deepEqual(h.map((e) => e.path).sort(), ['C:\\M\\Llaveros\\x.stl', 'C:\\M\\b.stl']);
  assert.ok(h.every((e) => e.date === '2026-12-01T00:00:00.000Z'));
});
