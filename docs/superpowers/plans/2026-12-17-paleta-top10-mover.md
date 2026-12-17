# Paleta azul, Inicio top 10 y "Mover a…" — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pasar la app a la paleta azul de Diego, limitar "Por categoría" de Inicio a 10 y permitir mover cada archivo a otra carpeta (existente o nueva) con Deshacer.

**Architecture:** Lógica nueva en `src/core/` (validar nombre de carpeta, mover dentro de la base, listar carpetas, top de categorías, historial que sigue al archivo) probada con `node:test`; IPC en `main.js` bajo el candado `runExclusive`; interfaz en `explore.js`/`home.js`; colores solo en `styles.css`.

**Tech Stack:** Node 26, Electron 45, `node:test`, Playwright (`scripts/smoke.js`).

**Spec:** `docs/superpowers/specs/2026-12-17-paleta-top10-mover-design.md`

## Global Constraints

- Paleta: Cielo `#C1F0F6`, Celeste `#9FCEE3`, Lavanda gris `#7FA3C8`, Mar `#5E81B1`, Zafiro `#3F5A8A`. Texto blanco solo sobre Zafiro. Texto ≈ `#1E2B44`, secundario ≈ `#4A5D7E`, fondo ≈ `#EEF9FB`.
- Colores de filamento por categoría (`colors.js`) no cambian.
- Mover nunca reemplaza: choque de nombre → `nombre (2).ext` (`moveToUnique`).
- Solo `.stl`/`.3mf` dentro de la carpeta base, solo hacia carpetas de primer nivel dentro de ella.
- Nombre de carpeta nueva: mismas reglas que las categorías (sin `< > : " / \ | ? *` ni control, sin punto final, no vacío, no `CON`/`PRN`/`AUX`/`NUL`/`COM1-9`/`LPT1-9`). "Sin clasificar" sí se permite como destino.
- Mover usa el mismo candado que Ordenar ("Ya hay un acomodo en curso.").
- Interfaz en español. Versión `2.1.0`.
- Tras cada tarea, con `npm test` y `npm run smoke` en verde: commit y `git push origin main`.

## Review Focus

1. Destino con un archivo del mismo nombre → `x (2).stl`, el original intacto (Task 1, prueba incluida).
2. Nombre de carpeta con `..\x`, `a/b`, `CON`, `nota.` o vacío → error en español, nada se crea (Task 1, prueba incluida).
3. Mover mientras Ordenar acomoda un lote → rechazo "Ya hay un acomodo en curso." (Task 2, smoke).
4. Archivo abierto en otro programa (EBUSY) al mover → mensaje de `friendlyError` (Task 2, usa `friendlyError`).
5. Deshacer cuando el lugar original ya está ocupado → vuelve como `(2)`, nunca reemplaza (Task 1, prueba incluida).

---

### Task 1: Lógica de mover, carpetas y top de categorías

**Files:**
- Create: `src/core/relocate.js`, `test/relocate.test.js`
- Modify: `src/core/store.js` (extraer `validateFolderName`), `src/core/filter.js` (añadir `summarize`, `topCategories`), `src/core/library.js` (reexporta `summarize` de filter, añade `listFolders`), `src/core/history.js` (añade `renamePath`), tests `test/store.test.js`, `test/library.test.js`, `test/history.test.js`

**Interfaces (Produces):**
- `validateFolderName(name: string): string` — devuelve el nombre recortado o lanza `Error` en español. `sanitizeRules` lo usa (y además rechaza "Sin clasificar" y repetidos, como hoy).
- `relocateFile(filePath, baseDir, folder, fsImpl?) → Promise<{ from, to, folder, renamed: boolean }>` — valida modelo dentro de la base (`insideBase` + extensión), `validateFolderName(folder)`, crea `baseDir/folder` si no existe, `moveToUnique`. Si `dirname(filePath)` ya es esa carpeta lanza `Error('El archivo ya está en <folder>.')`.
- `returnFile(to, from, baseDir, fsImpl?) → Promise<{ from: to, to: string, renamed }>` — deshacer: mueve `to` de regreso a `dirname(from)` con `moveToUnique(…, basename(from))`; ambos dentro de la base.
- `listFolders(baseDir) → Promise<string[]>` — carpetas de primer nivel, orden alfabético `es`.
- `summarize(files) → {category, count}[]` y `topCategories(files, n = 10) → { shown, rest }` en `filter.js` (UMD, `window.Filter`).
- `renamePath(historyFile, from, to) → Promise<void>` — reemplaza la ruta en el historial (sin distinguir mayúsculas), conserva la fecha.
- `insideBase`/`isModel` se mueven de `src/main/thumbnailer.js` a `src/core/relocate.js` (thumbnailer y main los importan de ahí).

- [ ] **Step 1: Pruebas que fallan** en `test/relocate.test.js`:
  - mueve `Sin clasificar/x.stl` a `Llaveros` → existe `Llaveros/x.stl`, no existe el origen, `renamed === false`.
  - destino con `x.stl` → resultado `Llaveros/x (2).stl`, el `x.stl` previo sin cambios, `renamed === true`.
  - carpeta nueva `Piezas raras` se crea.
  - subcarpeta: `Caricaturas/Set/a.stl` a `Caricaturas` → va a `Caricaturas/a.stl` (no lanza "ya está").
  - mismo lugar `Llaveros/x.stl` a `Llaveros` → rechaza `/ya está en Llaveros/`.
  - rechaza nombres `'..\\x'`, `'a/b'`, `'CON'`, `'nota.'`, `'  '`; rechaza `.txt`; rechaza archivo fuera de la base; tras cada rechazo no se creó ninguna carpeta nueva.
  - `returnFile` devuelve el archivo; si el origen quedó ocupado vuelve como `x (2).stl`.
  - `listFolders` lista solo carpetas, ordenadas.
  - En `library.test.js`: `topCategories` con 12 categorías → `shown.length === 10`, `rest === 2`, orden de mayor a menor; con 3 → `rest === 0`.
  - En `history.test.js`: `renamePath` cambia la ruta y conserva la fecha.
  - En `store.test.js`: `validateFolderName(' Naves ') === 'Naves'`; `'Sin clasificar'` permitido.
- [ ] **Step 2:** `npm test` → FAIL (módulos y funciones no existen).
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → todo verde; `npm run smoke` y `npm run thumbs` → OK.
- [ ] **Step 5:** Commit `feat: mover archivos entre carpetas (lógica)` y push.

### Task 2: IPC de mover

**Files:**
- Modify: `src/main/main.js`, `src/main/preload.js`, `scripts/smoke.js`

**Interfaces:**
- Consumes: Task 1.
- Produces en `window.api`: `listFolders(): Promise<string[]>`, `moveFile(filePath, folder): Promise<{from,to,folder,renamed}>`, `undoMove(move): Promise<{from,to,renamed}>`.
- Ambos movimientos van dentro de `runExclusive`; actualizan el historial con `renamePath`; los errores pasan por `friendlyError` cuando tienen `code`.

- [ ] **Step 1:** Smoke (antes de "Deshacer" del paso 6): `listFolders()` incluye `Caricaturas` y `Sin clasificar`; `moveFile(<pieza_rara>, 'Llaveros')` mueve en disco; `undoMove(resultado)` lo regresa; `moveFile(x, 'CON')` rechaza; durante el lote grande `moveFile` rechaza con `/acomodo en curso/`. Ejecutar → FAIL.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `npm run smoke` → OK; `npm test` → verde.
- [ ] **Step 4:** Commit `feat: IPC para mover archivos` y push.

### Task 3: Interfaz — "Mover a…" en Explorar e Inicio top 10

**Files:**
- Modify: `src/renderer/explore.js`, `src/renderer/home.js`, `src/renderer/styles.css`, `scripts/smoke.js`

**Interfaces:** Consumes Task 1 (`window.Filter.topCategories`) y Task 2.

- Tarjeta: botón `.move-btn` "Mover a…" junto a "Mostrar en carpeta". Menú `.move-menu` con carpetas de `listFolders()` (con muestra de color `colorForCategory`) salvo la carpeta actual del archivo, y al final "Nueva carpeta…" que muestra un campo `#new-folder-input` + botón "Crear y mover". Error de nombre se muestra dentro del menú.
- Tras mover: toast "Movido a Llaveros" (o "Movido a Llaveros como x (2).stl") con botón `.toast-undo` "Deshacer"; Explorar se recarga; Deshacer → toast "Regresó a Sin clasificar".
- Inicio: `topCategories(files, 10)`; si `rest > 0`, línea `.strands-more` "y N categorías más" + enlace "Ver todas en Explorar" (→ `showSection('explorar', { category: null })`).

- [ ] **Step 1:** Smoke:
  - En Explorar, `pieza_rara.stl` → "Mover a…" → `Llaveros` → toast `Movido a Llaveros`, archivo en disco; "Deshacer" → vuelve a `Sin clasificar`.
  - "Nueva carpeta…" con `CON` → error visible, no se mueve; con `Piezas raras` → se crea y mueve; "Deshacer" → regresa.
  - Tras el lote grande, crear 11 carpetas con 1 `.stl` cada una; Inicio muestra 10 `.strand` y `.strands-more` con "y 2 categorías más".
  - Ejecutar → FAIL.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `npm run smoke` → OK; revisar capturas.
- [ ] **Step 4:** Commit `feat: mover a otra carpeta e Inicio con 10 categorías` y push.

### Task 4: Paleta azul

**Files:**
- Modify: `src/renderer/styles.css` (variables y reglas con colores fijos), `src/renderer/icons/stl.svg`, `src/renderer/icons/3mf.svg` (trazo en Lavanda gris/Zafiro)

- Variables: `--frame` fondo `#EEF9FB`; `--panel` `#FFFFFF`; `--ink` `#1E2B44`; `--ink-soft` `#4A5D7E`; `--line` `#9FCEE3`; `--action` `#3F5A8A` (hover `#5E81B1`); `--rail` `#3F5A8A`; marca activa Cielo; `--pei-texture` → placa azul: degradado Mar→Zafiro con puntos claros; marco de la cama `#2C4066`; capas de progreso en Cielo/Celeste.
- Reemplazar todos los colores fijos de la paleta vieja (`#2a3036`, `#474f57`, `#c9963f`, `#9c7129`, `#17555c`, `#2b1d08`, `#4a3613`, `#d6a64f`…) por la nueva paleta; el texto sobre la cama pasa a blanco/Cielo.
- `.icon.remove:hover` y errores siguen en rojo (`--bad`).

- [ ] **Step 1:** Smoke: añadir comprobación de que `getComputedStyle(document.querySelector('.sidebar')).backgroundColor === 'rgb(63, 90, 138)'` y que el botón `.open-main` tiene ese mismo fondo. Ejecutar → FAIL.
- [ ] **Step 2:** Implementar; comprobar contraste ≥ 4.5:1 de texto principal y de botones (calcularlo con un script de una línea).
- [ ] **Step 3:** `npm run smoke` → OK; revisar todas las capturas (primer arranque, Ordenar, Inicio, Explorar, Ajustes, durante el lote).
- [ ] **Step 4:** Commit `style: paleta azul` y push.

### Task 5: Versión 2.1.0

**Files:** Modify `package.json`, `README.md` (mencionar "Mover a…" y la paleta), `docs/captura.png` (nueva captura de Explorar).

- [ ] **Step 1:** `"version": "2.1.0"`; README; captura.
- [ ] **Step 2:** `npm run dist` → `dist/Organizador de modelos 3D Setup 2.1.0.exe`; abrir `dist/win-unpacked` con Playwright y mover un archivo con `window.api.moveFile`.
- [ ] **Step 3:** `npm test`, `npm run smoke`, `npm run thumbs` verdes; commit `release: v2.1.0`; push.
