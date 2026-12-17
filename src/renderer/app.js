'use strict';

// `api` lo expone el preload como global (window.api); no se redeclara.
const $ = (id) => document.getElementById(id);

// FILAMENTS, UNCATEGORIZED y colorForCategory vienen de colors.js.

const state = { baseDir: null, rules: [], busy: false };

const basename = (p) => p.split(/[\\/]/).pop();
const fmt = (n) => n.toLocaleString('es-MX');

let noticeTimer;
function notice(text) {
  const box = $('notice');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { box.hidden = true; }, 5000);
}

function colorFor(category) {
  return colorForCategory(category, state.rules);
}

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

/* ---------- Carpeta base ---------- */

function showScreens() {
  const ready = Boolean(state.baseDir);
  $('setup').hidden = ready;
  $('shell').hidden = !ready;
  if (ready) $('open-base-text').textContent = state.baseDir;
}

async function chooseBase() {
  const dir = await api.chooseBaseDir();
  if (dir) {
    const first = !state.baseDir;
    state.baseDir = dir;
    showScreens();
    if (first) showSection('inicio');
    else if (currentSection !== 'ordenar') showSection(currentSection);
  }
}

/* ---------- Soltar archivos ---------- */

function setBusy(busy) {
  state.busy = busy;
  $('plate-copy').hidden = busy;
  $('progress').hidden = !busy;
  $('plate').setAttribute('aria-busy', String(busy));
  if (!busy) $('layers').style.height = '0';
  document.querySelectorAll('.undo').forEach((b) => { b.disabled = busy; });
}

function showProgress(done, total) {
  $('progress-count').textContent = `${fmt(done)} de ${fmt(total)}`;
  const plate = $('plate');
  const max = plate.clientHeight - 16;
  $('layers').style.height = `${total ? Math.round((done / total) * max) : 0}px`;
}

async function runOrganize(paths) {
  if (paths.length === 0) return;
  if (state.busy) {
    notice('Espera a que termine el acomodo actual y vuelve a soltar esos archivos.');
    return;
  }
  setBusy(true);
  showProgress(0, paths.length);
  $('progress-count').textContent = 'Revisando…';
  try {
    const batch = await api.organize(paths);
    renderBatch(batch);
  } catch (err) {
    renderMessage(cleanError(err));
  } finally {
    setBusy(false);
  }
}

function cleanError(err) {
  return String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

function filesToPaths(fileList) {
  return Array.from(fileList).map((f) => api.pathForFile(f)).filter(Boolean);
}

const hasFiles = (e) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

function setupDrop() {
  const plate = $('plate');
  let depth = 0;
  plate.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    if (!state.busy) plate.classList.add('over');
  });
  plate.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) plate.classList.remove('over');
  });
  plate.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = state.busy ? 'none' : 'move';
  });
  plate.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    plate.classList.remove('over');
    runOrganize(filesToPaths(e.dataTransfer.files));
  });
  // Fuera de la cama, soltar no hace nada (y no abre el archivo).
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

  $('pick').addEventListener('click', (e) => {
    e.stopPropagation();
    $('file-input').click();
  });
  plate.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === plate && !state.busy) {
      e.preventDefault();
      $('file-input').click();
    }
  });
  $('file-input').addEventListener('change', (e) => {
    const paths = filesToPaths(e.target.files);
    e.target.value = '';
    runOrganize(paths);
  });
}

/* ---------- Informe ---------- */

function renderMessage(text) {
  $('report').replaceChildren(el('p', { class: 'status-error', text }));
}

function lineFor(r) {
  const name = basename(r.from);
  let where;
  let cls = '';
  if (r.status === 'moved') where = r.category;
  else if (r.status === 'skipped') { where = 'ya estaba acomodado'; cls = 'status-skip'; }
  else if (r.status === 'ignored') { where = `ignorado (${r.reason})`; cls = 'status-ignored'; }
  else { where = `error: ${r.reason}`; cls = 'status-error'; }
  return el('li', { class: cls, title: r.to ?? r.from }, [
    el('span', { class: 'name', text: name }),
    el('span', { class: 'where', text: where }),
  ]);
}

function renderBatch(batch) {
  const report = $('report');
  if (!batch) {
    report.replaceChildren(el('p', { class: 'empty', text: 'Aquí verás a dónde fue cada archivo.' }));
    return;
  }
  const results = batch.results;
  const moved = results.filter((r) => r.status === 'moved');
  const count = (s) => results.filter((r) => r.status === s).length;

  const perCategory = new Map();
  for (const r of moved) perCategory.set(r.category, (perCategory.get(r.category) ?? 0) + 1);

  const tally = el('ul', { class: 'tally' });
  for (const [cat, n] of perCategory) {
    const sw = el('span', { class: 'swatch' });
    sw.style.background = colorFor(cat);
    tally.append(el('li', {}, [sw, el('span', { text: cat }), el('strong', { text: String(n) })]));
  }
  const extras = [
    ['skipped', 'ya acomodados', 'status-skip'],
    ['ignored', 'ignorados', 'status-ignored'],
    ['error', 'con error', 'status-error'],
  ];
  for (const [s, label, cls] of extras) {
    const n = count(s);
    if (n) tally.append(el('li', { class: cls }, [el('span', { text: label }), el('strong', { text: String(n) })]));
  }

  const total = results.length;
  const title = moved.length === 1 ? '1 archivo acomodado' : `${fmt(moved.length)} archivos acomodados`;
  const when = new Date(batch.date);

  const details = el('details', {}, [
    el('summary', { text: `Ver los ${fmt(total)} archivos` }),
    el('ul', { class: 'lines' }, results.slice(0, 2000).map(lineFor)),
    total > 2000 ? el('p', { class: 'note', text: `Se muestran los primeros ${fmt(2000)} de ${fmt(total)}.` }) : null,
  ]);
  if (count('error') > 0 || total <= 12) details.open = true;

  const actions = el('div', { class: 'report-actions' });
  if (moved.length) {
    actions.append(el('button', { class: 'undo', text: 'Deshacer último acomodo', onclick: undo }));
  }

  report.replaceChildren(
    el('div', { class: 'report-head' }, [
      el('h2', { text: title }),
      el('time', { datetime: batch.date, text: when.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) }),
    ]),
    tally,
    details,
    actions,
  );
}

async function undo() {
  if (state.busy) return;
  setBusy(true);
  $('progress-count').textContent = 'Deshaciendo…';
  try {
    const results = await api.undo();
    if (!results) {
      renderBatch(null);
      return;
    }
    const back = results.filter((r) => r.status === 'moved').length;
    const failed = results.filter((r) => r.status === 'error');
    const parts = [
      el('div', { class: 'report-head' }, [el('h2', { text: `${back} ${back === 1 ? 'archivo regresó' : 'archivos regresaron'} a su lugar` })]),
    ];
    const renamed = results.filter((r) => r.status === 'moved' && r.renamed);
    if (renamed.length) {
      parts.push(
        el('p', { class: 'status-skip', text: `${fmt(renamed.length)} ${renamed.length === 1 ? 'regresó' : 'regresaron'} con otro nombre porque su lugar ya estaba ocupado:` }),
        el('ul', { class: 'lines' }, renamed.map((r) => el('li', {}, [
          el('span', { class: 'name', text: basename(r.from) }),
          el('span', { class: 'where', text: basename(r.to) }),
        ]))),
      );
    }
    if (failed.length) {
      parts.push(
        el('p', { class: 'status-error', text: `${failed.length} no se pudieron regresar:` }),
        el('ul', { class: 'lines' }, failed.map(lineFor)),
      );
    }
    if (await api.getLastBatch()) {
      parts.push(el('div', { class: 'report-actions' }, [
        el('button', { class: 'undo', text: 'Reintentar deshacer', onclick: undo }),
        el('span', { class: 'note', text: 'Cierra el programa que tenga abiertos esos archivos y vuelve a intentarlo.' }),
      ]));
    }
    $('report').replaceChildren(...parts);
  } catch (err) {
    renderMessage(cleanError(err));
  } finally {
    setBusy(false);
  }
}

/* ---------- Categorías ---------- */

let dragIndex = null;

function renderRules() {
  const list = $('rules');
  list.replaceChildren(...state.rules.map((rule, i) => ruleRow(rule, i)));
  applyRuleFilter();
}

/* Buscar y filtrar por letra. Las filas se ocultan (no se quitan) para conservar su índice real. */
const ruleFilter = { query: '', letter: null };
const isFiltering = () => Boolean(ruleFilter.query.trim() || ruleFilter.letter);

function applyRuleFilter() {
  const rows = $('rules').children;
  let shown = 0;
  state.rules.forEach((r, i) => {
    const ok = window.Filter.matchRule(r, ruleFilter);
    if (rows[i]) rows[i].hidden = !ok;
    if (ok) shown += 1;
  });
  updateLetters();
  $('rules-filter-note').hidden = !isFiltering();
  $('rules-empty').hidden = shown > 0;
  document.querySelector('.rack').classList.toggle('filtering', isFiltering());
}

// Letras habilitadas según las categorías; una sola parada de Tab (la letra elegida).
function updateLetters() {
  const used = new Set(state.rules.map((r) => window.Filter.ruleLetter(r.name)));
  for (const b of $('rules-letters').children) {
    const letter = b.dataset.letter;
    const pressed = (ruleFilter.letter ?? '') === letter;
    b.disabled = letter !== '' && !used.has(letter);
    b.setAttribute('aria-pressed', String(pressed));
    b.tabIndex = pressed ? 0 : -1;
  }
}

function setupRuleFilter() {
  const letters = ['', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  $('rules-letters').replaceChildren(...letters.map((letter) => el('button', {
    type: 'button',
    class: 'letter',
    'data-letter': letter,
    text: letter || 'Todas',
    'aria-label': letter ? `Categorías con ${letter}` : 'Todas las categorías',
    onclick: () => {
      ruleFilter.letter = letter || null;
      applyRuleFilter();
    },
  })));
  $('rules-letters').addEventListener('keydown', (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const enabled = [...$('rules-letters').children].filter((b) => !b.disabled);
    const at = enabled.indexOf(document.activeElement);
    const step = keys[e.key];
    const next = step === 'first' ? enabled[0]
      : step === 'last' ? enabled.at(-1)
      : enabled[(at + step + enabled.length) % enabled.length];
    next?.focus();
  });
  $('rules-search').addEventListener('input', (e) => {
    ruleFilter.query = e.target.value;
    applyRuleFilter();
  });
}

function clearRuleFilter() {
  ruleFilter.query = '';
  ruleFilter.letter = null;
  $('rules-search').value = '';
}

function ruleRow(rule, i) {
  const filament = el('span', { class: 'filament', title: 'Arrastra para cambiar el orden' });
  filament.style.background = FILAMENTS[i % FILAMENTS.length];

  const name = el('input', {
    class: 'name-input',
    value: rule.name,
    'aria-label': `Nombre de la categoría ${i + 1}`,
    spellcheck: 'false',
  });
  const saveName = async () => {
    state.rules[i].name = name.value;
    const ok = await persistRules();
    updateLetters();
    kw.setAttribute('aria-label', `Nombres de filtrado de ${name.value.trim()}`);
    return ok;
  };
  name.addEventListener('change', () => {
    if (name.dataset.saving) return;
    saveName();
  });

  // Nombres de filtrado como etiquetas: se escribe uno, Enter, y el campo queda listo para otro.
  const kw = el('input', {
    class: 'kw-input',
    placeholder: 'Escribe un nombre y pulsa Enter',
    'aria-label': `Nombres de filtrado de ${rule.name}`,
    spellcheck: 'false',
  });
  const chips = el('span', { class: 'chips' });
  const setKeywords = (list, refocus = true) => {
    state.rules[i].keywords = list;
    drawChips();
    persistRules();
    if (refocus) kw.focus();
  };
  const drawChips = () => chips.replaceChildren(...state.rules[i].keywords.map((word, k) => el('span', { class: 'chip' }, [
    el('span', { text: word }),
    el('button', {
      type: 'button',
      class: 'chip-x',
      text: '×',
      title: 'Quitar',
      'aria-label': `Quitar ${word}`,
      onclick: () => setKeywords(state.rules[i].keywords.filter((_, j) => j !== k)),
    }),
  ])));
  drawChips();
  const commitWord = (refocus = true) => {
    if (!kw.value.trim()) {
      kw.value = '';
      return;
    }
    const next = window.Filter.addKeywords(state.rules[i].keywords, kw.value);
    kw.value = '';
    setKeywords(next, refocus);
  };
  kw.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitWord();
    } else if (e.key === 'Backspace' && kw.value === '' && state.rules[i].keywords.length) {
      if (e.repeat) return e.preventDefault(); // mantener la tecla no borra en cadena
      e.preventDefault();
      setKeywords(state.rules[i].keywords.slice(0, -1));
    }
  });
  kw.addEventListener('paste', () => setTimeout(() => { if (kw.value.includes(',')) commitWord(); }));
  // Al salir con texto pendiente se guarda, sin robar el foco a donde el usuario fue.
  kw.addEventListener('blur', () => { if (kw.value.trim()) commitWord(false); });
  name.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    name.dataset.saving = '1';
    kw.focus(); // de inmediato, para no perder lo que se escriba mientras se guarda
    const ok = await saveName();
    delete name.dataset.saving;
    if (!ok) return name.focus(); // nombre inválido: regresa para corregirlo
    // Si el guardado redibujó la lista (por ejemplo, al quitar espacios), seguir en la fila nueva.
    if (!kw.isConnected) {
      const fresh = $('rules').children[i]?.querySelector('.kw-input');
      if (fresh) {
        fresh.value = kw.value;
        fresh.focus();
      }
    }
  });
  const kwBox = el('div', { class: 'kw-box', onclick: (e) => { if (e.target === kwBox) kw.focus(); } }, [chips, kw]);

  const tools = el('div', { class: 'rule-tools' }, [
    el('button', { class: 'icon', title: 'Subir', 'aria-label': `Subir ${rule.name}`, text: '▲', onclick: () => moveRule(i, i - 1) }),
    el('button', { class: 'icon', title: 'Bajar', 'aria-label': `Bajar ${rule.name}`, text: '▼', onclick: () => moveRule(i, i + 1) }),
    el('button', { class: 'icon remove', title: 'Quitar', 'aria-label': `Quitar ${rule.name}`, text: '×', onclick: () => removeRule(i) }),
  ]);
  tools.children[0].disabled = i === 0;
  tools.children[1].disabled = i === state.rules.length - 1;

  const row = el('li', { class: 'rule', draggable: 'false' }, [filament, el('div', { class: 'rule-fields' }, [name, kwBox]), tools]);

  // Arrastrar solo desde la franja de color, para no estorbar a los campos de texto.
  filament.addEventListener('mousedown', () => row.setAttribute('draggable', 'true'));
  row.addEventListener('dragstart', (e) => {
    dragIndex = i;
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(i));
  });
  row.addEventListener('dragend', () => {
    row.setAttribute('draggable', 'false');
    row.classList.remove('dragging');
    dragIndex = null;
    document.querySelectorAll('.drop-before').forEach((n) => n.classList.remove('drop-before'));
  });
  row.addEventListener('dragover', (e) => {
    if (dragIndex === null) return;
    e.preventDefault();
    row.classList.add('drop-before');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop-before'));
  row.addEventListener('drop', (e) => {
    if (dragIndex === null) return;
    e.preventDefault();
    const to = dragIndex < i ? i - 1 : i;
    moveRule(dragIndex, to);
  });
  return row;
}

function moveRule(from, to) {
  if (to < 0 || to >= state.rules.length || from === to) return;
  const [r] = state.rules.splice(from, 1);
  state.rules.splice(to, 0, r);
  renderRules();
  persistRules();
}

function removeRule(i) {
  const r = state.rules[i];
  if (!confirm(`¿Quitar la categoría "${r.name}"? Los archivos que ya están en su carpeta no se mueven.`)) return;
  state.rules.splice(i, 1);
  renderRules();
  persistRules();
}

function addRule() {
  clearRuleFilter();
  const taken = new Set(state.rules.map((r) => r.name.toLowerCase()));
  let name = 'Nueva categoría';
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `Nueva categoría ${n}`;
  state.rules.push({ name, keywords: [] });
  renderRules();
  persistRules();
  const input = $('rules').lastElementChild.querySelector('.name-input');
  input.focus();
  input.select();
}

// "Mover a…" creó una categoría: se agrega a la lista local sin pisar ediciones aún no guardadas.
function addCategoryLocally(name) {
  if (!state.rules.some((r) => r.name.toLowerCase() === name.toLowerCase())) state.rules.push({ name, keywords: [] });
  renderRules();
}

// Guarda y devuelve si se pudo. Si mientras tanto hubo otra edición, no pisa la lista local:
// ese cambio ya va en su propio guardado.
async function persistRules() {
  const errorBox = $('rules-error');
  const before = JSON.stringify(state.rules);
  try {
    const saved = await api.saveRules(state.rules);
    errorBox.hidden = true;
    if (JSON.stringify(state.rules) !== before) return true;
    state.rules = saved;
    // Redibujar solo si el guardado cambió algo (espacios, palabras vacías), para no perder el foco.
    if (JSON.stringify(saved) !== before) renderRules();
    return true;
  } catch (err) {
    errorBox.textContent = `${cleanError(err)} No se guardó el cambio.`;
    errorBox.hidden = false;
    return false;
  }
}

/* ---------- Inicio ---------- */

async function init() {
  const cfg = await api.getConfig();
  state.baseDir = cfg.baseDir;
  state.rules = cfg.rules;
  showScreens();
  if (state.baseDir) showSection(cfg.lastSection);
  renderRules();
  renderBatch(await api.getLastBatch());
  api.onProgress(showProgress);

  $('choose-base').addEventListener('click', chooseBase);
  $('change-base').addEventListener('click', chooseBase);
  $('open-base').addEventListener('click', () => api.openBaseDir());
  $('add-rule').addEventListener('click', addRule);
  setupRuleFilter();
  applyRuleFilter();
  setupDrop();
  setupNav();
  setupSettings();
}

// Esperar a que carguen todos los scripts (nav, inicio, ajustes) antes de arrancar.
window.addEventListener('DOMContentLoaded', init);
