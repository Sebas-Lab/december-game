const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { evaluateMathPrompt, validateMathCard } = require("../lib/math");
const { cardsAtCurrentDifficulty, isDeckPlayable } = require("../lib/game-rules");

const ROOT = path.resolve(__dirname, "..");

function imageDimensions(filePath) {
  const data = fs.readFileSync(filePath);
  if (data.toString("hex", 0, 8) === "89504e470d0a1a0a") return { format: "png", width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2;
    while (offset < data.length) {
      if (data[offset] !== 0xff) { offset += 1; continue; }
      const marker = data[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const length = data.readUInt16BE(offset);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return { format: "jpeg", height: data.readUInt16BE(offset + 3), width: data.readUInt16BE(offset + 5) };
      }
      offset += length;
    }
  }
  return { format: "unknown", width: 0, height: 0 };
}

test("Normal respeta el mínimo disponible y excluye pilotos", () => {
  const normalDeck = { pilotOnly: false, pilotAllowed: false };
  assert.equal(isDeckPlayable(normalDeck, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false);
  assert.equal(isDeckPlayable(normalDeck, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(isDeckPlayable({ pilotOnly: true, pilotAllowed: true }, { availableCards: 80, minimumNormalCards: 40, mode: "normal" }), false);
  assert.equal(isDeckPlayable({ pilotOnly: false, pilotAllowed: true }, { availableCards: 40, minimumNormalCards: 40, invalid: true, mode: "normal" }), false);
});

test("Prueba permite pilotos con tarjetas disponibles y bloquea pilotos agotados", () => {
  const pilot = { pilotOnly: true, pilotAllowed: true };
  assert.equal(isDeckPlayable(pilot, { availableCards: 1, minimumNormalCards: 40, mode: "test" }), true);
  assert.equal(isDeckPlayable(pilot, { availableCards: 0, minimumNormalCards: 40, mode: "test" }), false);
  assert.equal(isDeckPlayable(pilot, { availableCards: 1, minimumNormalCards: 40, invalid: true, mode: "test" }), false);
});

test("stepped agota easy, luego medium y al final hard sin saltar niveles", () => {
  const allCards = [
    { id: "h1", difficulty: "hard" },
    { id: "m1", difficulty: "medium" },
    { id: "e1", difficulty: "easy" },
    { id: "m2", difficulty: "medium" },
    { id: "e2", difficulty: "easy" },
  ];
  let available = allCards;
  const sequence = [];
  while (available.length) {
    const eligible = cardsAtCurrentDifficulty(available, {
      totalCards: allCards.length,
      usedCount: sequence.length,
      difficultyMode: "gradual",
      progressionStyle: "stepped",
    });
    assert.ok(eligible.length, "si quedan tarjetas, debe haber un nivel elegible");
    const level = eligible[0].difficulty;
    assert.ok(eligible.every((card) => card.difficulty === level), "solo ofrece el nivel más fácil disponible");
    sequence.push(level);
    available = available.filter((card) => card.id !== eligible[0].id);
  }
  assert.deepEqual(sequence, ["easy", "easy", "medium", "medium", "hard"]);
});

test("todas las categorías del catálogo usan progresión estricta stepped", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  assert.equal(catalog.categories.length, 61);
  for (const category of catalog.categories) assert.equal(category.progressionStyle, "stepped", category.id);
});

test("todos los mazos integrados agotan easy, medium y hard en orden sin saltos", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const rank = { easy: 0, medium: 1, hard: 2 };
  for (const category of catalog.categories) {
    if (!category.deckFile) continue;
    const file = path.join(ROOT, "content", category.deckFile);
    const deck = JSON.parse(fs.readFileSync(file, "utf8"));
    let available = deck.cards;
    let previousRank = -1;
    let usedCount = 0;
    while (available.length) {
      const eligible = cardsAtCurrentDifficulty(available, {
        totalCards: deck.cards.length,
        usedCount,
        difficultyMode: category.difficultyMode,
        progressionStyle: category.progressionStyle,
      });
      assert.ok(eligible.length, `${category.id} conserva tarjetas elegibles`);
      const difficultyRank = rank[eligible[0].difficulty];
      assert.notEqual(difficultyRank, undefined, `${category.id} tiene dificultad válida`);
      assert.ok(eligible.every((card) => card.difficulty === eligible[0].difficulty), `${category.id} no mezcla niveles`);
      assert.ok(difficultyRank >= previousRank, `${category.id} no retrocede de nivel`);
      previousRank = difficultyRank;
      available = available.filter((card) => card.id !== eligible[0].id);
      usedCount++;
    }
    assert.equal(usedCount, deck.cards.length, category.id);
  }
});

test("evalúa las operaciones sin eval y valida respuestas correctas e incorrectas", () => {
  const examples = [
    ["1 + 5 = ?", 6],
    ["30 − 5 = ?", 25],
    ["12 × 12 = ?", 144],
    ["144 ÷ 12 = ?", 12],
  ];
  for (const [prompt, expected] of examples) assert.equal(evaluateMathPrompt(prompt), expected);
  assert.equal(validateMathCard({ prompt: "2 + 3 = ?", answer: "5" }), null);
  assert.match(validateMathCard({ prompt: "2 + 3 = ?", answer: "6" }), /no coincide/);
  assert.notEqual(validateMathCard({ prompt: "2 + 3 + 4 = ?", answer: "9" }), null);
  assert.notEqual(validateMathCard({ prompt: "12 ÷ 0 = ?", answer: "0" }), null);
  assert.notEqual(validateMathCard({ prompt: "8 ÷ 3 = ?", answer: "2.6666666666666665" }), null);
  assert.notEqual(validateMathCard({ prompt: "3 − 5 = ?", answer: "-2" }), null);
  assert.equal(evaluateMathPrompt("150 − 125 = ?"), 25);
});

test("Marvel: las tres primeras imágenes tienen respuestas y dificultades correctas", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/personajes-marvel/cards.json"), "utf8"));
  assert.deepEqual(deck.cards.slice(0, 3).map(({ id, image, answer, acceptedAnswers, difficulty }) => ({ id, image: path.basename(image), answer, acceptedAnswers, difficulty })), [
    { id: "personajes-marvel-001", image: "asset-001.png", answer: "Capitán América", acceptedAnswers: ["Steve Rogers", "Captain America"], difficulty: "easy" },
    { id: "personajes-marvel-002", image: "asset-002.png", answer: "Hawkeye", acceptedAnswers: ["Clint Barton"], difficulty: "medium" },
    { id: "personajes-marvel-003", image: "asset-003.png", answer: "Iron Man", acceptedAnswers: ["Tony Stark"], difficulty: "easy" },
  ]);
});

test("Marvel: las 40 tarjetas oficiales tienen imágenes locales únicas y normalizadas", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/personajes-marvel/cards.json"), "utf8"));
  assert.equal(deck.cards.length, 40);
  assert.equal(fs.existsSync(path.join(ROOT, "content/decks/personajes-marvel/pending")), false);
  assert.ok(deck.cards.some(card => card.answer === "Reed Richards" && card.image.endsWith("asset-034.png")));
  assert.ok(deck.cards.some(card => card.answer === "Invisible Woman" && card.image.endsWith("asset-039.png")));
  const category = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8")).categories.find(item => item.id === "personajes-marvel");
  assert.equal(category.targetCards, 40);
  assert.equal(category.pilotOnly, false, "el mínimo disponible debe habilitar Normal automáticamente al llegar a 40");
  assert.equal(category.pilotAllowed, false);
  assert.equal(isDeckPlayable(category, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false);
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 40);
  assert.deepEqual(
    deck.cards.map(card => path.basename(card.image)).sort(),
    Array.from({ length: 40 }, (_, index) => `asset-${String(index + 1).padStart(3, "0")}.png`),
  );
  for (const card of deck.cards) {
    assert.equal(card.type, "image");
    assert.match(card.image, /^\/media\/personajes-marvel\/asset-\d{3}\.png$/);
    assert.ok(["easy", "medium", "hard"].includes(card.difficulty));
    assert.ok(Array.isArray(card.acceptedAnswers));
    const imagePath = path.join(ROOT, "content/decks/personajes-marvel", path.basename(card.image));
    const image = fs.readFileSync(imagePath);
    assert.equal(image.readUInt32BE(16), 1920, `${card.id} image width`);
    assert.equal(image.readUInt32BE(20), 1080, `${card.id} image height`);
  }
});

test("Medios de transporte, instrumentos musicales y logos usan rutas neutrales y disponibilidad correcta", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  assert.equal(catalog.minimumNormalCards, 40, "el mínimo global de Normal no cambia");
  assert.deepEqual(catalog.categories.filter(item => item.minimumNormalCards !== undefined).map(item => item.id), ["instrumentos-musicales"], "solo el mazo autorizado tiene excepción");
  const checks = [
    ["medios-transporte", 40, 40],
    ["instrumentos-musicales", 30, 30],
    ["logos-marcas", 40, 40],
  ];
  for (const [id, count, normalMinimum] of checks) {
    const directory = path.join(ROOT, "content/decks", id);
    const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
    const category = catalog.categories.find(item => item.id === id);
    assert.equal(deck.cards.length, count, id);
    assert.equal(category.targetCards, normalMinimum, id);
    assert.equal(category.minimumNormalCards ?? 40, normalMinimum, id);
    assert.equal(category.pilotAllowed, false, id);
    assert.equal(category.pilotOnly, false, id);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, count, `${id} IDs únicos`);
    assert.equal(new Set(deck.cards.map(card => card.image)).size, count, `${id} rutas únicas`);
    assert.equal(fs.readdirSync(directory).filter(file => /^asset-\d{3}\.png$/.test(file)).length, count, `${id} archivos neutrales`);
    for (const card of deck.cards) {
      assert.match(card.image, new RegExp(`^/media/${id}/asset-\\d{3}\\.png$`), card.id);
      assert.ok(fs.existsSync(path.join(directory, path.basename(card.image))), `${card.id} image`);
      assert.ok(["easy", "medium", "hard"].includes(card.difficulty), card.id);
    }
    if (id === "instrumentos-musicales") {
      assert.equal(isDeckPlayable(category, { availableCards: 30, minimumNormalCards: category.minimumNormalCards, mode: "normal" }), true);
      assert.equal(isDeckPlayable(category, { availableCards: 29, minimumNormalCards: category.minimumNormalCards, mode: "normal" }), false);
      assert.equal(isDeckPlayable(category, { availableCards: 30, minimumNormalCards: category.minimumNormalCards, mode: "test" }), false);
    } else {
      assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
    }
  }
  const logoDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/logos-marcas/cards.json"), "utf8"));
  assert.deepEqual(logoDeck.cards.filter(card => Number(card.id.slice(-3)) >= 41).map(card => card.answer), [
    "Crocs", "Pizza Hut", "Subway", "BAC", "Claro", "Dos Pinos", "Heineken", "Popeyes", "Warner Bros.",
    "Auto Mercado", "Banco Nacional", "Chili's", "Extreme Tech", "Imperial", "PriceSmart",
  ]);
});

test("Pokémon, videojuegos y banderas: 40 nombres, archivos y rutas únicos por mazo", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const expectedPokemon = ["Articuno", "Beedrill", "Bellsprout", "Bulbasaur", "Chansey", "Cubone", "Ditto", "Exeggcute", "Farfetch'd", "Gastly", "Grimer", "Growlithe", "Koffing", "Lickitung", "Magnemite", "Mankey", "Moltres", "Muk", "Nidoran♀", "Nidorina", "Nidorino", "Oddish", "Pidgeotto", "Pinsir", "Poliwhirl", "Ponyta", "Rattata", "Sandshrew", "Scyther", "Seadra", "Seel", "Slowpoke", "Snorlax", "Staryu", "Tentacool", "Tentacruel", "Vulpix", "Weedle", "Weezing", "Zapdos"];
  const expectedGames = ["Bomberman", "Bowser", "Carl Johnson", "César Vialpando", "Coco Bandicoot", "Crash Bandicoot", "Dante", "Donkey Kong", "Ellie", "GLaDOS", "Gustave", "Jill Valentine", "Joel Miller", "Kirby", "Knuckles", "Kratos", "Lara Croft", "Link", "Luigi", "Mario", "Mega Man", "Miles Morales", "Nathan Drake", "The Onion King", "Pac-Man", "Princess Peach", "Rayman", "Ryu", "Ryu Hayabusa", "Samus Aran", "Scorpion", "Simon Belmont", "Sonic", "Sora", "Spyro", "Steve", "Sub-Zero", "Tails", "Terry Bogard", "Yoshi"];
  const expectedCountries = ["Alemania", "Arabia Saudita", "Argentina", "Australia", "Brasil", "Canadá", "China", "Colombia", "Corea del Sur", "Cuba", "Dinamarca", "Egipto", "España", "Estados Unidos", "Filipinas", "Finlandia", "Francia", "Grecia", "India", "Indonesia", "Irlanda", "Israel", "Italia", "Jamaica", "Japón", "México", "Nepal", "Noruega", "Nueva Zelanda", "Países Bajos", "Portugal", "Reino Unido", "Rusia", "Sudáfrica", "Suecia", "Suiza", "Tailandia", "Turquía", "Ucrania", "Vietnam"];

  for (const [id, expected] of [["pokemon-1ra-generacion", expectedPokemon], ["personajes-videojuegos", expectedGames], ["banderas", expectedCountries]]) {
    const directory = path.join(ROOT, "content/decks", id);
    const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
    const category = catalog.categories.find(item => item.id === id);
    assert.equal(deck.cards.length, 40, id);
    assert.equal(category.targetCards, 40, id);
    assert.equal(category.pilotOnly, false, id);
    assert.equal(category.pilotAllowed, id === "pokemon-1ra-generacion", id);
    assert.equal(isDeckPlayable(category, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false, id);
    assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true, id);
    assert.deepEqual(new Set(deck.cards.map(card => card.answer)), new Set(expected), `${id} respuestas correctas y completas`);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, 40, `${id} IDs únicos`);
    assert.equal(new Set(deck.cards.map(card => card.image)).size, 40, `${id} rutas únicas`);
    const imageFiles = fs.readdirSync(directory).filter(file => /\.(?:png|jpe?g)$/i.test(file));
    assert.equal(imageFiles.length, 40, `${id} originales`);
    assert.deepEqual(
      deck.cards.map(card => decodeURIComponent(path.posix.basename(card.image))).sort((a, b) => a.localeCompare(b, "es")),
      imageFiles.sort((a, b) => a.localeCompare(b, "es")),
      `${id} todas las imágenes se usan una sola vez`,
    );
    for (const card of deck.cards) {
      assert.equal(card.type, "image", card.id);
      assert.ok(["easy", "medium", "hard"].includes(card.difficulty), card.id);
      assert.ok(card.answer && card.alt, card.id);
      assert.match(card.image, /^\/media\/[a-z0-9-]+\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+\.(?:png|jpe?g)$/i, card.id);
      const filePath = path.join(directory, decodeURIComponent(path.posix.basename(card.image)));
      const dimensions = imageDimensions(filePath);
      assert.ok(["png", "jpeg"].includes(dimensions.format), `${card.id} format`);
      assert.ok(dimensions.width >= 1920 && dimensions.height >= 1080, `${card.id} ${dimensions.width}x${dimensions.height}`);
      if (id === "pokemon-1ra-generacion") assert.deepEqual([dimensions.width, dimensions.height], [1920, 1080], `${card.id} Pokémon source size`);
    }
  }
  const pokemon = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  assert.equal(pokemon.cards.filter(card => /^pokemon-\d{3}$/.test(card.id)).length, 17, "17 IDs Pokémon correctos conservados");
});

test("los cuatro mazos de texto tienen 40 tarjetas y direcciones correctas", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const source = JSON.parse(fs.readFileSync(path.join(ROOT, "content/sources/versiculos-rvr1960.json"), "utf8"));
  const verses = new Map(source.verses.map(verse => [verse.id, verse]));
  for (const [id, direction] of [
    ["versiculos-biblicos", "text-to-reference"],
    ["versiculos-biblicos-invertidos", "reference-to-text"],
  ]) {
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/decks/${id}/cards.json`), "utf8"));
    assert.equal(deck.cards.length, 40, id);
    assert.equal(catalog.categories.find(category => category.id === id).targetCards, 40);
    assert.equal(new Set(deck.cards.map(card => card.sourceId)).size, 40, `${id} referencias sin duplicar`);
    for (const card of deck.cards) {
      assert.equal(card.type, "text");
      assert.equal(card.direction, direction);
      const verse = verses.get(card.sourceId);
      assert.ok(verse, `${card.id} sourceId`);
      assert.ok(verse.reference && verse.text);
    }
  }

  const words = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/palabras-incompletas/cards.json"), "utf8"));
  assert.equal(words.cards.length, 40);
  for (const card of words.cards) {
    const mask = Array.from(card.prompt), answer = Array.from(card.answer);
    const hidden = mask.filter(letter => letter === "_").length;
    assert.equal(mask.length, answer.length, card.id);
    assert.ok((card.difficulty === "easy" && hidden === 1) || (card.difficulty === "medium" && hidden === 2) || (card.difficulty === "hard" && [2, 3].includes(hidden)), card.id);
    assert.ok(mask.every((letter, index) => letter === "_" || letter === answer[index]), card.id);
  }
});

test("Números romanos conserva los 40 valores y sus niveles de dificultad", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/numeros-romanos/cards.json"), "utf8"));
  const pairs = [
    ["I", 1], ["II", 2], ["III", 3], ["IV", 4], ["V", 5], ["VI", 6], ["VII", 7], ["VIII", 8], ["IX", 9], ["X", 10],
    ["XI", 11], ["XII", 12], ["XIII", 13], ["XIV", 14], ["XV", 15], ["XVI", 16], ["XVIII", 18], ["XIX", 19], ["XX", 20], ["XXI", 21], ["XXIV", 24], ["XXV", 25], ["XXVII", 27], ["XXIX", 29], ["XXX", 30],
    ["XXXII", 32], ["XXXIV", 34], ["XXXVIII", 38], ["XXXIX", 39], ["XL", 40], ["XLII", 42], ["XLIV", 44], ["XLIX", 49], ["L", 50], ["LIV", 54], ["LVIII", 58], ["LX", 60], ["LXIX", 69], ["XC", 90], ["C", 100],
  ];
  const category = catalog.categories.find(item => item.id === "numeros-romanos");
  assert.equal(deck.cards.length, 40);
  assert.equal(category.targetCards, 40);
  assert.equal(category.pilotAllowed, false);
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
  deck.cards.forEach((card, index) => {
    assert.equal(card.type, "text");
    assert.equal(card.prompt, pairs[index][0]);
    assert.equal(card.answer, String(pairs[index][1]));
    assert.equal(card.difficulty, index < 10 ? "easy" : index < 25 ? "medium" : "hard");
  });
});

test("Pokémon 1ra generación: las imágenes integradas existen, son únicas y conservan resolución original", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "pokemon-1ra-generacion");
  const directory = path.join(ROOT, "content/decks/pokemon-1ra-generacion");
  const originalFiles = fs.readdirSync(directory).filter(file => file.endsWith(".png"));
  assert.equal(originalFiles.length, 40);
  assert.equal(deck.cards.length, 40);
  assert.equal(category.targetCards, 40);
  assert.equal(category.pilotAllowed, true);
  assert.equal(category.pilotOnly, false);
  assert.equal(isDeckPlayable(category, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false);
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(isDeckPlayable(category, { availableCards: 24, minimumNormalCards: 40, mode: "test" }), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
  assert.equal(new Set(deck.cards.map(card => card.answer.toLocaleLowerCase("en"))).size, 40);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 40);
  for (const card of deck.cards) {
    assert.equal(card.type, "image");
    assert.ok(card.answer);
    assert.match(card.image, /^\/media\/pokemon-1ra-generacion\/.+\.png$/);
    const filename = decodeURIComponent(path.posix.basename(card.image));
    assert.ok(originalFiles.includes(filename));
    const bytes = fs.readFileSync(path.join(directory, filename));
    assert.equal(bytes.readUInt32BE(16), 1920, `${card.id} width`);
    assert.equal(bytes.readUInt32BE(20), 1080, `${card.id} height`);
  }
});

test("Pokémon 4ta generación integra sus 40 imágenes, respuestas y dificultades", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "pokemon-4ta-generacion");
  const directory = path.join(ROOT, "content/decks/pokemon-4ta-generacion");
  const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
  const expectedAnswers = [
    "Shinx", "Luxio", "Rampardos", "Shieldon", "Bastiodon", "Wormadam (Sandy Cloak)", "Mothim", "Combee",
    "Shellos (East Sea)", "Gastrodon (West Sea)", "Ambipom", "Drifloon", "Stunky", "Skuntank", "Bronzor",
    "Bonsly", "Chatot", "Spiritomb", "Gible", "Gabite", "Munchlax", "Croagunk", "Toxicroak", "Carnivine",
    "Finneon", "Lumineon", "Mantyke", "Snover", "Weavile", "Magnezone", "Lickilicky", "Tangrowth", "Yanmega",
    "Uxie", "Mesprit", "Azelf", "Dialga", "Palkia", "Heatran", "Regigigas",
  ];
  assert.equal(category.name, "Pokémon 4ta generación");
  assert.equal(category.deckFile, "decks/pokemon-4ta-generacion/cards.json");
  assert.equal(category.targetCards, 40);
  assert.equal(category.pilotAllowed, false);
  assert.equal(deck.id, "pokemon-4ta-generacion");
  assert.equal(deck.cards.length, 40);
  assert.deepEqual(deck.cards.map(card => card.answer), expectedAnswers);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 40);
  const difficultyCounts = { easy: 0, medium: 0, hard: 0 };
  for (const [index, card] of deck.cards.entries()) {
    difficultyCounts[card.difficulty]++;
    assert.equal(card.id, `pokemon-4ta-generacion-${String(index + 1).padStart(3, "0")}`);
    assert.equal(card.type, "image");
    assert.equal(card.alt, "Ilustración de un Pokémon de cuarta generación");
    assert.doesNotMatch(card.alt, new RegExp(card.answer, "i"));
    assert.match(card.image, /^\/media\/pokemon-4ta-generacion\/asset-\d{3}\.jpg$/);
    assert.equal(card.source.author, null);
    assert.match(card.source.license, /pendientes de verificación/);
    const imagePath = path.join(directory, path.posix.basename(card.image));
    assert.ok(fs.existsSync(imagePath), `${card.id} imagen local`);
    assert.deepEqual([imageDimensions(imagePath).width, imageDimensions(imagePath).height], [1920, 1080], card.id);
  }
  assert.deepEqual(difficultyCounts, { easy: 12, medium: 20, hard: 8 });
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "test" }), false);
});

test("las 40 operaciones matemáticas tienen una sola etapa y respuesta correcta", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/operaciones-matematicas/cards.json"), "utf8"));
  assert.equal(deck.cards.length, 40);
  for (const card of deck.cards) {
    assert.equal(validateMathCard(card), null, `${card.id}: ${card.prompt}`);
    assert.equal((card.prompt.match(/[+−×÷]/g) || []).length, 1, card.id);
    assert.doesNotMatch(card.prompt, /[()=]/, card.id);
  }
});

test("Frases de películas y Dichos populares incompletos tienen 40 pistas privadas sin títulos duplicados", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const expected = [
    ["frases-peliculas", "Frases de películas"],
    ["refranes-dichos-incompletos", "Dichos populares incompletos"],
  ];
  for (const [id, name] of expected) {
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/decks/${id}/cards.json`), "utf8"));
    const category = catalog.categories.find(item => item.id === id);
    assert.equal(category.name, name);
    assert.equal(category.targetCards, 40);
    assert.equal(deck.id, id);
    assert.equal(deck.cards.length, 40);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
    assert.equal(new Set(deck.cards.map(card => card.prompt)).size, 40);
    for (const [index, card] of deck.cards.entries()) {
      assert.equal(card.id, `${id}-${String(index + 1).padStart(3, "0")}`);
      assert.equal(card.type, "text");
      assert.ok(card.prompt && card.answer);
      assert.equal(Object.hasOwn(card, "title"), false, `${card.id} no repite la pista en un título`);
      assert.equal(card.difficulty, index < 10 ? "easy" : index < 27 ? "medium" : "hard");
    }
  }
  const films = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/frases-peliculas/cards.json"), "utf8")).cards;
  assert.equal(films[0].prompt, "No, yo soy tu padre");
  assert.equal(films[0].answer, "Star Wars: Episodio V — El Imperio contraataca");
  assert.equal(films[7].prompt, "No se trata de lo fuerte que golpeas, sino de la fuerza con la que puedes recibir un golpe y seguir avanzando");
  const sayings = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/refranes-dichos-incompletos/cards.json"), "utf8")).cards;
  assert.deepEqual([sayings[0].prompt, sayings[0].answer], ["A caballo regalado…", "No se le mira el diente"]);
  assert.deepEqual([sayings[39].prompt, sayings[39].answer], ["Dios los cría…", "Y ellos se juntan"]);
});
