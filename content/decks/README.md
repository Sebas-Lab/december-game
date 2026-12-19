# Carpetas de los 55 mazos activos

Cada carpeta activa contiene un `cards.json`; las imágenes exclusivas se guardan junto a él. El catálogo declara IDs, rutas, disponibilidad y encabezados visuales en `content/catalog.json`. Los encabezados de sección no son mazos seleccionables.

| Carpeta | Categoría | Sección |
|---|---|---|
| `personajes-harry-potter/` | Universo Harry Potter | Universos |
| `personajes-star-wars/` | Universo Star Wars | Universos |
| `dragon-ball-z/` | Universo Dragon Ball | Universos |
| `universo-resident/` | Universo Resident Evil | Universos |
| `personajes-senor-anillos/` | Universo Señor de los Anillos | Universos |
| `personajes-simpson/` | Universo Simpson | Universos |
| `personajes-marvel/` | Personajes de Marvel | Cine, televisión y videojuegos |
| `personajes-dc/` | Personajes de DC | Cine, televisión y videojuegos |
| `personajes-television-animacion/` | Personajes de televisión y animación | Cine, televisión y videojuegos |
| `actores-actrices/` | Actores/Actrices | Cine, televisión y videojuegos |
| `peliculas/` | Películas | Cine, televisión y videojuegos |
| `series/` | Series y animes | Cine, televisión y videojuegos |
| `videojuegos/` | Videojuegos | Cine, televisión y videojuegos |
| `personajes-videojuegos/` | Personajes de videojuegos | Cine, televisión y videojuegos |
| `mario-bros/` | Universo Mario Bros | Universos |
| `universo-yu-gi-oh/` | Universo Yu-Gi-Oh | Universos |
| `consolas/` | Consolas | Cine, televisión y videojuegos |
| `frases-peliculas/` | Frases de películas | Cine, televisión y videojuegos |
| `artistas-musicales/` | Artistas musicales | Música |
| `instrumentos-musicales/` | Instrumentos musicales | Música |
| `canciones/` | Canciones | Música |
| `sonidos-populares/` | Sonidos Populares | Música |
| `empresas-cadenas-comida/` | Logos de comida | Marcas y aplicaciones |
| `logos-marcas/` | Logos de empresas | Marcas y aplicaciones |
| `aplicaciones-digitales/` | Aplicaciones digitales | Marcas y aplicaciones |
| `marcas-carros/` | Marcas de carros | Marcas y aplicaciones |
| `dispositivos-tecnologicos/` | Dispositivos tecnológicos | Objetos y vida cotidiana |
| `objetos-hogar/` | Objetos del hogar | Objetos y vida cotidiana |
| `electrodomesticos/` | Electrodomésticos | Objetos y vida cotidiana |
| `profesiones/` | Profesiones | Objetos y vida cotidiana |
| `deportes/` | Deportes | Objetos y vida cotidiana |
| `partes-items-carro/` | Partes de un carro | Objetos y vida cotidiana |
| `medios-transporte/` | Medios de transporte | Objetos y vida cotidiana |
| `verduras-vegetales/` | Verduras/Vegetales | Objetos y vida cotidiana |
| `frutas/` | Frutas | Objetos y vida cotidiana |
| `animales/` | Animales | Naturaleza, cultura y lugares |
| `banderas/` | Banderas | Naturaleza, cultura y lugares |
| `monumentos-lugares-emblematicos/` | Monumentos/Lugares emblemáticos | Naturaleza, cultura y lugares |
| `personas-influyentes/` | Personas influyentes | Naturaleza, cultura y lugares |
| `mitologia/` | Mitología | Naturaleza, cultura y lugares |
| `espacio/` | Espacio | Naturaleza, cultura y lugares |
| `versiculos-biblicos/` | Versículos bíblicos | Biblia |
| `libros-de-la-biblia/` | Libros de la Biblia | Biblia |
| `hazanas-biblicas/` | Hazañas bíblicas | Biblia |
| `universo-biblico/` | Universo bíblico | Biblia |
| `himnos-coros-estrofa/` | Himnos | Biblia |
| `refranes-dichos-incompletos/` | Dichos populares incompletos | Conocimientos y palabras |
| `numeros-romanos/` | Números romanos | Conocimientos y palabras |
| `palabras-incompletas/` | Palabras incompletas | Conocimientos y palabras |
| `operaciones-matematicas/` | Operaciones matemáticas | Conocimientos y palabras |
| `pokemon-1ra-generacion/` | Pokémon 1.ª generación | Pokémon |
| `pokemon-2da-generacion/` | Pokémon 2.ª generación | Pokémon |
| `pokemon-3ra-generacion/` | Pokémon 3.ª generación | Pokémon |
| `pokemon-4ta-generacion/` | Pokémon 4.ª generación | Pokémon |
| `pokemon-experto/` | Pokémon Experto | Pokémon |

Las categorías consolidadas cuyos mazos de origen estaban vacíos conservan sus carpetas antiguas en `content/retired-decks/`; no se borraron recursos ni archivos físicos. Las tarjetas futuras deben mantener respuestas privadas: las pistas públicas no deben incluir la solución. El contenido de una categoría aparece disponible solo cuando su recuento real cumple el mínimo de juego.

Las imágenes usan nombres neutrales; registra mapeos, origen y estado de licencia en `FUENTES.md`. Los mazos `difficultyMode: "fixed"` no asignan dificultades inventadas; `shuffleFixed: true` solicita mezclar al iniciar una partida. Ejecuta `npm run validate-content` después de editar contenido.
