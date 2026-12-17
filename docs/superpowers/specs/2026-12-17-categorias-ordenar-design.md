# Categorías más cómodas en Ordenar (v2.2) — diseño corto

Aprobado por Diego el 2026-12-17.

## Por qué
Diego maneja muchas categorías y quiere hacerlo sin pelear con la lista: que lo que crea desde
un archivo aparezca como categoría, encontrar una categoría rápido y escribir los nombres de
filtrado de uno en uno.

## Qué cambia
1. **Carpeta nueva desde "Mover a…"** (formulario "Nueva carpeta…" → "Crear y mover"): además de
   mover el archivo, la carpeta se agrega como categoría al final de la lista, sin nombres de
   filtrado. Si ya existe una categoría con ese nombre (sin importar mayúsculas) no se duplica.
   Elegir una carpeta existente del menú no crea categoría. La lista de Ordenar se actualiza sola.
2. **Ordenar, proporciones:** la cama ocupa ~1/3 del ancho y es más baja; las categorías, el resto.
3. **Buscar y filtrar categorías** (arriba de la lista):
   - Buscador: coincide con el nombre de la categoría o con cualquiera de sus nombres de filtrado,
     sin importar mayúsculas ni acentos.
   - Fila de letras "Todas · A … Z": filtra por la primera letra del nombre (sin acento; Ñ cuenta
     como N). Las letras sin categorías se ven apagadas y no se pueden elegir.
   - Buscador y letra se combinan. Con un filtro activo se ocultan las flechas y el arrastre de
     orden y se muestra "Quita el filtro para cambiar el orden". Sin resultados: "Ninguna
     categoría coincide."
4. **Nombres de filtrado como etiquetas:** en cada categoría, un campo donde se escribe un nombre
   y Enter (o coma) lo vuelve etiqueta; el campo queda listo para el siguiente. Cada etiqueta
   tiene ×; la tecla de borrar en el campo vacío quita la última; pegar "a, b" crea dos; no se
   repiten (sin importar mayúsculas). "Nueva categoría" pone el cursor en el nombre y Enter ahí
   pasa al campo de etiquetas.

## Enfoques considerados
- Hacer la categoría desde el proceso principal al mover (elegido): un solo paso con el candado
  y la configuración serializada. La alternativa (que la interfaz llame a guardar reglas después)
  deja una ventana donde la interfaz y el disco no coinciden.
- Filtrar ocultando filas sin redibujar (elegido) frente a redibujar solo las visibles: ocultar
  conserva los índices reales de cada categoría y el foco.

## Fuera de alcance
Renombrar la carpeta al renombrar la categoría; subcategorías anidadas; ordenar alfabéticamente.

Versión 2.2.0.
