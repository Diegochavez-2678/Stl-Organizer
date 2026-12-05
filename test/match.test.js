const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, normalize, UNCATEGORIZED } = require('../src/core/match');

const rules = [
  { name: 'Caricaturas', keywords: ['snoopy'] },
  { name: 'Llaveros', keywords: ['llavero'] },
  { name: 'Clikers', keywords: ['swich', 'cliker'] },
];

test('normalize quita mayúsculas, acentos y espacios en los bordes', () => {
  assert.equal(normalize('  Lláverö ÑANDÚ '), 'llavero nandu');
});

test('clasifica sin distinguir mayúsculas', () => {
  assert.equal(classify('SNOOPY_v2.stl', null, rules), 'Caricaturas');
});

test('gana la regla más arriba cuando coinciden varias', () => {
  assert.equal(classify('llavero_snoopy.stl', null, rules), 'Caricaturas');
});

test('cualquier palabra clave de la categoría sirve', () => {
  assert.equal(classify('mi_swich_v3.3mf', null, rules), 'Clikers');
});

test('ignora acentos', () => {
  assert.equal(classify('Lláverö luna.stl', null, rules), 'Llaveros');
});

test('usa el nombre de la carpeta como respaldo', () => {
  assert.equal(classify('parte1.stl', 'Snoopy pack', rules), 'Caricaturas');
});

test('devuelve null si nada coincide', () => {
  assert.equal(classify('parte1.stl', null, rules), null);
});

test('las palabras clave vacías no coinciden con todo', () => {
  assert.equal(classify('x.stl', null, [{ name: 'A', keywords: ['', '  '] }]), null);
});

test('sin reglas no clasifica', () => {
  assert.equal(classify('snoopy.stl', null, []), null);
});

test('la extensión no cuenta para coincidir', () => {
  assert.equal(classify('modelo.stl', null, [{ name: 'X', keywords: ['stl'] }]), null);
});

test('UNCATEGORIZED es Sin clasificar', () => {
  assert.equal(UNCATEGORIZED, 'Sin clasificar');
});
