# Base de datos DLE

`datasets.json` es un paquete independiente del catálogo de mazos y de sus reglas. Cada conjunto declara su meta prevista, marca explícitamente la muestra de prueba y comparte el mismo esquema de respuesta del servicio.

- `loldle` y `pokemondle` usan `feedbackMode: "compare"` y una lista de campos (`id`, `label`, `kind`). Cada entrada aporta atributos con esos mismos IDs; el motor compara texto y señala si un número debe subir o bajar.
- `bibliadle` usa `feedbackMode: "clues"`. Cada entrada aporta una lista de pistas que se revela una por una tras cada intento incorrecto. Sus parámetros y pistas definitivas se decidirán más adelante.
- `aliases` acepta formas alternativas de un nombre. El motor solo publica el nombre probado, las comparaciones y, al acertar o revelar, la solución.

La base actual contiene solo **tres registros de prueba por juego**; no es el conjunto final. LoLdle y PokémonDle quedan configurados para una base de 60. BibliaDle empieza con una meta de 40 y admite crecer hasta 60. Los intentos se escriben en el panel del host; la estructura no modela participantes, orden de turnos ni puntuación.
