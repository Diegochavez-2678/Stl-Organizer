# Organizador de modelos 3D — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App de escritorio Electron donde se sueltan archivos `.stl`/`.3mf` y se mueven a carpetas de categoría según palabras clave en su nombre, con registro y deshacer.

**Architecture:** La lógica (clasificar, escanear, mover, organizar, deshacer, configuración) vive en `src/core/` como módulos Node puros, sin Electron, probados con `node:test`. `src/main/` es el proceso principal de Electron que expone esa lógica por IPC; `src/renderer/` es HTML/CSS/JS plano sin framework.

**Tech Stack:** Node 26, Electron (última estable), electron-builder, `node:test` + `node:assert/strict`, CommonJS.

**Spec:** `docs/superpowers/specs/2026-12-05-organizador-modelos-3d-design.md`

## Global Constraints

- Solo se procesan archivos con extensión `.stl` o `.3mf` (sin distinguir mayúsculas). Todo lo demás: estado `ignored`, no se toca.
- Nunca sobrescribir: colisiones → `nombre (2).ext`, `nombre (3).ext`, …
- Coincidencia sin mayúsculas ni acentos, por subcadena, sobre el nombre sin extensión; gana la primera regla de la lista.
- Sin coincidencia → carpeta `Sin clasificar` dentro de la carpeta base.
- Interfaz en español. Windows 11. Sin red.
- Reglas iniciales (en este orden): Caricaturas [snoopy] · Deporte [voleiball, volleyball] · Clikers [swich, cliker, switch, clicker] · Llaveros [llavero, keychain] · Personalizados [personalizado].
- Debe aguantar miles de archivos por lote sin congelar la ventana, con progreso.

## Review Focus

1. Dos archivos con el mismo nombre en el mismo lote hacia la misma categoría → el segundo queda como `nombre (2).stl` (prueba en Task 4).
2. Soltar la propia carpeta base: lo que ya está en su categoría correcta se deja (`skipped`); lo que está en `Sin clasificar` y ahora coincide con una regla se mueve (Task 4).
3. Palabra clave vacía o solo espacios no debe coincidir con todo (Task 1).
4. Deshacer cuando la carpeta original ya no existe → se vuelve a crear; si el lugar original está ocupado → nombre único (Task 5).
5. `.STL` en mayúsculas se acepta; `modelo.stl.zip` se ignora (Task 2).

---

### Task 1: Proyecto base y clasificador

**Files:**
- Create: `package.json`, `.gitignore`, `src/core/match.js`
- Test: `test/match.test.js`

**Interfaces:**
- Produces:
  - `normalize(text: string): string` — minúsculas, sin acentos (NFD + quitar diacríticos), trim.
  - `classify(fileName: string, folderName: string | null, rules: Rule[]): string | null` — `Rule = { name: string, keywords: string[] }`. Prueba el nombre sin extensión; si no hay coincidencia y hay `folderName`, prueba ese. Devuelve `rule.name` o `null`.
  - `UNCATEGORIZED = 'Sin clasificar'`

- [ ] **Step 1:** `git init`; `package.json` con `"main": "src/main/main.js"`, scripts `"start": "electron ."`, `"test": "node --test test/"`, `"dist": "electron-builder --win"`; `npm i -D electron electron-builder`. `.gitignore`: `node_modules/`, `dist/`.
- [ ] **Step 2: Write the failing tests** en `test/match.test.js`:

```js
const rules = [
  { name: 'Caricaturas', keywords: ['snoopy'] },
  { name: 'Llaveros', keywords: ['llavero'] },
  { name: 'Clikers', keywords: ['swich', 'cliker'] },
];
assert.equal(classify('SNOOPY_v2.stl', null, rules), 'Caricaturas');
assert.equal(classify('llavero_snoopy.stl', null, rules), 'Caricaturas');   // prioridad por orden
assert.equal(classify('mi_swich_v3.3mf', null, rules), 'Clikers');
assert.equal(classify('Lláverö luna.stl', null, rules), 'Llaveros');        // acentos
assert.equal(classify('parte1.stl', 'Snoopy pack', rules), 'Caricaturas');  // respaldo carpeta
assert.equal(classify('parte1.stl', null, rules), null);
assert.equal(classify('x.stl', null, [{ name: 'A', keywords: ['', '  '] }]), null); // vacías
assert.equal(classify('snoopy.stl', null, []), null);
```

- [ ] **Step 3:** `npm test` → FAIL (módulo no existe).
- [ ] **Step 4:** Implementar `src/core/match.js` (las palabras clave se normalizan y se descartan las vacías).
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6:** Commit `feat: clasificador por palabras clave`.

### Task 2: Escaneo de lo soltado

**Files:**
- Create: `src/core/scan.js`
- Test: `test/scan.test.js` (usa carpeta temporal con `fs.mkdtemp(os.tmpdir())`)

**Interfaces:**
- Produces: `collectFiles(paths: string[]): Promise<{ files: Found[], ignored: Ignored[] }>` con `Found = { path: string, folderName: string | null }` (`folderName` = nombre de la carpeta padre inmediata si el archivo vino de una carpeta soltada, si no `null`) y `Ignored = { path: string, reason: 'tipo no permitido' | 'no existe' }`. Recorre carpetas recursivamente; los archivos no permitidos dentro de carpetas **no** se listan en `ignored` (solo los soltados directamente).
- `isAllowed(filePath: string): boolean` — extensión `.stl`/`.3mf` sin distinguir mayúsculas.

- [ ] **Step 1: Failing tests:** `isAllowed('A.STL') === true`, `isAllowed('a.3MF') === true`, `isAllowed('a.stl.zip') === false`, `isAllowed('a.obj') === false`; carpeta `snoopy/{parte1.stl, leeme.txt, sub/parte2.3mf}` + suelto `x.obj` → `files` tiene 2 entradas con `folderName` `'snoopy'` y `'sub'`; `ignored` tiene solo `x.obj` con `'tipo no permitido'`; ruta inexistente → `ignored` con `'no existe'`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar con `fs.promises.stat` / `readdir({ withFileTypes: true })`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: escaneo de archivos y carpetas soltados`.

### Task 3: Mover sin sobrescribir

**Files:**
- Create: `src/core/move.js`
- Test: `test/move.test.js`

**Interfaces:**
- Produces:
  - `uniqueDest(dir: string, fileName: string, reserved?: Set<string>): Promise<string>` — ruta libre en `dir`: `a.stl`, luego `a (2).stl`, `a (3).stl`… Considera ocupadas también las rutas en `reserved` (comparación en minúsculas, Windows) y añade la elegida a `reserved`.
  - `moveFile(src: string, dest: string, fsImpl = fs.promises): Promise<void>` — crea `dirname(dest)`; `rename`; si falla con `EXDEV`, `copyFile` + comparar tamaños + `unlink(src)`; si los tamaños difieren, borra la copia y lanza error.

- [ ] **Step 1: Failing tests:** destino libre → misma ruta; con `a.stl` existente → `a (2).stl`; con `a.stl` y `a (2).stl` → `a (3).stl`; dos llamadas con el mismo `reserved` y sin archivos → `a.stl` y `a (2).stl`; `moveFile` mueve y crea carpeta destino; `moveFile` con `fsImpl` falso cuyo `rename` lanza `{code:'EXDEV'}` → usa copy+unlink (archivo queda en destino, origen borrado).
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: mover archivos sin sobrescribir`.

### Task 4: Organizar un lote

**Files:**
- Create: `src/core/organize.js`
- Test: `test/organize.test.js`

**Interfaces:**
- Consumes: `collectFiles`, `classify`, `UNCATEGORIZED`, `uniqueDest`, `moveFile`.
- Produces: `organize(paths: string[], opts: { baseDir: string, rules: Rule[], onProgress?: (done: number, total: number) => void, concurrency?: number }): Promise<Batch>`
  - `Batch = { id: string, date: string (ISO), results: Result[] }`
  - `Result = { from: string, to: string | null, category: string | null, status: 'moved' | 'skipped' | 'ignored' | 'error', reason?: string }`
  - Si el archivo ya está en `baseDir/<categoría correcta>/` → `skipped`. Errores por archivo → `error` con `reason` = mensaje, el lote continúa. Concurrencia por defecto 8; `onProgress` se llama tras cada archivo. Los `ignored` de `collectFiles` pasan a `results` tal cual.

- [ ] **Step 1: Failing tests** (carpetas temporales):
  - `snoopy.stl`, `voleiball.3MF`, `pieza.stl`, `nota.txt` → Caricaturas, Deporte, `Sin clasificar`, `ignored`; las carpetas se crean.
  - Dos `snoopy.stl` de carpetas distintas en el mismo lote → `Caricaturas/snoopy.stl` y `Caricaturas/snoopy (2).stl`.
  - Soltar `baseDir` cuando contiene `Caricaturas/snoopy.stl` y `Sin clasificar/llavero.stl` (con regla Llaveros) → el primero `skipped`, el segundo `moved` a `Llaveros/`.
  - Archivo borrado entre escaneo y movimiento (borrarlo en `onProgress` del primero, con `concurrency: 1`) → ese `error`, los demás `moved`.
  - 2 000 archivos `modelo_<i>.stl` → todos `moved`, `onProgress` último llamado con `(2000, 2000)`, termina en < 30 s.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar (cola simple con N trabajadores; un `Set` `reserved` compartido para `uniqueDest`).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: organizar lote con progreso`.

### Task 5: Deshacer

**Files:**
- Create: `src/core/undo.js`
- Test: `test/undo.test.js`

**Interfaces:**
- Consumes: `Batch`, `uniqueDest`, `moveFile`.
- Produces: `undoBatch(batch: Batch): Promise<Result[]>` — para cada `moved`, mueve `to` → `from` (si `from` está ocupado, `uniqueDest` en su carpeta). Resultados con `from`/`to` invertidos; si `to` ya no existe → `error` con `reason: 'ya no está en la carpeta destino'`.

- [ ] **Step 1: Failing tests:** organizar y deshacer → archivos de vuelta, carpetas de categoría quedan (vacías está bien); carpeta original borrada antes de deshacer → se recrea; lugar original ocupado → `nombre (2).ext`; archivo destino borrado → `error`, los demás se regresan.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: deshacer último lote`.

### Task 6: Configuración e historial

**Files:**
- Create: `src/core/store.js`
- Test: `test/store.test.js`

**Interfaces:**
- Produces:
  - `DEFAULT_RULES: Rule[]` (exactamente las de Global Constraints).
  - `loadConfig(file: string): Promise<{ baseDir: string | null, rules: Rule[] }>` — si no existe o está corrupto → `{ baseDir: null, rules: DEFAULT_RULES }`.
  - `saveConfig(file: string, cfg): Promise<void>` — escribe a `file + '.tmp'` y renombra (atómico).
  - `loadLastBatch(file: string): Promise<Batch | null>`, `saveLastBatch(file: string, batch: Batch | null): Promise<void>` (`null` borra el archivo).

- [ ] **Step 1: Failing tests:** archivo inexistente → defaults; JSON corrupto → defaults; guardar y cargar → igual; `saveLastBatch(f, null)` → `loadLastBatch(f) === null`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: configuración e historial persistentes`.

### Task 7: Proceso principal de Electron e IPC

**Files:**
- Create: `src/main/main.js`, `src/main/preload.js`

**Interfaces:**
- Consumes: todo `src/core/`.
- Produces (en `window.api` vía `contextBridge`, `contextIsolation: true`, `nodeIntegration: false`):
  - `getConfig(): Promise<Config>`, `saveRules(rules: Rule[]): Promise<void>`, `chooseBaseDir(): Promise<string | null>` (diálogo de carpeta, guarda)
  - `organize(paths: string[]): Promise<Batch>` — guarda el lote con `saveLastBatch`.
  - `undo(): Promise<Result[] | null>` — deshace y guarda `null`.
  - `getLastBatch(): Promise<Batch | null>`
  - `onProgress(cb: (done, total) => void)` — eventos `'progress'` limitados a uno cada 100 ms + el final.
  - `pathForFile(file: File): string` — `webUtils.getPathForFile`.
- Archivos de datos en `app.getPath('userData')`: `config.json`, `last-batch.json`. Ventana 1100×720, título "Organizador de modelos 3D".

- [ ] **Step 1:** Implementar `main.js` y `preload.js`.
- [ ] **Step 2:** `npm start` con un `index.html` mínimo → la ventana abre sin errores en consola.
- [ ] **Step 3:** Commit `feat: proceso principal e IPC`.

### Task 8: Interfaz

**Files:**
- Create: `src/renderer/index.html`, `src/renderer/styles.css`, `src/renderer/app.js`

Usar la skill `frontend-design`. Distribución según el boceto del spec: zona de soltar (izquierda arriba), resultado del último lote con resumen por categoría + lista desplegable + botón **Deshacer** (izquierda abajo), lista de categorías editable y reordenable por arrastre con **+ Nueva categoría** (derecha), carpeta base con botón de cambiar (encabezado). Primer arranque sin `baseDir` → pantalla que pide elegirla. Durante un lote: barra "143 de 1 200" y la zona de soltar deshabilitada. Estados: `moved` ✓, `skipped` "ya estaba acomodado", `ignored` "ignorado (tipo no permitido)", `error` en rojo con el motivo. CSP: `default-src 'self'`.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2: Verificación manual** (`npm start`): soltar mezcla de `.stl`, `.3mf`, `.txt` y una carpeta → resultados correctos en pantalla y en disco; editar una regla, cerrar y reabrir → persiste; reordenar categorías → `llavero_snoopy.stl` cambia de destino; Deshacer → archivos regresan; soltar 1 000 archivos → la barra avanza y la ventana responde.
- [ ] **Step 3:** Commit `feat: interfaz`.

### Task 9: Instalador

**Files:**
- Modify: `package.json` (bloque `build`: `appId: "local.organizador3d"`, `productName: "Organizador de modelos 3D"`, `win.target: "nsis"`, `nsis.createDesktopShortcut: true`, `nsis.oneClick: false`)

- [ ] **Step 1:** `npm run dist` → `dist/*.exe` generado.
- [ ] **Step 2:** Instalar, abrir desde el acceso directo del escritorio, soltar un `.stl` → se acomoda.
- [ ] **Step 3:** Commit `build: instalador de Windows`.
