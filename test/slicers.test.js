const test = require('node:test');
const assert = require('node:assert/strict');
const { SLICERS, detectSlicers, preferredSlicer, launchSlicer } = require('../src/core/slicers');

const BAMBU = 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe';
const ANY = 'C:\\Program Files\\AnycubicSlicerNext\\AnycubicSlicerNext.exe';
const entries = [
  { DisplayName: 'Bambu Studio', DisplayIcon: BAMBU },
  { DisplayName: 'AnycubicSlicerNext 2.0.0.7', DisplayIcon: `${ANY},0` },
  { DisplayName: 'Otro programa', DisplayIcon: 'C:\\x.exe' },
];
const existsOnly = (...paths) => (p) => paths.map((x) => x.toLowerCase()).includes(String(p).toLowerCase());

test('el orden de prioridad es Bambu, Orca, Anycubic', () => {
  assert.deepEqual(SLICERS.map((s) => s.id), ['bambu', 'orca', 'anycubic']);
});

test('detecta los slicers instalados por el registro', () => {
  const list = detectSlicers({ entries, manualPaths: {}, exists: existsOnly(BAMBU, ANY) });
  assert.deepEqual(list.map((s) => [s.id, s.path, s.source]), [
    ['bambu', BAMBU, 'detectado'],
    ['orca', null, null],
    ['anycubic', ANY, 'detectado'],
  ]);
  assert.equal(list[0].name, 'Bambu Studio');
});

test('usa InstallLocation si no hay DisplayIcon', () => {
  const orca = 'D:\\Apps\\OrcaSlicer\\orca-slicer.exe';
  const list = detectSlicers({
    entries: [{ DisplayName: 'OrcaSlicer', InstallLocation: 'D:\\Apps\\OrcaSlicer' }],
    manualPaths: {},
    exists: existsOnly(orca),
  });
  assert.equal(list[1].path, orca);
});

test('usa la ruta típica si no está en el registro', () => {
  const list = detectSlicers({ entries: [], manualPaths: {}, exists: existsOnly(BAMBU) });
  assert.equal(list[0].path, BAMBU);
  assert.equal(list[0].source, 'detectado');
});

test('la ruta manual existente gana; la inexistente se ignora', () => {
  const manual = 'D:\\Orca\\orca-slicer.exe';
  const list = detectSlicers({ entries, manualPaths: { orca: manual, bambu: 'D:\\no.exe' }, exists: existsOnly(BAMBU, ANY, manual) });
  assert.deepEqual([list[1].path, list[1].source], [manual, 'manual']);
  assert.deepEqual([list[0].path, list[0].source], [BAMBU, 'detectado']);
});

test('preferredSlicer respeta la elección y cae al primero disponible', () => {
  const list = detectSlicers({ entries, manualPaths: {}, exists: existsOnly(BAMBU, ANY) });
  assert.equal(preferredSlicer(list, null).id, 'bambu');
  assert.equal(preferredSlicer(list, 'anycubic').id, 'anycubic');
  assert.equal(preferredSlicer(list, 'orca').id, 'bambu');
  assert.equal(preferredSlicer(detectSlicers({ entries: [], manualPaths: {}, exists: () => false }), null), null);
});

test('launchSlicer lanza el exe con el archivo y lo suelta', () => {
  const calls = [];
  let unref = false;
  const spawn = (...args) => { calls.push(args); return { unref: () => { unref = true; }, on: () => {} }; };
  launchSlicer({ id: 'bambu', name: 'Bambu Studio', path: BAMBU }, 'C:\\M\\a.stl', { exists: () => true, spawn });
  assert.deepEqual(calls, [[BAMBU, ['C:\\M\\a.stl'], { detached: true, stdio: 'ignore' }]]);
  assert.equal(unref, true);
});

test('launchSlicer avisa si el exe ya no existe', () => {
  assert.throws(
    () => launchSlicer({ id: 'bambu', name: 'Bambu Studio', path: BAMBU }, 'a.stl', { exists: () => false, spawn: () => {} }),
    /No se encontró Bambu Studio en C:\\Program Files/,
  );
});
