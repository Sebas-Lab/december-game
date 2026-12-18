const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadContent } = require("../lib/content");
const { shuffledCardsByDifficulty } = require("../lib/game-rules");

const ROOT = path.resolve(__dirname, "..");
const CATEGORY_IDS = ["libros-de-la-biblia", "hazanas-biblicas", "universo-biblico"];
const BIBLE_BOOKS_RVR1960 = [
  "Génesis", "Éxodo", "Levítico", "Números", "Deuteronomio", "Josué", "Jueces", "Rut", "1 Samuel", "2 Samuel", "1 Reyes", "2 Reyes", "1 Crónicas", "2 Crónicas", "Esdras", "Nehemías", "Ester", "Job", "Salmos", "Proverbios", "Eclesiastés", "Cantares", "Isaías", "Jeremías", "Lamentaciones", "Ezequiel", "Daniel", "Oseas", "Joel", "Amós", "Abdías", "Jonás", "Miqueas", "Nahúm", "Habacuc", "Sofonías", "Hageo", "Zacarías", "Malaquías",
  "Mateo", "Marcos", "Lucas", "Juan", "Hechos", "Romanos", "1 Corintios", "2 Corintios", "Gálatas", "Efesios", "Filipenses", "Colosenses", "1 Tesalonicenses", "2 Tesalonicenses", "1 Timoteo", "2 Timoteo", "Tito", "Filemón", "Hebreos", "Santiago", "1 Pedro", "2 Pedro", "1 Juan", "2 Juan", "3 Juan", "Judas", "Apocalipsis",
];

test("las tres categorías bíblicas conservan sus IDs, metas y cantidades completas", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const loaded = loadContent();
  for (const id of CATEGORY_IDS) {
    const category = catalog.categories.find((item) => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/decks/${id}/cards.json`), "utf8"));
    assert.ok(category, `${id} permanece activo`);
    assert.equal(category.targetCards, 80);
    assert.equal(category.pilotAllowed, false);
    assert.equal(deck.id, id);
    assert.equal(deck.cards.length, 80);
    assert.equal(new Set(deck.cards.map((card) => card.id)).size, 80);
    assert.equal(loaded.decksById.get(id).cards.length, 80);
    assert.equal(loaded.errors.some((error) => error.includes(id)), false);
  }
});

test("Himnos integra 40 tarjetas de continuación con texto público y respuesta privada", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "himnos-coros-estrofa");
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/himnos-coros-estrofa/cards.json"), "utf8"));
  assert.equal(category.section, "Biblia");
  assert.equal(category.activationPending, undefined, "el mazo usa el modo de texto ya existente, sin activar Free for All");
  assert.equal(category.difficultyMode, "fixed");
  assert.equal(category.shuffleFixed, true);
  assert.equal(deck.cards.length, 40);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
  const hymnTitles = [
    "Iglesia de Cristo", "Canta oh buen Cristiano", "No te dé temor hablar por Cristo", "Oh bondad tan infinita",
    "Bellas palabras de vida", "Gloria", "Hay un lugar do quiero estar", "Cerca de ti Señor",
    "¿Oyes como el evangelio?", "Padre, tu palabra es", "Salvador a ti me rindo", "Que mi vida entera esté",
    "Tal como soy", "¿Eres limpio en la sangre?", "Jesús es mi Rey Soberano", "En la viña del Señor",
    "Te loamos oh Dios", "Habladme más de Cristo", "Gloria a ti Jesús divino", "Junto a la cruz",
    "Cuando allá se pase lista", "A Jesucristo ven sin tardar", "Cantaré la maravilla", "Oh excelsa gracia de amor",
    "Soy yo soldado de Jesús", "Grande gozo hay en mi alma", "Cuando andemos con Dios", "Grandes cosas Cristo ha hecho para mí",
    "Cristo es mi dulce Salvador", "El gran día viene", "En busca de obreros", "En la cruz",
    "Todos los que tengan sed", "Oh cuán dulce", "Oh cuánto amo a Cristo", "Comprado con sangre por Cristo",
    "Por una senda ancha", "A cada paso", "Mientras viva", "Los cielos nos cuentan la gloria",
  ];
  for (const [index, card] of deck.cards.entries()) {
    assert.equal(card.id, `himnos-coros-estrofa-${String(index + 1).padStart(3, "0")}`);
    assert.equal(card.type, "text");
    assert.ok(card.title && card.prompt && card.answer);
    assert.equal(card.title, hymnTitles[index]);
    assert.match(card.prompt, /\n_______\?$/u, `${card.id} conserva saltos y pregunta final`);
    assert.equal(card.prompt.includes(card.answer), false, `${card.id} mantiene separadas pista y continuación`);
    assert.equal(card.image, undefined);
    assert.equal(card.difficulty, undefined);
  }
  assert.equal(deck.cards[32].answer, "Como el místico David,\nRey, Maestro, Capitán,\nDe las huestes que al Edén,\nLlevará, llevará.");
  const loaded = loadContent();
  assert.equal(loaded.invalidCategoryIds.has(category.id), false);
  const shuffled = shuffledCardsByDifficulty(deck.cards, { difficultyMode: "fixed", shuffleFixed: true, random: () => 0 });
  assert.equal(new Set(shuffled.map(card => card.id)).size, 40);
  assert.notDeepEqual(shuffled, deck.cards);
});

test("Libros de la Biblia usa los 66 libros RVR1960, preguntas válidas y mezcla de orden", () => {
  const category = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8")).categories.find((item) => item.id === "libros-de-la-biblia");
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/libros-de-la-biblia/cards.json"), "utf8"));
  assert.equal(BIBLE_BOOKS_RVR1960.length, 66);
  assert.equal(category.difficultyMode, "fixed");
  assert.equal(category.shuffleFixed, true);
  assert.ok(deck.cards.every((card) => card.difficulty === undefined));
  for (const [index, card] of deck.cards.entries()) {
    const direction = index < 40 ? -1 : 1;
    const clue = card.prompt.match(/^El libro (antes|después) de (.+) es… ¿Cuál es\?$/u);
    assert.ok(clue, `${card.id} usa una pregunta natural completa`);
    assert.equal(clue[1], direction < 0 ? "antes" : "después");
    const clueIndex = BIBLE_BOOKS_RVR1960.indexOf(clue[2]);
    assert.notEqual(clueIndex, -1, `${card.id} tiene un libro fuente canónico`);
    assert.equal(BIBLE_BOOKS_RVR1960[clueIndex + direction], card.answer, `${card.id} respeta el orden RVR1960`);
    assert.equal(BIBLE_BOOKS_RVR1960[clueIndex + direction] !== undefined, true, `${card.id} no pregunta fuera de los límites bíblicos`);
    assert.deepEqual(card.acceptedAnswers, card.answer === "Cantares" ? ["Cantar de los Cantares"] : []);
  }
  const shuffled = shuffledCardsByDifficulty(deck.cards, { difficultyMode: "fixed", shuffleFixed: true, random: () => 0 });
  assert.equal(new Set(shuffled.map((card) => card.id)).size, 80);
  assert.notDeepEqual(shuffled, deck.cards, "la categoría usa el mezclador existente al preparar cada juego");
});

test("Hazañas bíblicas conserva sus 80 pistas, referencias privadas y progresión easy/medium/hard", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/hazanas-biblicas/cards.json"), "utf8"));
  const difficulties = deck.cards.reduce((counts, card) => ({ ...counts, [card.difficulty]: counts[card.difficulty] + 1 }), { easy: 0, medium: 0, hard: 0 });
  assert.deepEqual(difficulties, { easy: 40, medium: 20, hard: 20 });
  for (const [index, card] of deck.cards.entries()) {
    assert.match(card.prompt, /¿Quién soy\?$/u, `${card.id} termina con la pregunta solicitada`);
    assert.ok(card.answer);
    assert.ok(card.reference);
    assert.ok(Array.isArray(card.acceptedAnswers));
    assert.equal(card.prompt.includes(card.answer), false, `${card.id} no filtra el nombre como título de pista`);
    assert.equal(index < 40 ? card.difficulty === "easy" : card.difficulty !== "easy", true);
  }
  assert.equal(deck.cards[0].answer, "Noé");
  assert.equal(deck.cards[0].reference, "Génesis 6–9");
  assert.equal(deck.cards[39].answer, "Jesús");
  assert.equal(deck.cards[40].difficulty, "medium");
  assert.equal(deck.cards[60].difficulty, "hard");
});

test("Universo bíblico mapea 80 historias distintas a PNG neutrales 16:9 y conserva originales", () => {
  const deckDir = path.join(ROOT, "content/decks/universo-biblico");
  const archiveDir = path.join(ROOT, "assets/deck-source-originals/universo-biblico");
  const deck = JSON.parse(fs.readFileSync(path.join(deckDir, "cards.json"), "utf8"));
  const archive = fs.readdirSync(archiveDir).filter((filename) => /\.png$/i.test(filename));
  const assets = fs.readdirSync(deckDir).filter((filename) => /^asset-\d{3}\.png$/i.test(filename)).sort();
  assert.equal(archive.length, 80);
  assert.equal(assets.length, 80);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, 80);
  assert.deepEqual(deck.cards.map((card) => path.posix.basename(card.image)).sort(), assets);
  for (const [index, card] of deck.cards.entries()) {
    const filename = path.posix.basename(card.image);
    assert.equal(card.id, `universo-biblico-${String(index + 1).padStart(3, "0")}`);
    assert.match(card.image, /^\/media\/universo-biblico\/asset-\d{3}\.png$/);
    assert.equal(card.alt, "Imagen de una historia bíblica");
    assert.equal(card.type, "image");
    assert.ok(card.answer);
    const bytes = fs.readFileSync(path.join(deckDir, filename));
    assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a");
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    assert.ok(Math.abs(width / height - 16 / 9) < 0.002, `${card.id} mantiene proporción 16:9`);
  }
  const sourceNotes = fs.readFileSync(path.join(deckDir, "FUENTES.md"), "utf8");
  assert.match(sourceNotes, /76 imágenes de 1920×1080 y 4 de 1672×941/);
  assert.match(sourceNotes, /permiso de redistribución no identificados/i);
  const sourceRows = [...sourceNotes.matchAll(/^\| `asset-(\d{3})\.png` \| `([^`]+)` \| (.+) \|$/gm)];
  assert.equal(sourceRows.length, 80);
  sourceRows.forEach(([, number, original, title], index) => {
    assert.equal(Number(number), index + 1);
    assert.equal(title, deck.cards[index].answer);
    assert.ok(archive.includes(original), `${title} conserva el original usado para su mapeo`);
  });
});
