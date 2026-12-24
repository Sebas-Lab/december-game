const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const SECTIONS = [
  ["Universos", ["Universo Harry Potter", "Universo Star Wars", "Universo Dragon Ball", "Universo Resident Evil", "Universo Señor de los Anillos", "Universo Simpson", "Universo Mario Bros", "Universo Yu-Gi-Oh"]],
  ["Cine, televisión y videojuegos", ["Personajes de Marvel", "Personajes de DC", "Personajes de televisión y animación", "Actores/Actrices", "Películas", "Series y animes", "Videojuegos", "Personajes de videojuegos", "Consolas", "Frases de películas"]],
  ["Música", ["Artistas musicales", "Instrumentos musicales", "Canciones", "Sonidos Populares"]],
  ["Marcas y aplicaciones", ["Logos de comida", "Logos de empresas", "Aplicaciones digitales", "Marcas de carros"]],
  ["Objetos y vida cotidiana", ["Dispositivos tecnológicos", "Objetos del hogar", "Electrodomésticos", "Profesiones", "Deportes", "Partes de un carro", "Medios de transporte", "Verduras/Vegetales", "Frutas"]],
  ["Naturaleza, cultura y lugares", ["Animales", "Banderas", "Monumentos/Lugares emblemáticos", "Personas influyentes", "Mitología", "Espacio"]],
  ["Biblia", ["Versículos bíblicos", "Libros de la Biblia", "Hazañas bíblicas", "Universo bíblico", "Himnos"]],
  ["Conocimientos y palabras", ["Dichos populares incompletos", "Números romanos", "Palabras incompletas", "Operaciones matemáticas"]],
  ["Pokémon", ["Pokémon 1.ª generación", "Pokémon 2.ª generación", "Pokémon 3.ª generación", "Pokémon 4.ª generación", "Pokémon Experto"]],
];

const RETIRED_IDS = [
  "bebidas", "comidas", "cosas-picar", "escuela-aprendizaje", "futbolistas", "juegos-mesa",
  "series-nickelodeon", "series-cartoon-network", "versiculos-biblicos-invertidos",
  "personajes-disney", "personajes-pixar", "personajes-dreamworks", "personajes-caricaturas-clasicas", "titulos-animes",
];

test("el catálogo activo tiene 55 categorías únicas, con secciones y orden aprobados", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  assert.equal(catalog.categories.length, 55);
  assert.equal(new Set(catalog.categories.map(category => category.id)).size, 55);
  assert.equal(new Set(catalog.categories.map(category => category.name)).size, 55);
  assert.equal(catalog.categories.some(category => category.id === "personajes-peliculas"), false);
  for (const id of ["items-videojuegos", "objetos-iconicos-peliculas-series"]) {
    assert.equal(catalog.categories.some(category => category.id === id), false, `${id} quedó fuera del catálogo`);
    assert.equal(fs.existsSync(path.join(ROOT, `content/decks/${id}`)), false, `${id} no deja carpeta activa`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, "content/decks/personajes-peliculas")), false, "la carpeta de la categoría eliminada no permanece en el proyecto");
  assert.deepEqual([...new Set(catalog.categories.map(category => category.section))], SECTIONS.map(([name]) => name));
  for (const [section, names] of SECTIONS) {
    assert.deepEqual(catalog.categories.filter(category => category.section === section).map(category => category.name), names, section);
  }
  const activeFolders = catalog.categories.map(category => path.basename(path.dirname(category.deckFile))).sort();
  const actualFolders = fs.readdirSync(path.join(ROOT, "content/decks"), { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  assert.deepEqual(actualFolders, activeFolders, "content/decks contiene solo las carpetas activas");

  for (const [id, name, folder] of [
    ["juguetes", "Deportes", "deportes"],
    ["herramientas-reparaciones", "Profesiones", "profesiones"],
    ["letra-de-canciones", "Canciones", "canciones"],
    ["sonidos-populares", "Sonidos Populares", "sonidos-populares"],
  ]) {
    const category = catalog.categories.find(item => item.id === id);
    assert.equal(category?.name, name);
    assert.equal(category?.deckFile, `decks/${folder}/cards.json`);
    assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8")).id, id);
  }

  const hostScript = fs.readFileSync(path.join(ROOT, "public/host.js"), "utf8");
  assert.match(hostScript, /document\.createElement\("h3"\)/, "cada sección se muestra como encabezado, no como botón");
  assert.match(hostScript, /heading\.className = "category-section-heading"/);
  assert.match(hostScript, /heading\.textContent = section/);
  assert.match(hostScript, /admin-category-section-heading/, "Ver mazos también muestra los encabezados");
  assert.match(hostScript, /const sectionMatches = matches\.filter\(\(deck\) => deck\.section === section\)/);

  for (const id of RETIRED_IDS) {
    assert.equal(catalog.categories.some(category => category.id === id), false, `${id} está fuera del catálogo activo`);
    assert.ok(fs.existsSync(path.join(ROOT, `content/retired-decks/${id}/cards.json`)), `${id} se archivó sin borrar su archivo`);
  }
});

test("Universo Yu-Gi-Oh queda integrado con sus 65 imágenes y listo para jugar", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "universo-yu-gi-oh");
  assert.equal(category?.name, "Universo Yu-Gi-Oh");
  assert.equal(category?.section, "Universos");
  assert.equal(category?.deckFile, "decks/universo-yu-gi-oh/cards.json");
  assert.equal(category?.targetCards, 65);
  assert.equal(category?.activationPending, undefined);
  assert.equal(category?.shuffleFixed, true);
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
  assert.equal(deck.id, "universo-yu-gi-oh");
  assert.equal(deck.cards.length, 65);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 65);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 65);
  for (const card of deck.cards) {
    assert.ok(card.image.startsWith("/media/universo-yu-gi-oh/asset-"));
    assert.ok(fs.existsSync(path.join(ROOT, "content/decks/universo-yu-gi-oh", path.basename(card.image))));
  }
  assert.equal(fs.readdirSync(path.join(ROOT, "content/decks/universo-yu-gi-oh")).filter(file => /\.(?:png|jpe?g|webp)$/i.test(file)).length, 65);
  assert.equal(fs.readdirSync(path.join(ROOT, "assets/deck-source-originals/universo-yu-gi-oh")).filter(file => /\.(?:png|jpe?g|webp)$/i.test(file)).length, 65);
  assert.ok(fs.existsSync(path.join(ROOT, "content/decks/universo-yu-gi-oh/FUENTES.md")));
});

test("las fusiones preservan contenido y recursos, DC y Marvel quedan completos y Pokémon Experto se integra íntegro", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  for (const category of catalog.categories) {
    assert.ok(category.deckFile, `${category.id} tiene ruta de mazo`);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    assert.equal(deck.id, category.id);
    assert.ok(Array.isArray(deck.cards));
  }

  const marioCategory = catalog.categories.find(item => item.id === "mario-bros");
  const marioDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", marioCategory.deckFile), "utf8"));
  assert.equal(marioDeck.cards.length, 60, "Universo Mario Bros integra las 60 imágenes entregadas");
  for (const [id, count] of [["letra-de-canciones", 80], ["sonidos-populares", 70]]) {
    const category = catalog.categories.find(item => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    assert.equal(deck.cards.length, count, `${id} conserva el contenido aportado`);
    assert.equal(category.activationPending, undefined, `${id} ya no queda pendiente de activación`);
    assert.equal(category.gameMode, "free-for-all", `${id} usa modo Todos contra todos`);
  }
  const hymns = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/himnos-coros-estrofa/cards.json"), "utf8"));
  assert.equal(hymns.cards.length, 40);
  assert.equal(catalog.categories.find(item => item.id === "himnos-coros-estrofa").activationPending, undefined);
  for (const legacyId of ["personajes-disney", "personajes-pixar", "personajes-dreamworks", "personajes-caricaturas-clasicas", "titulos-animes"]) {
    const legacyDeck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/retired-decks/${legacyId}/cards.json`), "utf8"));
    assert.equal(legacyDeck.cards.length, 0, `${legacyId} no tenía tarjetas para migrar`);
  }

  const tvAnimationCategory = catalog.categories.find(item => item.id === "personajes-television-animacion");
  const tvAnimationDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", tvAnimationCategory.deckFile), "utf8"));
  assert.equal(tvAnimationDeck.cards.length, 80);
  assert.equal(tvAnimationCategory.targetCards, 80);
  assert.equal(tvAnimationCategory.difficultyMode, "fixed");
  assert.equal(tvAnimationCategory.shuffleFixed, true);
  assert.match(tvAnimationCategory.scope, /Mr\. Bean y El Chavo del 8/);
  const seriesCategory = catalog.categories.find(item => item.id === "series");
  const seriesDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", seriesCategory.deckFile), "utf8"));
  assert.equal(seriesDeck.cards.length, 80);
  assert.equal(seriesCategory.targetCards, 80);
  assert.equal(seriesCategory.difficultyMode, "fixed");
  assert.equal(seriesCategory.shuffleFixed, true);
  assert.match(seriesCategory.scope, /título de la serie o anime/);
  assert.equal(catalog.categories.find(item => item.id === "series").name, "Series y animes");
  assert.match(catalog.categories.find(item => item.id === "series").scope, /título de la serie o anime/);

  const normalize = value => value.normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").trim().toLocaleLowerCase("es");
  const characterDeckIds = ["personajes-television-animacion"];
  const otherCharacterIds = ["personajes-marvel", "personajes-dc", "personajes-videojuegos", "personajes-simpson", "personajes-harry-potter", "personajes-star-wars", "dragon-ball-z", "universo-resident", "personajes-senor-anillos", "mario-bros"];
  const answersByCharacter = new Map();
  for (const category of catalog.categories.filter(item => [...characterDeckIds, ...otherCharacterIds].includes(item.id))) {
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    for (const card of deck.cards) {
      for (const answer of [card.answer, ...(card.acceptedAnswers || [])].filter(Boolean)) {
        const key = normalize(answer);
        const previousOwners = answersByCharacter.get(key) || [];
        for (const previous of previousOwners) {
          if (characterDeckIds.includes(category.id) || characterDeckIds.includes(previous)) {
            assert.fail(`respuesta duplicada ${answer}: ${previous} / ${category.id}`);
          }
        }
        previousOwners.push(category.id);
        answersByCharacter.set(key, previousOwners);
      }
    }
  }

  const marvelCategory = catalog.categories.find(item => item.id === "personajes-marvel");
  const marvel = JSON.parse(fs.readFileSync(path.join(ROOT, "content", marvelCategory.deckFile), "utf8"));
  assert.equal(marvel.cards.length, 80);
  assert.equal(marvelCategory.targetCards, 80);
  assert.equal(marvelCategory.minimumNormalCards ?? catalog.minimumNormalCards, 40);
  assert.equal(marvelCategory.pilotAllowed, false);
  assert.equal(marvelCategory.pilotOnly, false);

  const dc = catalog.categories.find(item => item.id === "personajes-dc");
  assert.equal(dc.targetCards, 80);
  assert.equal(dc.difficultyMode, "fixed");
  assert.equal(dc.shuffleFixed, true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, "content", dc.deckFile), "utf8")).cards.length, 80);
  assert.equal(dc.pilotOnly, false);

  const expertCategory = catalog.categories.find(item => item.id === "pokemon-experto");
  const expert = JSON.parse(fs.readFileSync(path.join(ROOT, "content", expertCategory.deckFile), "utf8"));
  assert.equal(expertCategory.targetCards, 100);
  assert.equal(expertCategory.difficultyMode, "fixed");
  assert.equal(expertCategory.shuffleFixed, true);
  assert.equal(expertCategory.imagePromptPublic, false);
  assert.equal(expert.cards.length, 100);
  assert.equal(fs.readdirSync(path.join(ROOT, "content/decks/pokemon-experto")).filter(file => /^asset-\d{3}\.jpg$/i.test(file)).length, 100, "las 100 imágenes activas tienen nombres neutrales");
  assert.equal(fs.readdirSync(path.join(ROOT, "assets/deck-source-originals/pokemon-experto")).filter(file => /\.(?:png|jpe?g|webp)$/i.test(file)).length, 100, "los originales se conservan fuera de las rutas públicas");
  assert.match(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-experto/FUENTES.md"), "utf8"), /20 imágenes del usuario/);
  assert.match(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-experto/FUENTES.md"), "utf8"), /PokéAPI/);

  const bibleUniverse = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/universo-biblico/cards.json"), "utf8"));
  assert.equal(bibleUniverse.cards.length, 80);
  assert.equal(catalog.categories.find(item => item.id === "universo-biblico").section, "Biblia");
  assert.equal(catalog.categories.find(item => item.id === "himnos-coros-estrofa").section, "Biblia");

  const firstGeneration = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  const secondGeneration = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-2da-generacion/cards.json"), "utf8"));
  const thirdGeneration = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-3ra-generacion/cards.json"), "utf8"));
  const fourthGeneration = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-4ta-generacion/cards.json"), "utf8"));
  assert.ok([firstGeneration, secondGeneration, thirdGeneration, fourthGeneration].every(deck => deck.cards.length === 80), "los cuatro mazos Pokémon existentes conservan sus 80 tarjetas");
});
