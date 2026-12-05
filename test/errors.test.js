const test = require('node:test');
const assert = require('node:assert/strict');
const { friendlyError } = require('../src/core/errors');

const e = (code) => Object.assign(new Error(`${code}: algo en inglés`), { code });

test('friendlyError traduce los códigos comunes', () => {
  assert.equal(friendlyError(e('EBUSY')), 'el archivo está abierto en otro programa');
  assert.equal(friendlyError(e('EPERM')), 'sin permisos');
  assert.equal(friendlyError(e('EACCES')), 'sin permisos');
  assert.equal(friendlyError(e('ENOENT')), 'el archivo ya no existe');
  assert.equal(friendlyError(e('ENOSPC')), 'el disco está lleno');
});

test('friendlyError deja pasar mensajes propios', () => {
  assert.equal(friendlyError(new Error('la copia no quedó completa')), 'la copia no quedó completa');
});

test('friendlyError da un texto genérico para códigos desconocidos', () => {
  assert.equal(friendlyError(e('EWHAT')), 'no se pudo mover (EWHAT)');
});
