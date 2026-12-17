'use strict';

const PAGE = 300;
const ALL = null;

const explore = {
  built: false,
  files: [],
  unreadable: [],
  slicers: { list: [], preferred: null },
  category: ALL,
  query: '',
  type: 'all',
  sort: 'recent',
  limit: PAGE,
  run: 0,
};

let toastTimer;
// Aviso abajo de la ventana; con `action` muestra un botón (por ejemplo "Deshacer").
function toast(text, action) {
  const box = $('toast');
  const parts = [el('span', { text })];
  if (action) {
    parts.push(el('button', {
      class: 'toast-undo',
      text: action.label,
      onclick: () => {
        box.hidden = true;
        action.run();
      },
    }));
  }
  box.replaceChildren(...parts);
  box.hidden = false;
  toastDelay = action ? 9000 : 6000;
  startToastTimer();
  if (!box.dataset.wired) {
    box.dataset.wired = '1';
    const pause = () => clearTimeout(toastTimer);
    const resume = () => { if (!box.matches(':hover, :focus-within')) startToastTimer(); };
    box.addEventListener('mouseenter', pause);
    box.addEventListener('focusin', pause);
    box.addEventListener('mouseleave', resume);
    box.addEventListener('focusout', () => setTimeout(resume));
  }
}

let toastDelay = 6000;
function startToastTimer() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, toastDelay);
}

const parentName = (p) => p.split(/[\\/]/).slice(-2, -1)[0];
const baseName = (p) => p.split(/[\\/]/).pop();

function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return `${fmt(Math.max(1, Math.round(bytes / 1024)))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toLocaleString('es-MX', { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

function buildExplore() {
  const search = el('input', {
    type: 'search',
    id: 'explore-search',
    class: 'search',
    placeholder: 'Buscar por nombre',
    'aria-label': 'Buscar modelos por nombre',
  });
  search.addEventListener('input', () => {
    explore.query = search.value;
    explore.limit = PAGE;
    renderCards();
  });

  const types = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Tipo de archivo' },
    [['all', 'Todos'], ['stl', 'STL'], ['3mf', '3MF']].map(([value, label]) => el('button', {
      class: 'type-btn',
      'data-type': value,
      'aria-pressed': String(value === explore.type),
      text: label,
      onclick: () => {
        explore.type = value;
        explore.limit = PAGE;
        for (const b of types.children) b.setAttribute('aria-pressed', String(b.dataset.type === value));
        renderCards();
      },
    })));

  const sort = el('select', { id: 'explore-sort', 'aria-label': 'Ordenar por' },
    [['recent', 'Recientes'], ['name', 'Nombre'], ['size', 'Tamaño']].map(([value, label]) => el('option', { value, text: label })));
  sort.addEventListener('change', () => {
    explore.sort = sort.value;
    renderCards();
  });

  $('explore').replaceChildren(el('div', { class: 'explore-layout' }, [
    el('nav', { class: 'cats', 'aria-label': 'Categorías' }, [
      el('h2', { class: 'cats-title', text: 'Explorar' }),
      el('ul', { id: 'explore-cats' }),
    ]),
    el('div', { class: 'explore-main' }, [
      el('div', { class: 'explore-tools' }, [
        search,
        types,
        el('label', { class: 'sort' }, ['Orden', sort]),
        el('button', { class: 'link', text: 'Actualizar', onclick: () => loadExplore() }),
      ]),
      el('p', { class: 'result-count', id: 'explore-count', 'aria-live': 'polite' }),
      el('div', { class: 'cards-scroll', id: 'explore-scroll' }, [
        el('ol', { class: 'cards', id: 'explore-cards' }),
        el('button', { class: 'more ghost-dark', id: 'explore-more', hidden: '', onclick: showMore }),
      ]),
    ]),
  ]));

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.open-menu, .open-more, .move-menu, .move-btn')) closeMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const opener = openerOf(document.activeElement);
    closeMenus();
    opener?.focus();
  });
  explore.built = true;
}

function setCategory(name) {
  explore.category = name;
  explore.limit = PAGE;
  $('explore').dataset.category = name ?? '';
  renderCats();
  renderCards();
}

function renderCats() {
  const counts = new Map();
  for (const f of explore.files) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  const cats = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  const item = (name, label, n) => {
    const sw = el('span', { class: 'swatch' });
    if (name !== ALL) sw.style.background = colorForCategory(name, state.rules);
    else sw.classList.add('all');
    const on = explore.category === name;
    return el('li', {}, el('button', {
      class: `cat${on ? ' active' : ''}`,
      'data-category': name ?? '',
      'aria-current': on ? 'true' : 'false',
      onclick: () => setCategory(name),
    }, [sw, el('span', { class: 'cat-name', text: label }), el('span', { class: 'cat-count', text: fmt(n) })]));
  };
  $('explore-cats').replaceChildren(item(ALL, 'Todas', explore.files.length), ...cats.map(([name, n]) => item(name, name, n)));
}

function currentList() {
  return window.Filter.filterFiles(explore.files, {
    category: explore.category,
    query: explore.query,
    type: explore.type,
    sort: explore.sort,
  });
}

function renderCards() {
  const list = currentList();
  const shown = list.slice(0, explore.limit);
  const count = $('explore-count');
  count.textContent = list.length === explore.files.length
    ? `${fmt(list.length)} ${list.length === 1 ? 'modelo' : 'modelos'}`
    : `${fmt(list.length)} de ${fmt(explore.files.length)} modelos`;

  const cards = $('explore-cards');
  if (explore.files.length === 0) {
    cards.replaceChildren(el('li', { class: 'explore-empty' }, [
      el('p', { text: 'Todavía no hay modelos en tu carpeta.' }),
      el('button', { class: 'primary', text: 'Ir a Ordenar', onclick: () => showSection('ordenar') }),
    ]));
  } else if (list.length === 0) {
    cards.replaceChildren(el('li', { class: 'explore-empty' }, [
      el('p', { text: 'Nada coincide con tu búsqueda.' }),
    ]));
  } else {
    cards.replaceChildren(...shown.map(card));
  }
  const more = $('explore-more');
  const left = list.length - shown.length;
  more.hidden = left <= 0;
  more.textContent = `Mostrar ${fmt(Math.min(PAGE, left))} más`;
}

function showMore() {
  explore.limit += PAGE;
  renderCards();
}

function card(f) {
  const meta = [el('span', { class: 'type-tag', text: f.ext.toUpperCase() }), el('span', { text: fmtSize(f.size) })];
  const body = [
    el('p', { class: 'card-name', text: f.name, title: f.path }),
    el('p', { class: 'card-meta' }, meta),
  ];
  if (f.subfolder) body.push(el('p', { class: 'card-sub', text: f.subfolder, title: `Subcarpeta: ${f.subfolder}` }));
  if (explore.category === ALL) {
    const sw = el('span', { class: 'swatch' });
    sw.style.background = colorForCategory(f.category, state.rules);
    body.push(el('p', { class: 'card-cat' }, [sw, f.category]));
  }
  return el('li', { class: 'card' }, [
    el('div', { class: 'card-thumb' }, thumbImg(f, 'card-img')),
    el('div', { class: 'card-body' }, body),
    el('div', { class: 'card-actions' }, [openControl(f), el('div', { class: 'card-links' }, [
      el('button', {
        class: 'link small move-btn',
        text: 'Mover a…',
        'aria-haspopup': 'dialog',
        'aria-expanded': 'false',
        onclick: (e) => toggleMoveMenu(f, e.currentTarget),
      }),
      el('button', {
        class: 'link small',
        text: 'Mostrar en carpeta',
        onclick: () => api.revealFile(f.path).catch((err) => toast(cleanError(err))),
      }),
    ])]),
  ]);
}

function openIn(file, slicer) {
  api.openInSlicer(file.path, slicer.id)
    .then(() => toast(`Abriendo ${file.name} en ${slicer.name}…`))
    .catch((err) => toast(cleanError(err)));
}

function openControl(f) {
  const installed = explore.slicers.list.filter((s) => s.path);
  if (installed.length === 0) {
    return el('button', { class: 'open-main configure', text: 'Configurar slicer', onclick: openSettings });
  }
  const main = installed.find((s) => s.id === explore.slicers.preferred) ?? installed[0];
  const others = installed.filter((s) => s !== main);
  const wrap = el('div', { class: 'open-split' }, el('button', {
    class: 'open-main',
    text: `Abrir en ${main.name}`,
    onclick: () => openIn(f, main),
  }));
  if (others.length) {
    const menu = el('ul', { class: 'open-menu', role: 'menu', hidden: '' }, others.map((s) => el('li', { role: 'none' }, el('button', {
      role: 'menuitem',
      text: `Abrir en ${s.name}`,
      onclick: () => { closeMenus(); openIn(f, s); },
    }))));
    const toggle = el('button', {
      class: 'open-more',
      'aria-label': 'Abrir con otro slicer',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      text: '▾',
      onclick: () => {
        const open = menu.hidden;
        closeMenus();
        menu.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        if (open) menu.querySelector('button').focus();
      },
    });
    wrap.append(toggle, menu);
  }
  return wrap;
}

// El botón que abrió el menú donde está el foco (para devolvérselo al cerrar).
function openerOf(node) {
  const actions = node?.closest?.('.move-menu, .open-menu')?.closest('.card-actions');
  if (!actions) return null;
  return node.closest('.move-menu') ? actions.querySelector('.move-btn') : actions.querySelector('.open-more');
}

function closeMenus() {
  moveMenuRun += 1;
  for (const m of document.querySelectorAll('.open-menu:not([hidden])')) {
    m.hidden = true;
    m.parentElement.querySelector('.open-more')?.setAttribute('aria-expanded', 'false');
  }
  for (const m of document.querySelectorAll('.move-menu')) m.remove();
  for (const b of document.querySelectorAll('.move-btn[aria-expanded="true"]')) b.setAttribute('aria-expanded', 'false');
}

/* ---------- Mover a… ---------- */

let moveMenuRun = 0;
let moving = false;

// Carpeta de primer nivel donde está el archivo (null si está suelto en la raíz de la base).
function topFolderOf(f) {
  const segs = f.path.toLowerCase().split(/[\\/]/);
  const cat = f.category.toLowerCase();
  return segs.slice(0, -1).includes(cat) ? cat : null;
}

async function toggleMoveMenu(f, btn) {
  const wasOpen = btn.getAttribute('aria-expanded') === 'true';
  closeMenus();
  if (wasOpen) return;
  const run = moveMenuRun;
  btn.setAttribute('aria-expanded', 'true');
  let folders;
  try {
    folders = await api.listFolders();
  } catch (err) {
    btn.setAttribute('aria-expanded', 'false');
    toast(cleanError(err));
    return;
  }
  // Otro clic o un cierre llegó mientras se leían las carpetas: este menú ya no toca.
  if (run !== moveMenuRun || !btn.isConnected) return;
  const current = topFolderOf(f);
  const error = el('p', { class: 'move-error', role: 'alert', hidden: '' });
  const input = el('input', { id: 'new-folder-input', type: 'text', placeholder: 'Nombre de la carpeta', 'aria-label': 'Nombre de la carpeta nueva' });
  const create = el('button', { class: 'create-move', text: 'Crear y mover' });
  const form = el('form', { class: 'new-folder-form', hidden: '' }, [input, create]);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    doMove(f, input.value, error, { asCategory: true });
  });
  const items = folders
    .filter((name) => name.toLowerCase() !== current)
    .map((name) => {
      const sw = el('span', { class: 'swatch' });
      sw.style.background = colorForCategory(name, state.rules);
      return el('li', {}, el('button', {
        class: 'move-to',
        onclick: () => doMove(f, name, error),
      }, [sw, name]));
    });
  const menu = el('div', { class: 'move-menu', role: 'dialog', 'aria-label': `Mover ${f.name} a otra carpeta` }, [
    el('p', { class: 'move-title', text: 'Mover a' }),
    el('ul', {}, items),
    el('button', {
      class: 'new-folder',
      text: 'Nueva carpeta…',
      onclick: (e) => {
        e.currentTarget.hidden = true;
        form.hidden = false;
        input.focus();
      },
    }),
    form,
    error,
  ]);
  btn.closest('.card-actions').append(menu);
  menu.scrollIntoView({ block: 'nearest' });
  (menu.querySelector('.move-to') ?? menu.querySelector('.new-folder')).focus();
}

async function doMove(f, folder, errorBox, opts) {
  if (moving) return; // un doble clic no manda dos movimientos
  moving = true;
  let moved;
  try {
    moved = await api.moveFile(f.path, folder, opts);
  } catch (err) {
    errorBox.textContent = cleanError(err);
    errorBox.hidden = false;
    return;
  } finally {
    moving = false;
  }
  if (moved.category) addCategoryLocally(moved.category);
  const hadFocus = Boolean(document.activeElement?.closest('.move-menu'));
  closeMenus();
  const as = moved.renamed ? ` como ${baseName(moved.to)}` : '';
  const note = moved.categoryError ? ' (no se pudo crear la categoría)' : '';
  toast(`Movido a ${moved.folder}${as}${note}`, { label: 'Deshacer', run: () => undoMove(moved) });
  if (hadFocus) $('toast').querySelector('.toast-undo')?.focus();
  loadExplore();
}

async function undoMove(moved) {
  try {
    const back = await api.undoMove(moved);
    const as = back.renamed ? ` como ${baseName(back.to)}` : '';
    toast(`Regresó a ${parentName(back.to)}${as}`);
  } catch (err) {
    toast(cleanError(err));
  }
  loadExplore();
}

async function loadExplore() {
  const run = ++explore.run;
  $('explore-count').textContent = 'Leyendo tu biblioteca…';
  let lib;
  let slicers;
  try {
    [lib, slicers] = await Promise.all([api.scanLibrary(), api.listSlicers().catch(() => ({ list: [], preferred: null }))]);
  } catch (err) {
    $('explore-count').textContent = `No se pudo leer la carpeta de modelos: ${cleanError(err)}`;
    return;
  }
  if (run !== explore.run) return;
  explore.files = lib.files;
  explore.unreadable = lib.unreadable;
  explore.slicers = slicers;
  if (explore.category !== ALL && !explore.files.some((f) => f.category === explore.category)) explore.category = ALL;
  $('explore').dataset.category = explore.category ?? '';
  renderCats();
  renderCards();
}

function renderExplore(opts = {}) {
  if (!explore.built) buildExplore();
  if ('category' in opts) {
    explore.category = opts.category || ALL;
    explore.limit = PAGE;
  }
  $('explore').dataset.category = explore.category ?? '';
  loadExplore();
}
