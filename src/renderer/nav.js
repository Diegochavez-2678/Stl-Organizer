'use strict';

// Secciones de la barra lateral → elemento que se muestra.
const SECTIONS = { inicio: 'home', ordenar: 'workspace', explorar: 'explore' };
let currentSection = null;

function showSection(id, opts = {}) {
  if (!SECTIONS[id]) id = 'inicio';
  for (const [sid, elId] of Object.entries(SECTIONS)) $(elId).hidden = sid !== id;
  for (const b of document.querySelectorAll('.nav-item')) {
    const on = b.dataset.section === id;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  if (currentSection !== id) api.setLastSection(id).catch(() => {});
  currentSection = id;
  if (id === 'inicio') renderHome();
  if (id === 'explorar') {
    $('explore').dataset.category = opts.category ?? '';
    if (typeof renderExplore === 'function') renderExplore(opts);
  }
}

function setupNav() {
  for (const b of document.querySelectorAll('.nav-item')) {
    b.addEventListener('click', () => showSection(b.dataset.section));
  }
}

// Miniatura de un modelo; si no se puede generar, ícono genérico por tipo.
function thumbImg(file, cls = 'thumb') {
  const img = el('img', { class: cls, alt: '', loading: 'lazy', decoding: 'async', src: api.thumbUrl(file.path) });
  img.addEventListener('error', () => {
    img.src = `icons/${file.ext === '3mf' ? '3mf' : 'stl'}.svg`;
    img.title = 'Sin vista previa: no se pudo leer el modelo';
  }, { once: true });
  return img;
}
