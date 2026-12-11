# Carpetas de los 60 mazos

Cada carpeta contiene `cards.json`. Agrega las tarjetas al array `cards` de la categoría correspondiente. El `id` de la carpeta coincide con el `id` estable del catálogo.

| Carpeta | Categoría |
|---|---|
| `personajes-marvel/` | Personajes de Marvel |
| `personajes-dc/` | Personajes de DC |
| `personajes-harry-potter/` | Mundo de Harry Potter |
| `personajes-star-wars/` | Personajes de Star Wars |
| `personajes-disney/` | Personajes de Disney |
| `personajes-pixar/` | Personajes de Pixar |
| `personajes-dreamworks/` | Personajes de DreamWorks |
| `titulos-animes/` | Títulos de animes |
| `dragon-ball-z/` | Mundo de Dragon Ball |
| `series/` | Series |
| `peliculas/` | Películas |
| `videojuegos/` | Videojuegos |
| `items-videojuegos/` | Ítems de videojuegos |
| `artistas-musicales/` | Artistas musicales |
| `futbolistas/` | Futbolistas |
| `marcas-carros/` | Marcas de carros |
| `dispositivos-tecnologicos/` | Dispositivos tecnológicos |
| `comidas/` | Comidas |
| `empresas-cadenas-comida/` | Empresas y cadenas de comida |
| `verduras-vegetales/` | Verduras y vegetales |
| `frutas/` | Frutas |
| `objetos-hogar/` | Objetos del hogar |
| `juegos-mesa/` | Juegos de mesa |
| `animales/` | Animales |
| `banderas/` | Banderas |
| `monumentos-lugares-emblematicos/` | Monumentos y lugares emblemáticos |
| `electrodomesticos/` | Electrodomésticos |
| `personajes-senor-anillos/` | Personajes del Señor de los Anillos |
| `personajes-caricaturas-clasicas/` | Personajes de caricaturas clásicas |
| `actores-actrices/` | Actores y actrices |
| `objetos-iconicos-peliculas-series/` | Objetos icónicos de películas y series |
| `personajes-videojuegos/` | Personajes de videojuegos |
| `consolas/` | Consolas |
| `instrumentos-musicales/` | Instrumentos musicales |
| `logos-bandas-grupos/` | Logos de bandas y grupos musicales |
| `medios-transporte/` | Medios de transporte |
| `logos-marcas/` | Logos de marcas |
| `aplicaciones-digitales/` | Aplicaciones digitales |
| `bebidas/` | Bebidas |
| `personajes-peliculas/` | Personajes de películas |
| `personas-influyentes/` | Personas influyentes |
| `juguetes/` | Juguetes |
| `partes-items-carro/` | Partes e ítems de un carro |
| `frases-peliculas/` | Frases de películas |
| `versiculos-biblicos/` | Versículos bíblicos |
| `versiculos-biblicos-invertidos/` | Versículos bíblicos invertidos |
| `refranes-dichos-incompletos/` | Dichos populares incompletos |
| `numeros-romanos/` | Números romanos |
| `operaciones-matematicas/` | Operaciones matemáticas |
| `espacio/` | Espacio |
| `mitologia/` | Mitología |
| `cosas-picar/` | Cosas para picar |
| `series-nickelodeon/` | Series de Nickelodeon |
| `series-cartoon-network/` | Series de Cartoon Network |
| `personajes-simpson/` | Personajes de Los Simpson |
| `escuela-aprendizaje/` | Escuela y aprendizaje |
| `herramientas-reparaciones/` | Herramientas y reparaciones |
| `himnos-coros-estrofa/` | Himnos y coros por estrofa |
| `pokemon-1ra-generacion/` | Pokémon 1ra generación |
| `pokemon-4ta-generacion/` | Pokémon 4ta generación |
| `palabras-incompletas/` | Palabras incompletas |

Las imágenes de cada categoría se guardan junto a `cards.json` en `content/decks/<id-de-categoría>/` y se referencian como `/media/<id-de-categoría>/<archivo>`. Usa nombres neutrales como `asset-001.png` para que las rutas no revelen las respuestas; registra el mapeo de nombres originales en `FUENTES.md`. Consulta `content/README.md` para el formato de cada tarjeta y ejecuta `npm run validate-content` al terminar.
