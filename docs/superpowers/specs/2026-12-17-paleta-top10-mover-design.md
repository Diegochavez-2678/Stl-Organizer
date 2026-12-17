# Paleta azul, Inicio con 10 categorías y "Mover a…" — diseño corto

## Qué pidió Diego y para qué
- Cambiar el aspecto de toda la app a su paleta de cinco azules:
  Cielo `#C1F0F6`, Celeste `#9FCEE3`, Lavanda gris `#7FA3C8`, Mar `#5E81B1`, Zafiro `#3F5A8A`.
- En Inicio, en "Por categoría", mostrar solo las 10 categorías con más archivos.
- En cada archivo, una opción para moverlo a otra carpeta. Puede ir a una carpeta de categoría
  existente **o a una carpeta nueva creada en ese momento** (decisión de Diego).
- Para qué (mi lectura): reacomodar a mano los archivos mal clasificados, sobre todo los de
  "Sin clasificar", sin abrir el Explorador de Windows.

## Enfoques
Hay un solo camino sensato: extender la app v2.0.0 que ya existe (Electron, mismos módulos).
La parte de mover reutiliza la lógica de v1 que ya mueve archivos sin reemplazar nunca nada
(`moveToUnique`), así que no hay otras opciones reales que comparar.

## Diseño

### Colores (mis decisiones; Diego puede corregirlas)
| Uso | Color |
|---|---|
| Barra lateral | Zafiro `#3F5A8A`; texto blanco; sección activa marcada con Cielo |
| Fondo general | Cielo aclarado (≈ `#EEF9FB`); paneles y tarjetas blancos |
| Botones principales ("Abrir en…", "Elegir carpeta") | Zafiro, texto blanco; al pasar el mouse, Mar |
| Bordes, separadores, fondo al pasar el mouse | Celeste y Lavanda gris |
| Texto | azul marino muy oscuro (≈ `#1E2B44`) y secundario ≈ `#4A5D7E` |
| Cama de impresión (Ordenar, tarjetas de Explorar) | deja el dorado: placa azul texturizada en Mar/Zafiro, marco Zafiro oscuro |

- Texto blanco solo sobre Zafiro (Mar y Lavanda gris no tienen contraste suficiente).
- **Los colores de filamento por categoría se quedan** (rojo, azul, amarillo…): los cinco azules
  son demasiado parecidos para distinguir 8 o más categorías.

### Inicio
- "Por categoría" muestra las 10 categorías con más archivos (mismo orden: de mayor a menor,
  empates por nombre).
- Si hay más de 10, debajo: "y N categorías más" con un enlace "Ver todas en Explorar".

### Mover a…
- Cada tarjeta de Explorar tiene un botón **"Mover a…"**. Abre un menú con todas las carpetas de
  primer nivel de la carpeta base (con su color), excepto la del propio archivo, y al final
  **"Nueva carpeta…"**.
- "Nueva carpeta…" pide el nombre en un campo dentro del menú. El nombre se valida con las
  mismas reglas que las categorías (caracteres que Windows no acepta, nombres reservados como
  `CON`, punto final, vacío). Si la carpeta ya existe, se usa esa.
- El archivo va a la **raíz** de la carpeta elegida (deja su subcarpeta, si tenía).
- Si en el destino ya hay un archivo con ese nombre, se renombra `nombre (2).stl`; nunca se
  reemplaza nada.
- Al terminar: aviso "Movido a Llaveros" (o "Movido a Llaveros como `x (2).stl`") con botón
  **Deshacer**, que lo regresa a donde estaba (con la misma regla de no reemplazar).
- Explorar e Inicio se actualizan solos; el historial de "Agregados recientemente" sigue al
  archivo a su nueva ruta.
- Solo se mueven `.stl`/`.3mf` que están dentro de la carpeta base, y solo a carpetas dentro de
  ella (validación en el proceso principal, como "Abrir" y "Mostrar en carpeta").
- No se puede mover mientras Ordenar está acomodando un lote (mismo candado que hoy).
- Errores en español (archivo abierto en otro programa, sin permisos, ya no existe).

## Fuera de alcance
- Mover varios archivos a la vez.
- Crear reglas de categoría a partir de una carpeta nueva (se sigue haciendo en Ordenar).
- Renombrar o borrar archivos.

## Al constructor
- Detalle fino de la textura azul de la cama y tonos intermedios derivados de la paleta.
- Versión 2.1.0, instalador nuevo, push a `main` con pruebas y prueba de humo en verde.
