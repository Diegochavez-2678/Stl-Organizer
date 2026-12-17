# Organizador de modelos 3D v2 — Inicio, Explorar, vistas previas y slicers

Fecha: 2026-12-16
Parte de: `docs/superpowers/specs/2026-12-05-organizador-modelos-3d-design.md` (v1, sigue vigente).

## Intención y por qué

La app v1 solo acomoda archivos. Diego quiere usarla también como **su biblioteca de modelos**:
ver de un vistazo qué tiene, encontrar un modelo sin abrir el Explorador de Windows y
mandarlo directo al programa de laminado (slicer) para imprimir. Además el proyecto pasa a
vivir en el repositorio de GitHub `Diegochavez-2678/Stl-Organizer`
(carpeta local `C:\Users\pc\Desktop\Github\Stl-Organizer`), donde se trabaja de ahora en adelante.

## Metas

1. **Tres secciones** con navegación lateral: **Inicio**, **Ordenar**, **Explorar**.
2. **Inicio:** resumen de las categorías con más archivos.
3. **Ordenar:** la pantalla actual (soltar archivos + editar categorías), sin cambios de comportamiento.
4. **Explorar:** recorrer las carpetas de categoría con filtros.
5. **Vista previa de todos los modelos:** la imagen que trae el `.3mf` si la tiene; si no
   (siempre en `.stl`), una miniatura dibujada por la app.
6. **Abrir un modelo directamente en un slicer**, priorizando Bambu Studio, OrcaSlicer y
   Anycubic Slicer (en ese orden).
7. Proyecto publicado en el repositorio de GitHub con README.

## No-metas

- Visor 3D interactivo (girar, hacer zoom al modelo). Solo miniaturas fijas.
- Renombrar, borrar o mover archivos desde Explorar (eso sigue en Ordenar / Explorador de Windows).
- Etiquetas, favoritos, notas por modelo.
- Slicers distintos a los tres priorizados (no se detectan; quedan fuera de esta versión).
- Sincronizar entre computadoras.

## Anti-metas

- Que Explorar o la generación de miniaturas congele la ventana, aunque haya miles de archivos
  o modelos de cientos de MB.
- Que "Abrir en…" mande un archivo distinto al que el usuario eligió, o falle sin decir por qué.
- Que generar miniaturas modifique los archivos de modelo (solo se leen).
- Subir a GitHub el instalador (`dist/`, 116 MB) o `node_modules/`.

## Restricciones

- Mismo stack que v1: Electron + Node, HTML/CSS/JS sin framework en la interfaz, `node:test`
  para la lógica en `src/core/`, prueba de humo con Playwright en `scripts/smoke.js`.
- Windows 11. Sin internet en tiempo de uso.
- Seguridad v1 se mantiene: `contextIsolation`, `sandbox`, CSP `default-src 'self'`, la interfaz
  no toca el disco directamente; todo pasa por IPC del proceso principal.
- Interfaz en español; mismo lenguaje visual de v1 (cama PEI, Bahnschrift, colores de filamento).

## Enfoques considerados (vista previa)

| Enfoque | A favor | En contra |
|---|---|---|
| A. Solo la imagen que trae el `.3mf` | Rápido, simple | Todos los `.stl` (la mayoría) sin vista previa |
| **B. Imagen del `.3mf` o, si no hay, miniatura dibujada por la app (elegido)** | Todos los modelos con vista previa | Más trabajo; la primera vez tarda unos segundos en modelos pesados |

Diego eligió **B**: la vista previa sirve para encontrar modelos solo si todos la tienen.

Navegación, Inicio, Explorar y slicers tienen un solo camino sensato (extender la app Electron
existente), por eso no hubo alternativas que elegir.

## Lo que Diego decidió

- Explorar como **lista plana** por categoría, mostrando la subcarpeta en cada tarjeta.
- Las tres secciones y su contenido tal como se describen abajo ("todos los demás puntos son correctos").
- Vista previa enfoque B, para **todos** los modelos.
- Slicers priorizados: **Bambu Studio, OrcaSlicer, Anycubic Slicer**.
- Trabajar en `C:\Users\pc\Desktop\Github\Stl-Organizer`, conectada a GitHub. El proyecto se trajo
  con su historial completo (hecho el 2026-12-16; pruebas 60/60 y humo OK ahí).

## Diseño

### Navegación
Barra lateral fija a la izquierda con tres botones (Inicio, Ordenar, Explorar) y, abajo, un
botón **Ajustes** (engrane) que abre un panel con: carpeta base (ver / cambiar) y slicers
(detectados, rutas manuales, preferido). "Configurar slicer" abre ese mismo panel. La sección activa se recuerda entre sesiones. La pantalla de primer arranque
(elegir carpeta base) de v1 se mantiene antes de todo.

### Biblioteca (lógica común de Inicio y Explorar)
Lista de todos los `.stl`/`.3mf` dentro de la carpeta base (recursivo), cada uno con:
ruta, nombre, tipo, tamaño, fecha de modificación y **categoría** = carpeta de primer nivel
dentro de la base (`Sin clasificar` incluida). Archivos sueltos en la raíz de la base van a
"Sin categoría". Se lee del disco cada vez que se entra a Inicio o Explorar (y con un botón
"Actualizar"), así incluye lo que el usuario acomodó a mano. Debe tolerar carpetas ilegibles
(se saltan, como en v1).

### Inicio
```
Inicio                                         1 284 modelos
──────────────────────────────────────────────────────────
Caricaturas     ████████████████████████  412
Llaveros        ██████████████            233
Clikers         ██████████                170
Sin clasificar  ██████                     98
…
──────────────────────────────────────────────────────────
Agregados recientemente
[img] snoopy_casa.stl  · Caricaturas · hace 2 h
[img] llavero_luna.3mf · Llaveros    · ayer
…(10)
```
- Total de modelos y una barra horizontal por categoría, de mayor a menor, con su color de filamento.
- Clic en una categoría → Explorar filtrado por ella.
- "Agregados recientemente": los 10 últimos archivos que **la app acomodó** y que siguen
  existiendo, según un historial de acomodos (ver abajo), con miniatura. Si no hay historial
  todavía, la sección invita a ir a Ordenar.
- Con biblioteca vacía: mensaje que invita a ir a Ordenar.

### Historial de acomodos
Cada archivo movido por Ordenar se anota (ruta destino + fecha) en un historial persistente
en la carpeta de datos de la app. Deshacer quita del historial lo que regresa. Se guardan como
máximo los últimos 500 registros. Solo alimenta "Agregados recientemente".

### Explorar
```
┌ Categorías ─────┐ ┌ [Buscar por nombre…]  [Todos | STL | 3MF]  Orden: [Recientes ▾] ┐
│ Todas      1284 │ │ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐                              │
│ Caricaturas 412 │ │ │ img  │ │ img  │ │ img  │ │ img  │                              │
│ Llaveros    233 │ │ │snoopy│ │luna  │ │...   │ │...   │                              │
│ …               │ │ │STL·2MB│ │3MF·5MB│                                              │
└─────────────────┘ │ [Abrir en Bambu Studio ▾] [Mostrar en carpeta]                    │
```
- Columna de categorías con conteo; "Todas" arriba.
- Buscador por nombre: filtra mientras se escribe, sin distinguir mayúsculas ni acentos
  (misma normalización que las reglas de v1).
- Filtro por tipo: Todos / STL / 3MF.
- Orden: Recientes (fecha de modificación), Nombre (A-Z), Tamaño.
- **Lista plana** (decisión de Diego): al elegir una categoría se ven juntos todos sus modelos,
  incluidos los de subcarpetas hechas a mano; no hay navegación carpeta por carpeta.
- Cuadrícula de tarjetas: miniatura, nombre, tipo, tamaño y, si está en una subcarpeta dentro
  de la categoría, esa subcarpeta (ej. "Snoopy set"). La lista debe seguir fluida con
  miles de archivos (solo se dibujan/cargan las tarjetas visibles).
- Acciones por tarjeta:
  - **Abrir en <slicer preferido>** (botón principal) y menú con los demás slicers detectados.
  - **Mostrar en carpeta**: abre el Explorador de Windows con el archivo seleccionado.

### Vistas previas
1. **`.3mf` con imagen propia:** el `.3mf` es un ZIP; se busca, en este orden,
   `Metadata/plate_1.png`, `Metadata/thumbnail.png`, `Metadata/top_1.png`,
   `Auxiliaries/.thumbnails/thumbnail_middle.png`. Solo esos nombres: otras imágenes del 3MF
   (`pick_N.png`, `plate_no_light_N.png`) son mapas internos y no sirven como vista previa.
   Si ninguna existe, se dibuja la malla (paso 2).
2. **Sin imagen (todo `.stl`, `.3mf` sin imagen):** la app lee la malla (STL binario o ASCII;
   en 3MF, los `.model` dentro del ZIP) y dibuja una miniatura con vista isométrica,
   iluminación simple y un color neutro, sobre fondo transparente.
3. Las miniaturas se **guardan en caché** en la carpeta de datos de la app, identificadas por
   ruta + tamaño + fecha de modificación: si el archivo cambia, se regenera.
4. Se generan **solo para las tarjetas visibles**, en segundo plano, de una o dos a la vez,
   sin bloquear la ventana. Mientras tanto la tarjeta muestra un marcador "generando".
5. Archivos de más de **150 MB** o que no se pueden leer: ícono genérico por tipo, sin error
   visible más que un tooltip con el motivo.

### Slicers
- Detección automática al iniciar, en el orden de prioridad Bambu Studio → OrcaSlicer →
  Anycubic Slicer (Next), leyendo los registros de desinstalación de Windows y rutas típicas
  (`C:\Program Files\Bambu Studio\bambu-studio.exe`, `C:\Program Files\OrcaSlicer\orca-slicer.exe`,
  `C:\Program Files\AnycubicSlicerNext\AnycubicSlicerNext.exe`).
  Hoy en este PC: Bambu Studio 2.08 y AnycubicSlicerNext 2.0 instalados; OrcaSlicer no.
- **Slicer preferido** = el primero instalado según la prioridad, cambiable en ajustes.
- Ajustes de slicers: cada uno muestra "Detectado en …", o "No instalado" con botón para
  elegir el `.exe` a mano. Una ruta elegida a mano tiene prioridad sobre la detectada.
- Abrir = lanzar el `.exe` con la ruta del archivo como argumento, sin esperar a que cierre.
  Lo que el slicer haga con ese archivo (nueva ventana, pasarlo a la ventana abierta, abrir un
  `.3mf` como proyecto) es comportamiento del slicer y se acepta tal cual; no se usan opciones
  especiales por slicer.
  Si el `.exe` ya no existe o falla al lanzar, mensaje claro en español.
- Si ningún slicer está disponible, el botón principal se reemplaza por "Configurar slicer".

### GitHub
- Repositorio existente `Diegochavez-2678/Stl-Organizer`, rama `main`.
- `.gitignore` ya excluye `node_modules/`, `dist/`, `.superpowers/`.
- README en español: qué hace, captura, cómo instalar (`npm ci`, nota de Electron 45:
  `node node_modules/electron/install.js`), `npm start`, `npm test`, `npm run smoke`,
  `npm run dist`.
- Se sube (push) el historial existente y cada etapa terminada **directo a `main`**, solo con
  las pruebas y la prueba de humo en verde (decisión mía; Diego no eligió otra forma). La sesión de GitHub en el PC
  la inicia Diego si Windows la pide.

## Decisiones mías (Diego puede corregirlas)

- Ajustes en un botón de engrane al pie de la barra lateral (no es una cuarta sección).
- Categorías sin regla (carpetas hechas a mano, "Sin categoría") reciben un color de la paleta de
  filamentos calculado a partir de su nombre, siempre el mismo; "Sin clasificar" sigue gris.
- Esta versión es la **2.0.0**: se sube el número en `package.json` y se genera el instalador
  nuevo en `dist/` (no se sube a GitHub).

- "Agregados recientemente" usa un historial propio de la app (las fechas de archivo de Windows
  no dicen cuándo se acomodó algo). Los acomodos hechos antes de esta versión no aparecen ahí.
- Archivos sueltos en la raíz de la carpeta base se muestran como categoría "Sin categoría".
- Límite de 150 MB para dibujar miniaturas; caché sin límite de tamaño (miniaturas de ~20 KB).
- Las miniaturas dibujadas son isométricas, de un solo color neutro.
- Explorar no muestra los archivos que no sean `.stl`/`.3mf`.
- Se recuerda la última sección abierta.
- La carpeta vieja (`Documents\claude codigo\App para organizar modelos 3d`) no se borra hasta
  que Diego confirme.

## Lo que queda al constructor

- Librería para leer ZIP (3MF) y para dibujar (p. ej. three.js) y dónde corre el dibujo
  (ventana oculta, worker con OffscreenCanvas, etc.), respetando el sandbox y la CSP.
- Cómo se virtualiza la cuadrícula.
- Formato del historial y de la caché.
- Pruebas: lógica pura (biblioteca, conteos, filtros, búsqueda, lectura de miniaturas de 3MF,
  lectura de mallas STL/3MF, detección de slicers con registros simulados, historial) con
  `node:test`; el flujo completo (navegar, filtrar, miniaturas visibles, abrir slicer con un
  `.exe` falso) en la prueba de humo.
