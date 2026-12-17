# Organizador de modelos 3D

App de escritorio para Windows que mantiene ordenada tu colección de modelos `.stl` y `.3mf`.

![Sección Explorar con miniaturas](docs/captura.png)

## Qué hace

- **Ordenar:** sueltas archivos o carpetas y cada modelo se mueve a la carpeta de su categoría
  según palabras de su nombre (por ejemplo `snoopy` → `Caricaturas`). Lo que no coincide va a
  `Sin clasificar`. El último acomodo se puede deshacer. Las categorías se editan en la misma
  pantalla: sus nombres de filtrado se escriben de uno en uno (nombre y Enter), y la lista se
  puede buscar por nombre o filtrar por letra.
- **Inicio:** cuántos modelos tienes, las 10 categorías con más archivos y los últimos que acomodaste.
- **Explorar:** todos tus modelos con vista previa, filtrados por categoría, nombre (sin importar
  acentos ni mayúsculas) y tipo, y ordenados por fecha, nombre o tamaño.
  - Cada modelo se abre directo en tu slicer: Bambu Studio, OrcaSlicer o Anycubic Slicer.
  - "Mostrar en carpeta" lo señala en el Explorador de Windows.
  - "Mover a…" lo pasa a otra carpeta de categoría o a una carpeta nueva, que además se vuelve
    categoría. Nunca reemplaza un archivo con el mismo nombre (lo renombra "(2)") y se puede deshacer.
- **Vistas previas:** si el `.3mf` trae su propia imagen se usa esa; si no, la app dibuja el
  modelo. Se guardan en caché, así que la segunda vez aparecen al instante.
- **Ajustes** (engrane): carpeta de modelos y slicers. Los slicers se detectan solos; si uno no
  aparece, puedes elegir su `.exe`.

Solo trabaja con archivos `.stl` y `.3mf`. Todo ocurre en tu PC; la app no usa internet.

## Instalar

Descarga o genera el instalador (`npm run dist`) y ejecuta
`dist/Organizador de modelos 3D Setup 2.2.0.exe`.

## Desarrollo

Requisitos: Windows 10/11 y Node.js 22 o más nuevo.

```powershell
npm ci
node node_modules/electron/install.js   # Electron 45 no descarga su binario por sí solo
npm start                               # abre la app
npm test                                # pruebas de la lógica
npm run smoke                           # prueba de humo con la app real
npm run thumbs                          # comprobación de miniaturas
npm run dist                            # instalador en dist/
```

La prueba de humo usa una carpeta de datos temporal y nunca abre un slicer real.

Estructura:

- `src/core/`: lógica sin Electron (reglas, mover, deshacer, biblioteca, historial, slicers,
  mallas, miniaturas). Probada con `node:test` en `test/`.
- `src/main/`: proceso principal de Electron (ventana, IPC, protocolo `thumb://`, ventana
  oculta que dibuja miniaturas).
- `src/renderer/`: interfaz (un script por sección).
