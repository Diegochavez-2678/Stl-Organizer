// Prueba de humo: abre la app real de Electron con datos aislados, acomoda archivos,
// edita categorías y deshace. Uso: npm run smoke [carpeta-de-capturas]
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const shots = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'organizador-smoke'));
fs.mkdirSync(shots, { recursive: true });

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-'));
  const userData = path.join(root, 'userData');
  const baseDir = path.join(root, 'Modelos 3D');
  const inbox = path.join(root, 'Descargas');
  fs.mkdirSync(userData);
  fs.mkdirSync(inbox);

  const launch = () => electron.launch({
    args: [path.join(__dirname, '..')],
    env: { ...process.env, ORGANIZADOR_USER_DATA: userData },
  });

  // 1. Primer arranque: pide carpeta base.
  let app = await launch();
  let page = await app.firstWindow();
  await page.waitForSelector('#setup:not([hidden])');
  await page.screenshot({ path: path.join(shots, '1-primer-arranque.png') });
  await app.close();

  // 2. Con carpeta base configurada.
  // Slicer falso (nunca se lanza un slicer real): existe al arrancar y se borra antes de "Abrir".
  const fakeSlicer = path.join(root, 'orca-falso.exe');
  fs.writeFileSync(fakeSlicer, '');
  fs.writeFileSync(path.join(userData, 'config.json'), JSON.stringify({
    baseDir, rules: require('../src/core/store').DEFAULT_RULES, slicerPaths: { orca: fakeSlicer }, preferredSlicer: 'orca',
  }));
  const names = ['Snoopy_casa.stl', 'voleiball_trofeo.3MF', 'cliker_teclado.stl', 'llavero_snoopy.stl',
    'Llavero luna.3mf', 'personalizado_ana.stl', 'pieza_rara.stl', 'leeme.txt'];
  const paths = names.map((n) => { const p = path.join(inbox, n); fs.writeFileSync(p, n); return p; });
  // Un STL real (cubo) para comprobar que la miniatura se dibuja.
  const cube = Buffer.alloc(84 + 50 * 12);
  cube.writeUInt32LE(12, 80);
  const V = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]]
    .forEach((t, i) => t.forEach((vi, k) => V[vi].forEach((c, j) => cube.writeFloatLE(c * 10, 84 + i * 50 + 12 + k * 12 + j * 4))));
  fs.writeFileSync(path.join(inbox, 'llavero_snoopy.stl'), cube);

  app = await launch();
  page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Abre en Inicio; Ordenar se elige en la barra lateral.
  await page.waitForSelector('#home:not([hidden])');
  assert.equal(await page.getAttribute('.nav-item.active', 'data-section'), 'inicio');
  await page.click('.nav-item[data-section="ordenar"]');
  await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.locator('.rule').count(), 5);
  await page.screenshot({ path: path.join(shots, '2-vacio.png') });

  // 3. Acomodar con la misma función que usa el soltar.
  await page.evaluate((ps) => runOrganize(ps), paths);
  await page.waitForSelector('.report h2');
  const title = await page.textContent('.report h2');
  assert.equal(title, '7 archivos acomodados');
  const exists = (...p) => fs.existsSync(path.join(baseDir, ...p));
  assert.ok(exists('Caricaturas', 'Snoopy_casa.stl'));
  assert.ok(exists('Caricaturas', 'llavero_snoopy.stl'));
  assert.ok(exists('Deporte', 'voleiball_trofeo.3MF'));
  assert.ok(exists('Clikers', 'cliker_teclado.stl'));
  assert.ok(exists('Llaveros', 'Llavero luna.3mf'));
  assert.ok(exists('Personalizados', 'personalizado_ana.stl'));
  assert.ok(exists('Sin clasificar', 'pieza_rara.stl'));
  assert.ok(fs.existsSync(path.join(inbox, 'leeme.txt')));
  await page.screenshot({ path: path.join(shots, '3-acomodado.png') });

  // 4. Nombre inválido muestra error y no guarda.
  const firstName = page.locator('.name-input').first();
  await firstName.fill('Cosa?');
  await firstName.press('Tab');
  await page.waitForSelector('#rules-error:not([hidden])');
  await page.screenshot({ path: path.join(shots, '4-error-categoria.png') });
  await firstName.fill('Caricaturas');
  await firstName.press('Tab');
  await page.waitForSelector('#rules-error', { state: 'hidden' });

  // 5. Nueva categoría persiste tras reiniciar.
  // Proporciones: la lista de categorías es más ancha que la cama.
  const widths = await page.evaluate(() => [document.querySelector('.rack').offsetWidth, document.querySelector('.bench').offsetWidth]);
  assert.ok(widths[0] > widths[1], `categorías (${widths[0]}) más anchas que la cama (${widths[1]})`);
  // Nombre, Enter y nombres de filtrado uno por uno con Enter.
  await page.click('#add-rule');
  await page.keyboard.type('Naves');
  await page.keyboard.press('Enter');
  for (const w of ['nave', 'ship', 'borrar']) {
    await page.keyboard.type(w);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Backspace');
  await page.keyboard.type('a, b, NAVE');
  await page.keyboard.press('Enter');
  const navesRow = page.locator('#rules .rule').last();
  assert.deepEqual(await navesRow.locator('.chip > span').allTextContents(), ['nave', 'ship', 'a', 'b']);
  await navesRow.locator('.chip-x[aria-label="Quitar a"]').click();
  await navesRow.locator('.chip-x[aria-label="Quitar b"]').click();
  // Salir del campo con texto pendiente: se guarda la etiqueta y el foco se va a donde se hizo clic.
  await navesRow.locator('.kw-input').click();
  await page.keyboard.type('pendiente');
  await page.click('#rules-search');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'rules-search', 'el foco no regresa al campo de etiquetas');
  assert.deepEqual(await navesRow.locator('.chip > span').allTextContents(), ['nave', 'ship', 'pendiente']);
  await navesRow.locator('.chip-x[aria-label="Quitar pendiente"]').click();
  // Pegar "x, y" crea las dos etiquetas al momento.
  await navesRow.locator('.kw-input').evaluate((inp) => { inp.focus(); inp.value = 'pegado1, pegado2'; inp.dispatchEvent(new Event('paste')); });
  await page.waitForFunction(() => [...document.querySelectorAll('#rules .rule:last-child .chip > span')].map((c) => c.textContent).includes('pegado2'));
  // Mantener Backspace (repetición de tecla) no borra etiquetas en cadena.
  await navesRow.locator('.kw-input').evaluate((inp) => {
    inp.focus();
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    for (let k = 0; k < 3; k++) inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', repeat: true, bubbles: true, cancelable: true }));
  });
  assert.deepEqual(await navesRow.locator('.chip > span').allTextContents(), ['nave', 'ship', 'pegado1'], 'una sola etiqueta borrada');
  await navesRow.locator('.chip-x[aria-label="Quitar pegado1"]').click();
  // Guardados que se cruzan no pierden etiquetas recién agregadas.
  const kept = await page.evaluate(async () => {
    const kws = () => state.rules.at(-1).keywords;
    kws().push('r1');
    const p1 = persistRules();
    kws().push('r2');
    const p2 = persistRules();
    await p1;
    kws().push('r3');
    await p2;
    const out = [...kws()];
    state.rules.at(-1).keywords = kws().filter((w) => !/^r\d$/.test(w));
    await persistRules();
    renderRules();
    return out;
  });
  assert.deepEqual(kept.slice(-3), ['r1', 'r2', 'r3'], 'guardados cruzados conservan la última edición');
  // Enter en un nombre inválido no avanza; al renombrar se actualizan las letras.
  const navesName = page.locator('#rules .rule').last().locator('.name-input');
  await navesName.fill('Mal?');
  await navesName.press('Enter');
  await page.waitForSelector('#rules-error:not([hidden])');
  assert.ok(await page.evaluate(() => document.activeElement?.classList.contains('name-input')), 'con nombre inválido el foco se queda en el nombre');
  await navesName.fill('Quesos');
  await navesName.press('Enter');
  await page.waitForSelector('#rules-error', { state: 'hidden' });
  assert.ok(await page.evaluate(() => document.activeElement?.classList.contains('kw-input')), 'Enter pasa a las etiquetas');
  assert.ok(!(await page.isDisabled('#rules-letters button[data-letter="Q"]')), 'la Q se habilita al renombrar');
  await page.locator('#rules .rule').last().locator('.name-input').fill('Naves');
  await page.locator('#rules .rule').last().locator('.name-input').press('Tab');
  await page.waitForTimeout(200);
  assert.ok(await page.isDisabled('#rules-letters button[data-letter="Q"]'), 'la Q se apaga al quitar Quesos');
  // Letras: una sola parada de Tab y flechas para moverse.
  assert.equal(await page.locator('#rules-letters button[tabindex="0"]').count(), 1, 'una sola letra en el orden de Tab');
  await page.focus('#rules-letters button[data-letter=""]');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.letter), 'C', 'la flecha salta letras apagadas');
  await page.waitForTimeout(300);
  const saved = JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8'));
  assert.deepEqual(saved.rules.at(-1), { name: 'Naves', keywords: ['nave', 'ship'] });
  await page.screenshot({ path: path.join(shots, '5-etiquetas.png') });

  // Buscar y filtrar por letra.
  const visibleRules = () => page.evaluate(() => [...document.querySelectorAll('#rules .rule:not([hidden]) .name-input')].map((i) => i.value));
  await page.fill('#rules-search', 'snoopy');
  assert.deepEqual(await visibleRules(), ['Caricaturas']);
  assert.ok(await page.isVisible('#rules-filter-note'));
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#rules .rule:not([hidden]) .rule-tools')).visibility), 'hidden');
  await page.fill('#rules-search', 'zzz');
  assert.ok(await page.isVisible('#rules-empty'));
  await page.fill('#rules-search', '');
  await page.click('#rules-letters button[data-letter="L"]');
  assert.deepEqual(await visibleRules(), ['Llaveros']);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#rules-letters button[data-letter="L"]')).color), 'rgb(255, 255, 255)');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#rules-letters button[data-letter="L"]')).backgroundColor), 'rgb(63, 90, 138)', 'letra elegida en Zafiro aunque el mouse esté encima');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#pick')).color), 'rgb(30, 43, 68)', 'Elegir archivos con texto oscuro');
  assert.ok(await page.isDisabled('#rules-letters button[data-letter="Q"]'));
  await page.screenshot({ path: path.join(shots, '5b-filtro-letra.png') });
  await page.click('#rules-letters button[data-letter=""]');
  assert.equal((await visibleRules()).length, await page.locator('#rules .rule').count());
  assert.ok(!(await page.isVisible('#rules-filter-note')));

  // 5b. Biblioteca, recientes, slicers y validación de rutas (IPC v2).
  const lib = await page.evaluate(() => window.api.scanLibrary());
  assert.equal(lib.files.length, 7, 'la biblioteca ve los 7 acomodados');
  assert.equal((await page.evaluate(() => window.api.recentFiles())).length, 7);
  const slicers = await page.evaluate(() => window.api.listSlicers());
  assert.equal(slicers.preferred, 'orca');
  assert.equal(slicers.list.find((x) => x.id === 'orca').source, 'manual');
  fs.rmSync(fakeSlicer);
  const someModel = lib.files[0].path;
  const openErr = await page.evaluate((f) => window.api.openInSlicer(f, 'orca').then(() => 'ok', (e) => e.message), someModel);
  assert.match(openErr, /No se encontró OrcaSlicer/);
  const revealErr = await page.evaluate(() => window.api.revealFile('C:\\Windows\\win.ini').then(() => 'ok', (e) => e.message));
  assert.notEqual(revealErr, 'ok', 'fuera de la base se rechaza');
  assert.match(await page.evaluate((f) => window.api.thumbUrl(f), someModel), /^thumb:\/\/f\/\?p=/);

  // 5b2. Mover por IPC: a otra carpeta, deshacer, nombre inválido.
  const folders = await page.evaluate(() => window.api.listFolders());
  assert.ok(folders.includes('Caricaturas') && folders.includes('Sin clasificar'), 'listFolders');
  assert.ok(folders.includes('Naves') && !fs.existsSync(path.join(baseDir, 'Naves')), 'categoría sin carpeta aparece como destino');
  const rara = path.join(baseDir, 'Sin clasificar', 'pieza_rara.stl');
  const toNaves = await page.evaluate((f) => window.api.moveFile(f, 'Naves'), rara);
  assert.ok(fs.existsSync(path.join(baseDir, 'Naves', 'pieza_rara.stl')), 'mover a categoría vacía crea su carpeta');
  await page.evaluate((m) => window.api.undoMove(m), toNaves);
  const mv = await page.evaluate((f) => window.api.moveFile(f, 'Llaveros'), rara);
  assert.ok(fs.existsSync(path.join(baseDir, 'Llaveros', 'pieza_rara.stl')) && !fs.existsSync(rara), 'movido por IPC');
  await page.evaluate((m) => window.api.undoMove(m), mv);
  assert.ok(fs.existsSync(rara), 'deshacer mover por IPC');
  const forged = await page.evaluate((f) => window.api.undoMove({ from: f.replace('pieza_rara', 'otra'), to: f }).then(() => 'ok', (e) => e.message), rara);
  assert.match(forged, /ya no se puede deshacer/, 'deshacer solo acepta movimientos reales');
  const conErr = await page.evaluate((f) => window.api.moveFile(f, 'CON').then(() => 'ok', (e) => e.message), rara);
  assert.match(conErr, /reservado de Windows/);

  // 5c. Inicio con resumen, enlace a Explorar y Ajustes.
  await page.click('.nav-item[data-section="inicio"]');
  await page.waitForSelector('#home .strand');
  assert.equal((await page.textContent('#home .total')).trim(), '7 modelos');
  assert.equal(await page.textContent('#home .strand .strand-name >> nth=0'), 'Caricaturas');
  assert.equal(await page.textContent('#home .strand .strand-count >> nth=0'), '2');
  assert.equal(await page.locator('#home .recent-item').count(), 7);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, '3b-inicio.png') });
  await page.click('#home .strand >> nth=0');
  await page.waitForSelector('#explore:not([hidden])');
  assert.equal(await page.getAttribute('.nav-item.active', 'data-section'), 'explorar');
  assert.equal(await page.getAttribute('#explore', 'data-category'), 'Caricaturas');
  // Explorar: filtros, búsqueda y miniatura dibujada.
  await page.waitForSelector('#explore .card');
  assert.equal(await page.locator('#explore .card').count(), 2, 'Caricaturas tiene 2');
  await page.click('#explore .cat[data-category=""]');
  await page.waitForFunction(() => document.querySelectorAll('#explore .card').length === 7);
  await page.fill('#explore-search', 'snoopy');
  await page.waitForFunction(() => document.querySelectorAll('#explore .card').length === 2);
  await page.fill('#explore-search', 'LLAVERO');
  await page.click('#explore .type-btn[data-type="3mf"]');
  await page.waitForFunction(() => document.querySelectorAll('#explore .card').length === 1);
  assert.match(await page.textContent('#explore .card'), /Llavero luna\.3mf/);
  await page.fill('#explore-search', 'zzz');
  await page.waitForSelector('#explore .explore-empty:has-text("Nada coincide")');
  await page.fill('#explore-search', '');
  await page.click('#explore .type-btn[data-type="all"]');
  await page.waitForFunction(() => document.querySelectorAll('#explore .card').length === 7);
  const cubeImg = page.locator('#explore .card:has-text("llavero_snoopy.stl") img');
  await page.waitForFunction(
    () => [...document.querySelectorAll('#explore .card')].some((c) => c.textContent.includes('llavero_snoopy.stl')
      && c.querySelector('img').complete && c.querySelector('img').naturalWidth > 0),
    null, { timeout: 10000 },
  );
  assert.match(await cubeImg.getAttribute('src'), /^thumb:/, 'el cubo usa su miniatura dibujada');
  assert.match(await page.textContent('#explore .card:has-text("llavero_snoopy.stl") .open-main'), /^Abrir en \S/);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(shots, '3d-explorar.png') });
  const palette = await page.evaluate(() => ({
    rail: getComputedStyle(document.querySelector('.sidebar')).backgroundColor,
    open: getComputedStyle(document.querySelector('#explore .open-main')).backgroundColor,
  }));
  assert.deepEqual(palette, { rail: 'rgb(63, 90, 138)', open: 'rgb(63, 90, 138)' }, 'paleta Zafiro');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#explore .search')).borderTopColor), 'rgb(94, 129, 177)', 'borde de campo en Mar (3:1)');

  // "Mover a…" desde la tarjeta: carpeta existente, deshacer, nombre inválido y carpeta nueva.
  const rc = '#explore .card:has-text("pieza_rara.stl")';
  // Dos tarjetas seguidas: solo queda un menú abierto; Escape lo cierra y devuelve el foco.
  await page.evaluate(() => { for (const b of [...document.querySelectorAll('#explore .move-btn')].slice(0, 2)) b.click(); });
  await page.waitForSelector('#explore .move-menu');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#explore .move-menu').count(), 1, 'un solo menú abierto');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#explore .move-menu').count(), 0);
  assert.ok(await page.evaluate(() => document.activeElement?.classList.contains('move-btn')), 'el foco vuelve a "Mover a…"');
  await page.click(`${rc} .move-btn`);
  await page.click(`${rc} .move-menu .move-to:has-text("Llaveros")`);
  const rulesBefore = await page.locator('#rules .rule').count();
  await page.waitForSelector('#toast:has-text("Movido a Llaveros")');
  assert.equal(await page.locator('#rules .rule').count(), rulesBefore, 'una carpeta existente no crea categoría');
  assert.ok(fs.existsSync(path.join(baseDir, 'Llaveros', 'pieza_rara.stl')));
  await page.click('#toast .toast-undo');
  await page.waitForSelector('#toast:has-text("Regresó a Sin clasificar")');
  assert.ok(fs.existsSync(rara));
  await page.waitForSelector(rc);
  await page.click(`${rc} .move-btn`);
  await page.click(`${rc} .move-menu .new-folder`);
  await page.fill('#new-folder-input', 'CON');
  await page.click(`${rc} .move-menu .create-move`);
  await page.waitForSelector(`${rc} .move-error:has-text("reservado")`);
  assert.ok(fs.existsSync(rara), 'con nombre inválido no se mueve');
  await page.evaluate(() => { state.rules[0].name = 'Cosa sin guardar?'; });
  await page.fill('#new-folder-input', 'Piezas raras');
  await page.screenshot({ path: path.join(shots, '3e-mover.png') });
  await page.click(`${rc} .move-menu .create-move`);
  await page.waitForSelector('#toast:has-text("Movido a Piezas raras")');
  // Una edición de categoría sin guardar (nombre inválido) sigue ahí tras "Crear y mover".
  assert.equal(await page.evaluate(() => state.rules[0].name), 'Cosa sin guardar?', 'no se pierde la edición local');
  assert.ok(fs.existsSync(path.join(baseDir, 'Piezas raras', 'pieza_rara.stl')));
  await page.evaluate(() => { state.rules[0].name = 'Caricaturas'; persistRules(); });
  const ruleNames = () => page.evaluate(() => [...document.querySelectorAll('#rules .name-input')].map((i) => i.value));
  assert.equal((await ruleNames()).at(-1), 'Piezas raras', 'la carpeta nueva aparece como categoría');
  assert.equal(JSON.parse(fs.readFileSync(path.join(userData, 'config.json'), 'utf8')).rules.at(-1).name, 'Piezas raras');
  await page.click('#toast .toast-undo');
  await page.waitForSelector('#toast:has-text("Regresó a Sin clasificar")');
  assert.ok(fs.existsSync(rara));
  await page.click('#open-settings');
  await page.waitForSelector('#settings .slicer');
  assert.equal(await page.locator('#settings .slicer').count(), 3);
  assert.match(await page.textContent('#settings .slicer[data-id="orca"]'), /No instalado/);
  await page.screenshot({ path: path.join(shots, '3c-ajustes.png') });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#settings', { state: 'hidden' });
  await page.click('.nav-item[data-section="ordenar"]');

  // 6. Deshacer (con un archivo cuyo lugar original quedó ocupado).
  assert.equal(await page.textContent('.undo'), 'Deshacer último acomodo');
  fs.writeFileSync(path.join(inbox, 'pieza_rara.stl'), 'otro');
  await page.click('.undo');
  await page.waitForSelector('.report h2:has-text("regresaron")');
  for (const p of paths) assert.ok(fs.existsSync(p), `no regresó ${p}`);
  assert.ok(fs.existsSync(path.join(inbox, 'pieza_rara (2).stl')));
  assert.match(await page.textContent('#report'), /pieza_rara \(2\)\.stl/);
  assert.match(await page.textContent('#report'), /1 regresó con otro nombre/);
  assert.equal((await page.textContent('#report')).includes('null'), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), true);
  await page.screenshot({ path: path.join(shots, '5-deshecho.png') });

  // 7. Lote grande con progreso visible.
  const big = path.join(root, 'grande');
  fs.mkdirSync(big);
  for (let i = 0; i < 1500; i++) fs.writeFileSync(path.join(big, `snoopy_${i}.stl`), 'x');
  const progressSeen = page.evaluate(() => new Promise((resolve) => {
    const stop = window.api.onProgress((d, t) => { if (d > 0 && d < t) { stop(); resolve(true); } });
    setTimeout(() => resolve(false), 60000);
  }));
  const shot = (async () => {
    await page.waitForSelector('#progress:not([hidden])');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, '6-durante-lote.png') });
  })();
  const running = page.evaluate((p) => runOrganize([p]), big);
  await page.waitForSelector('#progress:not([hidden])');
  await page.evaluate(() => runOrganize(['C:\otro.stl']));
  const busyErr = await page.evaluate((f) => window.api.moveFile(f, 'Llaveros').then(() => 'ok', (e) => e.message), rara);
  assert.match(busyErr, /acomodo en curso/);
  assert.match(await page.textContent('#notice'), /Espera a que termine/);
  await running;
  await shot;
  assert.match(await page.textContent('.report h2'), /^1,500 archivos acomodados$/);
  assert.equal(await progressSeen, true);
  assert.equal(fs.readdirSync(path.join(baseDir, 'Caricaturas')).length, 1500);

  // Explorar con 1 500 archivos: 300 tarjetas, botón para más, ventana fluida.
  await page.click('.nav-item[data-section="explorar"]');
  await page.click('#explore .cat[data-category=""]');
  await page.waitForFunction(() => document.querySelectorAll('#explore .card').length === 300);
  assert.match(await page.textContent('#explore .more'), /Mostrar 300 más/);
  const t0 = Date.now();
  await page.evaluate(() => 1);
  assert.ok(Date.now() - t0 < 1000, 'la ventana responde mientras se generan miniaturas');
  await page.click('#explore .more');
  await page.waitForFunction(() => document.querySelectorAll('#explore .card').length === 600);

  // Inicio con más de 10 categorías: muestra 10 y cuenta el resto.
  for (let i = 1; i <= 11; i++) {
    const d = path.join(baseDir, `Extra ${String(i).padStart(2, '0')}`);
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, `e${i}.stl`), 'x');
  }
  await page.click('.nav-item[data-section="inicio"]');
  await page.waitForSelector('#home .strands-more');
  assert.equal(await page.locator('#home .strand').count(), 10);
  assert.match(await page.textContent('#home .strands-more'), /y 2 categorías más/);
  await page.screenshot({ path: path.join(shots, '7-inicio-top10.png') });
  await page.click('.nav-item[data-section="ordenar"]');

  assert.deepEqual(errors, []);
  await app.close();

  // 8. Al reiniciar abre la última sección usada (Ordenar).
  app = await launch();
  page = await app.firstWindow();
  await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.getAttribute('.nav-item.active', 'data-section'), 'ordenar');
  await app.close();
  console.log('SMOKE OK — capturas en', shots);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
