'use strict';

const relTime = new Intl.RelativeTimeFormat('es-MX', { numeric: 'auto' });

function whenAdded(iso) {
  const secs = (Date.parse(iso) - Date.now()) / 1000;
  const abs = Math.abs(secs);
  if (abs < 60) return 'hace un momento';
  if (abs < 3600) return relTime.format(Math.round(secs / 60), 'minute');
  if (abs < 86400) return relTime.format(Math.round(secs / 3600), 'hour');
  if (abs < 604800) return relTime.format(Math.round(secs / 86400), 'day');
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}

const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

let homeRun = 0;

async function renderHome() {
  const run = ++homeRun;
  const box = $('home');
  if (!box.firstChild) box.append(el('p', { class: 'empty', text: 'Leyendo tu biblioteca…' }));
  let lib;
  let recent;
  try {
    [lib, recent] = await Promise.all([api.scanLibrary(), api.recentFiles()]);
  } catch (err) {
    box.replaceChildren(el('p', { class: 'empty', text: `No se pudo leer la carpeta de modelos: ${cleanError(err)}` }));
    return;
  }
  if (run !== homeRun) return;

  const { shown, rest } = window.Filter.topCategories(lib.files, 10);
  const cats = shown.map((c) => [c.category, c.count]);
  const max = cats.length ? cats[0][1] : 1;

  const head = el('header', { class: 'sec-head' }, [
    el('h2', { id: 'home-title', text: 'Inicio' }),
    el('p', { class: 'total' }, [el('strong', { text: fmt(lib.files.length) }), lib.files.length === 1 ? ' modelo' : ' modelos']),
    el('button', { class: 'link', text: 'Actualizar', onclick: () => renderHome() }),
  ]);

  if (lib.files.length === 0) {
    box.replaceChildren(head, el('div', { class: 'home-empty' }, [
      el('p', { text: 'Tu carpeta de modelos está vacía.' }),
      el('button', { class: 'primary', text: 'Ir a Ordenar', onclick: () => showSection('ordenar') }),
    ]));
    return;
  }

  const strands = el('ol', { class: 'strands' }, cats.map(([name, n]) => {
    const color = colorForCategory(name, state.rules);
    const bar = el('span', { class: 'strand-bar' });
    bar.style.setProperty('--w', `${Math.max((n / max) * 100, 1.5)}%`);
    bar.style.setProperty('--c', color);
    return el('li', {}, el('button', {
      class: 'strand',
      title: `Ver ${name} en Explorar`,
      onclick: () => showSection('explorar', { category: name }),
    }, [
      el('span', { class: 'strand-name', text: name }),
      el('span', { class: 'strand-track' }, bar),
      el('span', { class: 'strand-count', text: fmt(n) }),
    ]));
  }));

  const recentBlock = recent.length
    ? el('ol', { class: 'recent' }, recent.map((f) => {
      const sw = el('span', { class: 'swatch' });
      sw.style.background = colorForCategory(f.category, state.rules);
      return el('li', { class: 'recent-item' }, [
        thumbImg(f),
        el('span', { class: 'recent-name', text: f.name, title: f.path }),
        el('span', { class: 'recent-cat' }, [sw, f.category]),
        el('time', { datetime: f.addedAt, text: whenAdded(f.addedAt) }),
      ]);
    }))
    : el('div', { class: 'home-empty small' }, [
      el('p', { text: 'Aquí aparecerá lo que acomodes desde Ordenar.' }),
      el('button', { class: 'link', text: 'Ir a Ordenar', onclick: () => showSection('ordenar') }),
    ]);

  const notes = lib.unreadable.length
    ? el('p', { class: 'note', text: `${plural(lib.unreadable.length, 'carpeta no se pudo leer', 'carpetas no se pudieron leer')}; sus modelos no se cuentan.` })
    : null;

  box.replaceChildren(head, el('div', { class: 'home-grid' }, [
    el('section', { class: 'panel', 'aria-labelledby': 'cats-title' }, [
      el('h3', { id: 'cats-title', text: 'Por categoría' }), strands,
      rest > 0 ? el('p', { class: 'strands-more' }, [
        `y ${plural(rest, 'categoría más', 'categorías más')}`,
        el('button', { class: 'link', text: 'Ver todas en Explorar', onclick: () => showSection('explorar', { category: null }) }),
      ]) : null,
      notes,
    ]),
    el('section', { class: 'panel', 'aria-labelledby': 'recent-title' }, [
      el('h3', { id: 'recent-title', text: 'Agregados recientemente' }), recentBlock,
    ]),
  ]));
}
