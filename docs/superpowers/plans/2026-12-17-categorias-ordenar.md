# Categorías más cómodas en Ordenar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Carpeta nueva de "Mover a…" se vuelve categoría; Ordenar con cama chica y categorías grandes, buscador y filtro por letra; nombres de filtrado como etiquetas con Enter.

**Architecture:** Lógica pura en `src/core/filter.js` (UMD, usable en la interfaz como `window.Filter`) y `src/core/store.js`; el proceso principal agrega la categoría dentro de `file:move` usando `updateConfig`; la interfaz (`app.js`, `explore.js`, `styles.css`, `index.html`) usa esas funciones.

**Tech Stack:** Electron 45, CommonJS, node:test, Playwright `_electron` (scripts/smoke.js).

**Spec:** docs/superpowers/specs/2026-12-17-categorias-ordenar-design.md

## Global Constraints
- Textos en español; errores claros.
- Trabajo directo en `main` con push al terminar cada tarea con pruebas verdes (aprobado por Diego en planes anteriores).
- Las pruebas de humo nunca abren un slicer real.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Versión final 2.2.0; instalador `dist/Organizador de modelos 3D Setup 2.2.0.exe`.

## Review Focus
1. Crear "Sin clasificar" o un nombre ya usado como categoría desde "Mover a…" → no se duplica ni rompe la lista.
2. Filtro activo y luego quitar una categoría o editar su nombre → se quita/edita la correcta (índice real).
3. Etiqueta repetida con otras mayúsculas o con espacios → no se agrega.
4. Pegar "a, , b," → solo a y b.
5. Letras con acento ("Árboles") → aparece bajo A.

---

### Task 1: Lógica pura

**Files:** Modify `src/core/filter.js`, `src/core/store.js`; Test `test/filter.test.js` (o el archivo de pruebas de filter existente), `test/store.test.js`.

**Interfaces — Produces:**
- `Filter.ruleLetter(name: string) -> string` — primera letra A–Z sin acento, o `'#'`.
- `Filter.matchRule(rule: {name, keywords}, {query, letter}) -> boolean`.
- `Filter.addKeywords(list: string[], raw: string) -> string[]` — separa por comas, recorta, quita vacíos y repetidos (sin mayúsculas/acentos), conserva el orden.
- `store.withCategory(rules, name) -> rules` — agrega `{name, keywords: []}` al final si no existe (sin mayúsculas) y no es "Sin clasificar"; si no cambia, devuelve el mismo arreglo.

- [ ] Pruebas: `ruleLetter('Árboles')==='A'`, `ruleLetter('ñu')==='N'`, `ruleLetter('3D')==='#'`; `matchRule` por nombre, por palabra ("snoopy" → Caricaturas), por letra, combinados, query vacía + letra null = true; `addKeywords(['Llavero'], 'llavero, keychain, , ')` → `['Llavero','keychain']`; `withCategory` agrega, no duplica `'navidad'` vs `'Navidad'`, ignora `'sin clasificar'`.
- [ ] Verlas fallar, implementar, verlas pasar (`npm test`). Commit `feat: lógica de filtro de categorías y etiquetas`.

### Task 2: Carpeta nueva → categoría

**Files:** Modify `src/main/main.js`, `src/main/preload.js`, `src/renderer/explore.js`, `src/renderer/app.js`, `scripts/smoke.js`.

**Interfaces — Consumes:** `withCategory`. **Produces:** `api.moveFile(filePath, folder, { asCategory: true })` devuelve también `rules` (las reglas guardadas) cuando se pidió categoría; `refreshRules(rules)` global en app.js que asigna `state.rules` y llama `renderRules()`.

- [ ] Smoke: crear "Piezas raras" desde el formulario → `#rules .name-input` con valor "Piezas raras" existe; elegir "Llaveros" del menú no agrega categoría. Ver fallar.
- [ ] `file:move`: si `opts?.asCategory`, tras mover hace `updateConfig(cfg => cfg.rules = withCategory(cfg.rules, moved.folder))` y devuelve `{...moved, rules}`. El formulario "Crear y mover" pasa `{ asCategory: true }`; `doMove` llama `refreshRules(moved.rules)` si viene.
- [ ] Smoke verde. Commit `feat: la carpeta nueva de Mover a… se vuelve categoría`.

### Task 3: Ordenar — proporciones, buscador, letras, etiquetas

**Files:** Modify `src/renderer/index.html`, `src/renderer/app.js`, `src/renderer/styles.css`, `scripts/smoke.js`.

- [ ] Smoke primero: (a) ancho de `.rack` > ancho de `.bench`; (b) escribir "snoopy" en `#rules-search` deja visible solo Caricaturas; letra "L" deja solo Llaveros; con filtro, `.rule-tools` ocultas y aviso visible; letra sin categorías está `disabled`; (c) en una categoría, escribir "nave" Enter "ship" Enter → dos `.chip`; Backspace en vacío quita "ship"; guardado en config con `keywords` correctas; pegar/escribir "a, b" + Enter crea dos. Ver fallar.
- [ ] HTML: arriba de `#rules`, `input#rules-search` (type search, placeholder "Buscar categoría o nombre"), `div#rules-letters` y `p#rules-filter-note` ("Quita el filtro para cambiar el orden", hidden) y `p#rules-empty` ("Ninguna categoría coincide.", hidden). Texto de `.hint`: "Si un nombre coincide con varias, gana la de más arriba. Escribe un nombre de filtrado y pulsa Enter."
- [ ] app.js: estado `ruleFilter = {query:'', letter:null}`; `applyRuleFilter()` oculta filas con `matchRule`, actualiza letras (disabled si ninguna categoría la usa), aviso y vacío, y oculta `.rule-tools`/arrastre con filtro activo (clase `filtering` en `.rack`). Se llama al final de `renderRules()`.
- [ ] Etiquetas: `kw` pasa a `div.chips` con `span.chip` (texto + botón × con aria-label "Quitar <palabra>") y `input.kw-input` (placeholder "Escribe un nombre y pulsa Enter"). Enter o coma → `addKeywords`, persistir, redibujar solo esa fila y devolver el foco al input; Backspace con input vacío quita la última; al perder foco con texto, también se agrega. En `.name-input`, Enter → foco al `.kw-input` de esa fila. `addRule` limpia el filtro antes de agregar.
- [ ] CSS: `.workspace { grid-template-columns: minmax(15rem, 1fr) minmax(0, 2fr) }`, `.plate { height: 220px }`, estilos de chips (fondo Cielo, texto `--ink`, borde `--line`), letras como botones pequeños, `.rack.filtering .rule-tools, .rack.filtering .filament { visibility: hidden }`.
- [ ] Smoke verde; revisar capturas. Commit `feat: buscar, filtrar por letra y etiquetas en categorías`.

### Task 4: v2.2.0
- [ ] package.json 2.2.0; README (Ordenar: buscador, letras, etiquetas; Mover a… crea categoría) y `docs/captura.png` nueva; `npm test`, `npm run smoke`, `npm run thumbs`, `npm run dist`; borrar el instalador 2.1.0 de `dist`; commit `release: v2.2.0`; push.
