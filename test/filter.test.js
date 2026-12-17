const test = require('node:test');
const assert = require('node:assert/strict');
const { ruleLetter, matchRule, addKeywords } = require('../src/core/filter');
const { withCategory } = require('../src/core/store');

test('ruleLetter da la primera letra sin acento', () => {
  assert.equal(ruleLetter('Árboles'), 'A');
  assert.equal(ruleLetter('ñu'), 'N');
  assert.equal(ruleLetter('  llaveros'), 'L');
  assert.equal(ruleLetter('3D'), '#');
  assert.equal(ruleLetter(''), '#');
});

test('matchRule busca por nombre, por nombre de filtrado y por letra', () => {
  const r = { name: 'Caricaturas', keywords: ['snoopy', 'Mickey'] };
  assert.equal(matchRule(r, { query: '', letter: null }), true);
  assert.equal(matchRule(r, { query: 'cari', letter: null }), true);
  assert.equal(matchRule(r, { query: 'SNOO', letter: null }), true);
  assert.equal(matchRule(r, { query: 'llav', letter: null }), false);
  assert.equal(matchRule(r, { query: '', letter: 'C' }), true);
  assert.equal(matchRule(r, { query: '', letter: 'L' }), false);
  assert.equal(matchRule(r, { query: 'mickey', letter: 'L' }), false);
  assert.equal(matchRule({ name: 'Árboles', keywords: [] }, { query: 'arbo', letter: 'A' }), true);
});

test('addKeywords separa, recorta y no repite', () => {
  assert.deepEqual(addKeywords(['Llavero'], 'llavero, keychain, , '), ['Llavero', 'keychain']);
  assert.deepEqual(addKeywords([], 'a, , b,'), ['a', 'b']);
  assert.deepEqual(addKeywords(['nave'], '  '), ['nave']);
  assert.deepEqual(addKeywords(['Árbol'], 'arbol'), ['Árbol']);
});

test('withCategory agrega al final sin duplicar ni usar Sin clasificar', () => {
  const rules = [{ name: 'Navidad', keywords: ['pino'] }];
  assert.equal(withCategory(rules, 'navidad'), rules);
  assert.equal(withCategory(rules, 'Sin clasificar'), rules);
  assert.deepEqual(withCategory(rules, 'Piezas raras'), [...rules, { name: 'Piezas raras', keywords: [] }]);
  assert.deepEqual(withCategory(undefined, 'X'), [{ name: 'X', keywords: [] }]);
});
