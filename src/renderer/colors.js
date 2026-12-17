'use strict';

// Colores de filamento por categoría, compartidos por Ordenar, Inicio y Explorar.
const FILAMENTS = ['#d8453b', '#2f7fc1', '#e3a21a', '#3a9a5b', '#8c4fb3', '#e0699a', '#3bb0b8', '#6f7d3a'];
const UNCATEGORIZED = 'Sin clasificar';
const UNCATEGORIZED_COLOR = '#9aa3ab';

// djb2 sobre el nombre normalizado: la misma carpeta siempre recibe el mismo color.
function nameHash(name) {
  let h = 5381;
  for (const ch of window.Filter.normalize(name)) h = ((h << 5) + h + ch.codePointAt(0)) >>> 0;
  return h;
}

function colorForCategory(name, rules) {
  const i = rules.findIndex((r) => r.name === name);
  if (i !== -1) return FILAMENTS[i % FILAMENTS.length];
  if (name === UNCATEGORIZED) return UNCATEGORIZED_COLOR;
  return FILAMENTS[nameHash(name) % FILAMENTS.length];
}
