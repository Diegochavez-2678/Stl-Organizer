# Organizador de modelos 3D — Diseño

Fecha: 2026-12-05

## Intención y por qué

Diego descarga y crea muchos archivos de modelos 3D y quiere dejar de acomodarlos a mano.
La app debe permitirle **soltar archivos en una ventana** y que se **muevan solos a carpetas
por categoría, según el nombre del archivo**. Vive solo en su PC (Windows 11), sin internet.

## Metas

- Soltar archivos (arrastrar desde el Explorador) y que queden acomodados en un paso.
- Clasificar por palabras clave en el nombre del archivo.
- Ver al instante a dónde fue cada archivo.
- Poder deshacer el último acomodo si algo cayó mal.
- Editar categorías y palabras clave desde la propia app.

## No-metas

- No reconoce el contenido del modelo (no "mira" la geometría).
- No usa internet, cuentas ni sincronización.
- No es un visor 3D ni un gestor de biblioteca (sin miniaturas, etiquetas ni búsqueda).
- No vigila carpetas en segundo plano.

## Anti-metas (sería un fracaso aunque "funcione")

- Perder o sobrescribir un archivo.
- Que un archivo se mueva a un lugar sin que la app lo muestre.
- Tener que editar archivos de configuración a mano para cambiar reglas.

## Restricciones

- Windows 11, Node 26 instalado. Uso en un solo PC.
- Interfaz en español.

## Enfoques considerados

| Enfoque | A favor | En contra |
|---|---|---|
| **A. Electron (elegido)** | Ventana atractiva, deshacer, registro visible, aprovecha skills de diseño/pruebas web | ~150 MB, tarda un par de segundos en abrir |
| B. Python + ventana nativa | Ligera, abre al instante | Aspecto más básico, más trabajo para que se vea bien |
| C. Carpeta bandeja en segundo plano | Lo más rápido de usar | No se ve qué pasó, reglas en archivo de texto, errores pasan inadvertidos |

Diego eligió **A**: soltar archivos y ver inmediatamente el resultado (con deshacer) es lo que
hace que la app sea confiable para usarla seguido; el tamaño no importa en un solo PC.

## Lo que Diego decidió

- **Clasificación por nombre** del archivo, con palabras clave por categoría.
- **Reglas iniciales:**

  | Orden | Categoría (carpeta) | Palabras clave |
  |---|---|---|
  | 1 | Caricaturas | snoopy |
  | 2 | Deporte | voleiball |
  | 3 | Clikers | swich, cliker |
  | 4 | Llaveros | llavero |
  | 5 | Personalizados | personalizado |

- **Conflictos:** si un nombre coincide con varias categorías, gana la que esté **más arriba**
  en la lista (ej. `llavero_snoopy.stl` → Caricaturas). El orden se puede cambiar en la app.
- **Plataforma:** app de escritorio Electron, solo local.
- **Solo se aceptan `.stl` y `.3mf`** (sin importar mayúsculas: `.STL` también). Cualquier
  otro tipo se ignora: no se mueve, se queda donde estaba y aparece en el registro como
  "ignorado (tipo no permitido)".
- **Muchos archivos a la vez:** debe aguantar soltar cientos o miles de archivos de un jalón
  sin congelarse, mostrando progreso.
- **Permiso de instalar** lo que haga falta para construirla (dependencias, herramientas).

## Decisiones mías (Diego puede corregirlas)

- **Coincidencia:** sin distinguir mayúsculas ni acentos; la palabra clave basta con aparecer
  dentro del nombre (subcadena). Se evalúa el nombre sin la extensión.
- **Variantes:** sugiero agregar por defecto variantes comunes en inglés a las reglas iniciales
  (*volleyball*, *switch*, *clicker*, *keychain*); Diego puede quitarlas.
- **Mover, no copiar.** "Acomodar" implica que el archivo sale de donde estaba.
- **Carpeta base:** en el primer arranque la app pide elegir una carpeta base (ej.
  `Documentos\Modelos 3D`). Las carpetas de categoría se crean dentro, automáticamente, cuando
  hacen falta. Se puede cambiar después en ajustes.
- **Sin coincidencia:** va a la carpeta `Sin clasificar` dentro de la carpeta base.
- **Carpetas soltadas:** como solo valen `.stl`/`.3mf`, la app entra a la carpeta (y sus
  subcarpetas) y procesa cada `.stl`/`.3mf` por separado. Se clasifica por el nombre del
  archivo; si no coincide con nada, se intenta con el nombre de su carpeta (ej.
  `snoopy\parte1.stl` → Caricaturas). Los demás archivos y la carpeta original se quedan donde
  están. Los `.zip` se ignoran (no son `.stl`/`.3mf`).
- **Volumen:** el movimiento corre en el proceso principal, por lotes, con barra de progreso
  ("143 de 1 200") y la ventana sigue respondiendo. El registro muestra un resumen por
  categoría y la lista detallada se puede desplegar.
- **Nombres repetidos:** si en el destino ya existe un archivo con ese nombre, se renombra el
  nuevo como `nombre (2).stl`, `nombre (3).stl`, etc. Nunca se sobrescribe.
- **Mover entre discos:** si origen y destino están en unidades distintas, se copia, se verifica
  el tamaño y solo entonces se borra el original.
- **Si un archivo ya está dentro de la carpeta base** (en su carpeta correcta), se deja igual.
- **Deshacer:** un botón "Deshacer último acomodo" regresa el último lote soltado a sus rutas
  originales. Solo el último lote; el historial persiste entre sesiones para poder deshacerlo
  aunque se haya cerrado la app.
- **Registro:** la ventana muestra cada archivo del último lote con su categoría destino; los
  errores (archivo en uso, sin permisos) se muestran en rojo y ese archivo no se toca.
- **Guardado de reglas y ajustes:** archivo JSON en la carpeta de datos de la app
  (`%APPDATA%`), editado solo desde la interfaz.
- **Empaquetado:** un `.exe` instalable con electron-builder y acceso directo en el escritorio.

## Pantalla (boceto)

```
┌───────────────────────────────────────────────────────────┐
│  Organizador de modelos 3D        Carpeta: D:\Modelos 3D ⚙ │
├───────────────────────────────┬───────────────────────────┤
│                               │  Categorías (arrastra      │
│     ⬇  Suelta aquí tus        │  para cambiar prioridad)   │
│        archivos 3D            │  1 Caricaturas  snoopy     │
│                               │  2 Deporte      voleiball… │
│                               │  3 Clikers      swich, …   │
├───────────────────────────────┤  4 Llaveros     llavero    │
│ Último acomodo (3 archivos)   │  5 Personaliz.  personal…  │
│ ✓ snoopy_v2.stl → Caricaturas │  [+ Nueva categoría]       │
│ ✓ llavero_luna.3mf → Llaveros │                            │
│ ? pieza_x.stl → Sin clasificar│                            │
│ [Deshacer]                    │                            │
└───────────────────────────────┴───────────────────────────┘
```

## Lo que queda al constructor

- Estructura del proyecto Electron, librería de UI (o HTML/CSS simple) y estilo visual
  (usar la skill frontend-design).
- Separar la lógica de clasificación y movimiento (pura, probada con pruebas unitarias en
  Node) de la interfaz.
- Pruebas de la lógica: coincidencia, prioridad, filtro de extensiones, nombres repetidos,
  carpetas (incluido el respaldo al nombre de carpeta), deshacer, mover entre unidades,
  errores de archivo bloqueado y un lote grande (miles de archivos).
