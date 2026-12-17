# Organizador v2 (Inicio, Explorar, vistas previas, slicers) — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir a la app Electron existente las secciones Inicio y Explorar, miniaturas para todos los modelos, apertura en slicers, ajustes, y publicar la v2.0.0 en GitHub.

**Architecture:** Lógica pura nueva en `src/core/` (biblioteca, historial, slicers, mallas, miniaturas de 3MF, caché) probada con `node:test`. El proceso principal la expone por IPC y sirve miniaturas por un protocolo propio `thumb://`, dibujándolas con three.js en una ventana oculta. La interfaz se divide en un script por sección.

**Tech Stack:** Node 26, Electron 45, `fflate` (ZIP de 3MF, en main), `three` (dibujo en ventana oculta), `node:test`, Playwright (`scripts/smoke.js`).

**Spec:** `docs/superpowers/specs/2026-12-16-biblioteca-y-slicers-design.md` (y v1: `docs/superpowers/specs/2026-12-05-organizador-modelos-3d-design.md`)

## Global Constraints

- Solo `.stl` y `.3mf` (sin distinguir mayúsculas) en la biblioteca.
- Los archivos de modelo solo se leen; nunca se escriben ni mueven fuera de Ordenar.
- Seguridad: `contextIsolation`, `sandbox`, CSP; la interfaz no lee disco; todo por IPC.
- Interfaz en español; lenguaje visual de v1 (Bahnschrift, cama PEI, colores de filamento).
- Prioridad de slicers: Bambu Studio → OrcaSlicer → Anycubic Slicer.
- Miniaturas: 3MF propia (solo `Metadata/plate_1.png`, `Metadata/thumbnail.png`, `Metadata/top_1.png`, `Auxiliaries/.thumbnails/thumbnail_middle.png`, en ese orden); si no, malla dibujada isométrica, color neutro, fondo transparente; >150 MB o ilegible → ícono genérico.
- Caché de miniaturas por ruta + tamaño + mtime, en `userData/thumbs/`.
- Historial de acomodos: máximo 500 registros.
- `Sin clasificar` = carpeta de v1; archivos en la raíz de la base = categoría `Sin categoría`.
- Versión `2.0.0`.
- Tras el commit de cada tarea, con `npm test` y `npm run smoke` en verde: `git push origin main` (el primero con `-u`). Si Windows pide iniciar sesión en GitHub, lo hace Diego.

## Review Focus

1. Dos modelos con el mismo nombre en categorías distintas: Explorar muestra ambos y "Abrir"/"Mostrar en carpeta" usan la ruta de la tarjeta (Task 1, filtro conserva rutas).
2. Búsqueda con acentos o mayúsculas (`"LLÁVE"`) encuentra `llavero_luna.3mf` (Task 1).
3. STL/3MF truncado o corrupto: ícono genérico, sin colgar la cola de miniaturas (Task 5).
4. Malla enorme: la geometría enviada a dibujar se limita a 300 000 triángulos (Task 5).
5. El `.exe` del slicer desaparece después de detectarlo: mensaje "No se encontró <slicer> en <ruta>" (Task 4).

---

### Task 1: Biblioteca (lectura, resumen, filtros)

**Files:**
- Create: `src/core/library.js`, `src/core/filter.js`
- Modify: `src/core/match.js` (usa `normalize` de `filter.js`)
- Test: `test/library.test.js`

**Interfaces:**
- Consumes: `isAllowed` (`src/core/scan.js`), `UNCATEGORIZED` (`src/core/match.js`).
- Produces:
  - `src/core/filter.js`: módulo sin dependencias de Node, cargable en Node (`module.exports`) y en la interfaz como script clásico (asigna `window.Filter`): exporta `normalize` (movida desde `match.js`, que la reexporta) y `filterFiles` (abajo).
  - `NO_CATEGORY = 'Sin categoría'`
  - `LibFile = { path: string, name: string, ext: 'stl'|'3mf', size: number, mtimeMs: number, category: string, subfolder: string|null }` — `subfolder` = ruta relativa entre la carpeta de categoría y el archivo (ej. `'Snoopy set'` o `'a\\b'`), `null` si está directo en la categoría.
  - `scanLibrary(baseDir: string, fsImpl = fs.promises): Promise<{ files: LibFile[], unreadable: string[] }>` — recursivo; carpetas ilegibles van a `unreadable`.
  - `summarize(files: LibFile[]): { category: string, count: number }[]` — de mayor a menor; empates por nombre A-Z.
  - `filterFiles` (en `filter.js`, reexportada por `library.js`): `filterFiles(files: LibFile[], { category?: string|null, query?: string, type?: 'all'|'stl'|'3mf', sort?: 'recent'|'name'|'size' }): LibFile[]` — `query` normalizado contra `name` normalizado (subcadena); `recent` = mtime desc, `name` = A-Z por `normalize`, `size` = desc.

- [ ] **Step 1: Failing tests** (carpeta temporal con `Caricaturas/snoopy.stl`, `Caricaturas/Snoopy set/parte1.STL`, `Llaveros/llavero_luna.3mf`, `Llaveros/snoopy.stl`, `Sin clasificar/x.stl`, `raiz.stl`, `Llaveros/nota.txt`):
  - `scanLibrary` devuelve 6 archivos; `nota.txt` no aparece; `parte1.STL` tiene `ext: 'stl'`, `category: 'Caricaturas'`, `subfolder: 'Snoopy set'`; `raiz.stl` tiene `category: NO_CATEGORY`, `subfolder: null`.
  - Con `fsImpl` cuyo `readdir` lanza `EPERM` para `Llaveros` → `unreadable` contiene esa ruta y los demás archivos sí salen.
  - `summarize` → `[{Caricaturas,2},{Llaveros,2},{Sin categoría,1},{Sin clasificar,1}]`.
  - `filterFiles(files, { query: 'LLÁVE' })` → solo `llavero_luna.3mf`.
  - `filterFiles(files, { query: 'snoopy' })` → 3 archivos con 3 rutas distintas (ambos `snoopy.stl` conservan su `path`).
  - `filterFiles(files, { category: 'Llaveros', type: '3mf' })` → solo `llavero_luna.3mf`.
  - `filterFiles(files, { sort: 'size' })` ordena por tamaño desc (escribir contenidos de distinto largo).
- [ ] **Step 2:** `npm test` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar `src/core/filter.js` y `src/core/library.js`; `match.js` importa `normalize` de `filter.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: biblioteca con resumen y filtros`; `npm run smoke` verde; `git push -u origin main` (primera subida, con todo el historial).

### Task 2: Historial de acomodos

**Files:**
- Create: `src/core/history.js`
- Modify: `src/main/main.js` (handlers `organize` y `undo`)
- Test: `test/history.test.js`

**Interfaces:**
- Consumes: `Batch`/`Result` de v1 (`organize`, `undoBatch`); escritura en fila de `store.js` (exportar su `writeJson` como `writeJsonQueued(file, value)`).
- Produces:
  - `HISTORY_LIMIT = 500`
  - `loadHistory(file): Promise<{ path: string, date: string }[]>` — más reciente primero; archivo ausente/corrupto → `[]`.
  - `recordMoves(file, results: Result[], date: string): Promise<void>` — agrega los `moved` (`to`) al principio, recorta a 500.
  - `forgetPaths(file, paths: string[]): Promise<void>` — quita esas rutas (sin distinguir mayúsculas).
  - `recentFiles(history, files: LibFile[], n = 10): (LibFile & { addedAt: string })[]` — solo los que existen en `files`, en orden del historial.

- [ ] **Step 1: Failing tests:** `loadHistory` sin archivo → `[]`; `recordMoves` con 2 `moved` y 1 `ignored` → 2 entradas, la del lote más nuevo primero tras dos llamadas; 600 movidos → 500 entradas; `forgetPaths(['C:\\M\\X\\A.STL'])` quita `c:\\m\\x\\a.stl`; `recentFiles` descarta rutas que ya no están en `files` y respeta `n`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar; en `main.js`, tras `organize` llamar `recordMoves(HISTORY(), batch.results, batch.date)`; tras `undo`, `forgetPaths(HISTORY(), <from de los resultados moved>)`. `HISTORY = () => dataFile('history.json')`.
- [ ] **Step 4:** `npm test` → PASS; `npm run smoke` → `SMOKE OK`.
- [ ] **Step 5:** Commit `feat: historial de acomodos`.

### Task 3: Configuración v2

**Files:**
- Modify: `src/core/store.js`
- Test: `test/store.test.js`

**Interfaces:**
- Produces: `loadConfig` devuelve además `slicerPaths: { [id: string]: string }` (default `{}`), `preferredSlicer: string|null` (default `null`), `lastSection: 'inicio'|'ordenar'|'explorar'` (default `'inicio'`); `saveConfig` los persiste. Valores de tipo inválido en el JSON → su default (no se pierde el resto).

- [ ] **Step 1: Failing tests:** config sin esos campos → defaults; guardar y cargar con `slicerPaths: { orca: 'D:\\Orca\\orca-slicer.exe' }`, `preferredSlicer: 'orca'`, `lastSection: 'explorar'` → iguales; `lastSection: 'otra'` → `'inicio'`; `slicerPaths: 5` → `{}`; la prueba existente "guardar y cargar devuelve lo mismo" se actualiza al nuevo objeto completo.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: configuración de slicers y sección`.

### Task 4: Slicers (detección y apertura)

**Files:**
- Create: `src/core/slicers.js`, `src/main/uninstall-entries.js`
- Test: `test/slicers.test.js`

**Interfaces:**
- Produces (`src/core/slicers.js`):
  - `SLICERS = [{ id: 'bambu', name: 'Bambu Studio', match: /bambu studio/i, defaultPath: 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe' }, { id: 'orca', name: 'OrcaSlicer', match: /orcaslicer|orca slicer/i, defaultPath: 'C:\\Program Files\\OrcaSlicer\\orca-slicer.exe' }, { id: 'anycubic', name: 'Anycubic Slicer', match: /anycubic\s*slicer/i, defaultPath: 'C:\\Program Files\\AnycubicSlicerNext\\AnycubicSlicerNext.exe' }]`
  - `SlicerInfo = { id, name, path: string|null, source: 'manual'|'detectado'|null }`
  - `detectSlicers({ entries: { DisplayName: string, DisplayIcon?: string, InstallLocation?: string }[], manualPaths: {[id]: string}, exists: (p: string) => boolean }): SlicerInfo[]` — por slicer, en orden de `SLICERS`: ruta manual existente → `manual`; si no, `.exe` de `DisplayIcon` (sin `,0` final) o `InstallLocation` de la entrada que coincide con `match`, si existe → `detectado`; si no, `defaultPath` si existe → `detectado`; si no, `path: null`.
  - `preferredSlicer(list: SlicerInfo[], preferredId: string|null): SlicerInfo|null` — el preferido si tiene ruta; si no, el primero con ruta.
  - `launchSlicer(slicer: SlicerInfo, filePath: string, { exists, spawn }): void` — si `!exists(slicer.path)` lanza `Error('No se encontró ' + name + ' en ' + path + '.')`; llama `spawn(path, [filePath], { detached: true, stdio: 'ignore' })` y `unref()` al hijo.
- Produces (`src/main/uninstall-entries.js`): `readUninstallEntries(): Promise<Entry[]>` — ejecuta PowerShell `Get-ItemProperty` sobre las 3 ramas `Uninstall` (HKLM, HKLM WOW6432Node, HKCU) con `ConvertTo-Json`; error → `[]`.

- [ ] **Step 1: Failing tests:** con entradas `{DisplayName:'Bambu Studio', DisplayIcon:'C:\\Program Files\\Bambu Studio\\bambu-studio.exe'}` y `{DisplayName:'AnycubicSlicerNext 2.0.0.7', DisplayIcon:'C:\\Program Files\\AnycubicSlicerNext\\AnycubicSlicerNext.exe,0'}` y `exists` que acepta esas dos rutas → bambu y anycubic `detectado`, orca `null`; ruta manual de orca existente → orca `manual`; ruta manual inexistente → se ignora; `preferredSlicer(list, null)` → bambu; `preferredSlicer(list, 'anycubic')` → anycubic; `preferredSlicer(list, 'orca')` con orca sin ruta → bambu; `launchSlicer` con spawn falso recibe `(path, [file], {detached:true, stdio:'ignore'})`; con `exists` false lanza `/No se encontró Bambu Studio en/`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar ambos archivos.
- [ ] **Step 4:** `npm test` → PASS; `node -e "require('./src/main/uninstall-entries').readUninstallEntries().then(e=>console.log(e.filter(x=>/Bambu|Anycubic/.test(x.DisplayName)).length))"` → `2`.
- [ ] **Step 5:** Commit `feat: detección y apertura de slicers`.

### Task 5: Mallas STL/3MF

**Files:**
- Create: `src/core/mesh.js`
- Test: `test/mesh.test.js` (fixtures generados en la prueba: cubo de 12 triángulos en STL binario, STL ASCII y 3MF con `fflate.zipSync`)
- Modify: `package.json` (`npm i fflate`)

**Interfaces:**
- Produces:
  - `MAX_TRIANGLES = 300000`
  - `parseStl(buf: Buffer): Float32Array` — binario si `84 + 50*n === buf.length` (n = uint32 en 80), si no ASCII (`vertex x y z`); posiciones xyz por vértice (9 floats por triángulo). Buffer corrupto → `Error('malla ilegible')`.
  - `parse3mfMesh(buf: Buffer): Float32Array` — todos los `*.model` del ZIP; `<vertex x y z>` y `<triangle v1 v2 v3>` por `<mesh>`; sin triángulos → `Error('malla ilegible')`. Sin aplicar transformaciones de `<build>` (miniatura aproximada; decisión de diseño).
  - `decimate(pos: Float32Array, max = MAX_TRIANGLES): Float32Array` — si hay más de `max` triángulos, toma uno de cada `ceil(n/max)`.
  - `readMesh(filePath: string): Promise<Float32Array>` — por extensión, ya decimada.

- [ ] **Step 1: Failing tests:** cubo binario → `length === 108`; cubo ASCII → 108 y mismos valores; 3MF con 8 vértices/12 triángulos → 108; 3MF con objeto en `3D/Objects/obj_1.model` también se lee; buffer de 10 bytes y ZIP sin triángulos → rechazan con `/malla ilegible/`; `decimate` de 1 000 triángulos con `max=100` → 100 triángulos (900 floats); STL binario truncado (largo no cuadra y no es ASCII) → error.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: lectura de mallas STL y 3MF`.

### Task 6: Miniatura propia del 3MF y caché

**Files:**
- Create: `src/core/thumbs.js`
- Test: `test/thumbs.test.js`

**Interfaces:**
- Produces:
  - `THUMB_CANDIDATES = ['Metadata/plate_1.png', 'Metadata/thumbnail.png', 'Metadata/top_1.png', 'Auxiliaries/.thumbnails/thumbnail_middle.png']`
  - `MAX_RENDER_BYTES = 150 * 1024 * 1024`
  - `readEmbeddedThumbnail(filePath: string): Promise<Buffer|null>` — primer candidato presente (comparación sin mayúsculas); ZIP ilegible → `null`.
  - `cacheKey(path: string, size: number, mtimeMs: number): string` — sha1 hex de `path.toLowerCase() + '|' + size + '|' + mtimeMs`.
  - `cachePath(dir: string, key: string): string` → `dir/key.png`.

- [ ] **Step 1: Failing tests:** 3MF con `Metadata/pick_1.png` y `Metadata/plate_1.png` → devuelve el de `plate_1`; con solo `Metadata/pick_1.png` → `null`; con `metadata/Thumbnail.png` → lo devuelve; archivo no-ZIP → `null`; `cacheKey` cambia si cambia `mtimeMs` y no cambia por mayúsculas de la ruta.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar con `fflate.unzipSync` (filtro por nombre para no descomprimir todo).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: miniatura propia de 3MF y clave de caché`.

### Task 7: Servicio de miniaturas (protocolo + dibujo oculto)

**Files:**
- Create: `src/main/thumbnailer.js`, `src/renderer/thumb/thumb.html`, `src/renderer/thumb/thumb.js`, `src/renderer/icons/stl.svg`, `src/renderer/icons/3mf.svg`, `scripts/thumb-check.js`
- Modify: `src/main/main.js`, `package.json` (`npm i three`)

**Interfaces:**
- Consumes: `readEmbeddedThumbnail`, `cacheKey`, `cachePath`, `MAX_RENDER_BYTES` (Task 6), `readMesh` (Task 5).
- Produces:
  - Protocolo `thumb` registrado como privilegiado (`standard`, `secure`) antes de `ready`; URL `thumb://f/?p=<encodeURIComponent(ruta)>` → PNG (`image/png`) o SVG genérico por tipo (`image/svg+xml`) si falla o pasa de 150 MB. Solo sirve rutas `.stl`/`.3mf` dentro de la carpeta base actual; cualquier otra → 404.
  - `createThumbnailer({ cacheDir, getBaseDir }): { handle(request): Promise<Response> }` con cola de 2 trabajos simultáneos y deduplicación por clave.
  - Ventana oculta (`show: false`, sandbox, preload propio mínimo) que carga `thumb.html`; recibe `Float32Array` por IPC, dibuja con three.js en canvas 256×256 (cámara ortográfica isométrica encuadrando la caja, `MeshStandardMaterial` color `#9aa3ab`, luz ambiente + direccional, fondo transparente) y devuelve `canvas.toDataURL('image/png')`.
  - CSP de `index.html`: añadir `img-src 'self' thumb:`.

- [ ] **Step 1:** `scripts/thumb-check.js`: con Playwright abre la app con datos aislados, crea un STL de cubo y un 3MF con `plate_1.png` en la base, carga en la página `<img src="thumb://f/?p=...">` y comprueba `naturalWidth === 256` para el STL y el tamaño del PNG embebido para el 3MF; una ruta fuera de la base da error de carga. Ejecutar → FAIL.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `node scripts/thumb-check.js` → `THUMBS OK`; segunda ejecución sobre el mismo archivo crea 0 PNG nuevos en `thumbs/`.
- [ ] **Step 4:** `npm test` y `npm run smoke` → verdes. Commit `feat: servicio de miniaturas`.

### Task 8: IPC v2 y preload

**Files:**
- Modify: `src/main/main.js`, `src/main/preload.js`

**Interfaces:**
- Produces en `window.api` (además de v1):
  - `scanLibrary(): Promise<{ files: LibFile[], unreadable: string[] }>`
  - `recentFiles(): Promise<(LibFile & {addedAt})[]>`
  - `listSlicers(): Promise<{ list: SlicerInfo[], preferred: string|null }>`
  - `chooseSlicerPath(id): Promise<SlicerInfo[]>` (diálogo `.exe`), `clearSlicerPath(id)`, `setPreferredSlicer(id)`
  - `openInSlicer(filePath, slicerId): Promise<void>` — valida que `filePath` sea `.stl/.3mf` dentro de la base.
  - `revealFile(filePath): Promise<void>` — `shell.showItemInFolder`, misma validación.
  - `setLastSection(section)`
  - `thumbUrl(filePath): string` — construye la URL `thumb://` (sin IPC).
- Detección de slicers al arrancar y al cambiar rutas (cache en memoria).

- [ ] **Step 1:** Extender `scripts/smoke.js` (antes del paso de deshacer): `scanLibrary()` devuelve los 7 acomodados; `recentFiles()` devuelve 7; `openInSlicer` con un slicer configurado a ruta inexistente rechaza con `/No se encontró/`; `revealFile('C:\\Windows\\win.ini')` rechaza. Ejecutar → FAIL.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `npm run smoke` → `SMOKE OK`; `npm test` → verde.
- [ ] **Step 4:** Commit `feat: IPC de biblioteca, slicers y archivos`.

### Task 9: Navegación, Inicio y Ajustes

**Files:**
- Create: `src/renderer/nav.js`, `src/renderer/home.js`, `src/renderer/settings.js`, `src/renderer/colors.js`
- Modify: `src/renderer/index.html`, `src/renderer/styles.css`, `src/renderer/app.js` (queda como sección Ordenar + arranque)

**Interfaces:**
- Consumes: API de Task 8.
- Produces: `colorForCategory(name: string, rules: Rule[]): string` en `colors.js` — color de la regla si existe; `'Sin clasificar'` → `#9aa3ab`; otro → paleta `FILAMENTS[hash(nombre) % 8]` (hash djb2 del nombre normalizado). `showSection(id, opts?)` en `nav.js`; `opts.category` se pasa a Explorar.

Usar la skill `frontend-design` manteniendo el lenguaje visual de v1. Inicio según el boceto del spec (total, barras por categoría clicables, 10 recientes con miniatura, estados vacíos). Ajustes como panel lateral desde el engrane: carpeta base (ver/cambiar/abrir) y lista de slicers ("Detectado en …" / "No instalado" + "Elegir .exe" / "Quitar ruta manual", radio de preferido).

- [ ] **Step 1:** Añadir a `scripts/smoke.js`: al abrir, la sección activa es Inicio; muestra "7 modelos"; la primera barra es Caricaturas con 2; clic en ella → Explorar activo con Caricaturas seleccionada; abrir Ajustes muestra 3 slicers y "No instalado" en OrcaSlicer (con `slicerPaths` vacío y sin Orca en el PC de prueba); al reiniciar abre la última sección. Ejecutar → FAIL.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `npm run smoke` → `SMOKE OK`; revisar capturas de Inicio y Ajustes.
- [ ] **Step 4:** Commit `feat: navegación, Inicio y Ajustes`.

### Task 10: Explorar

**Files:**
- Create: `src/renderer/explore.js`
- Modify: `src/renderer/index.html`, `src/renderer/styles.css`

**Interfaces:**
- Consumes: `window.Filter.filterFiles` (`src/core/filter.js` de Task 1, cargado en `index.html` como `<script src="../core/filter.js">`) sobre los `files` de `scanLibrary()`; `thumbUrl`, `openInSlicer`, `revealFile`, `listSlicers` (Task 8); `colorForCategory`, `showSection` (Task 9).
- Produces: sección Explorar — columna de categorías con conteo ("Todas" arriba), buscador (filtra al escribir), Todos/STL/3MF, orden Recientes/Nombre/Tamaño, cuadrícula de tarjetas (`<img loading="lazy" src=thumbUrl>`, nombre, tipo, tamaño, subcarpeta), botón "Abrir en <preferido>" con menú de los demás instalados, "Mostrar en carpeta", "Configurar slicer" si no hay ninguno, botón "Actualizar". Se dibujan las primeras 300 tarjetas y un botón "Mostrar 300 más"; tarjetas con `content-visibility: auto`. Estados vacíos: biblioteca vacía y "Nada coincide con tu búsqueda".

- [ ] **Step 1:** Añadir a `scripts/smoke.js`: Explorar con "Todas" muestra 7 tarjetas; escribir `snoopy` → 2; tipo 3MF → 1; la tarjeta de `llavero_snoopy.stl` muestra imagen cargada (`naturalWidth > 0`) en < 10 s; con 1 500 archivos (paso de lote grande) la vista muestra 300 tarjetas y "Mostrar 300 más"; la ventana responde (`page.evaluate(() => 1)` en < 1 s) mientras se generan miniaturas. Ejecutar → FAIL.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `npm run smoke` → `SMOKE OK`; revisar captura de Explorar con miniaturas.
- [ ] **Step 4:** Commit `feat: sección Explorar`.

### Task 11: Versión 2.0.0, README y publicación

**Files:**
- Create: `README.md`
- Modify: `package.json` (`"version": "2.0.0"`, `build.files` incluye `src/**/*`; dependencias `three` y `fflate` en `dependencies`)

- [ ] **Step 1:** README en español según el spec (qué hace, captura en `docs/captura.png`, requisitos, `npm ci` + `node node_modules/electron/install.js`, `npm start`, `npm test`, `npm run smoke`, `npm run dist`).
- [ ] **Step 2:** `npm run dist` → `dist/Organizador de modelos 3D Setup 2.0.0.exe`; abrir `dist/win-unpacked/…exe` con Playwright y comprobar que Explorar muestra miniatura de un STL (asar incluye `three`).
- [ ] **Step 3:** `npm test` y `npm run smoke` verdes; commit `release: v2.0.0`; `git push -u origin main` → la rama aparece en `Diegochavez-2678/Stl-Organizer`.
