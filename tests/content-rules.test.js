const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { evaluateMathPrompt, validateMathCard } = require("../lib/math");
const { cardsAtCurrentDifficulty, isDeckPlayable, shuffledCardsByDifficulty } = require("../lib/game-rules");
const { loadContent, resolveVerseCard } = require("../lib/content");

const ROOT = path.resolve(__dirname, "..");

function romanToDecimal(numeral) {
  const value = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let index = 0; index < numeral.length; index++) {
    const current = value[numeral[index]];
    const next = value[numeral[index + 1]] || 0;
    total += current < next ? -current : current;
  }
  return total;
}

function decimalToRoman(number) {
  const symbols = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let roman = "";
  for (const [value, symbol] of symbols) while (number >= value) { roman += symbol; number -= value; }
  return roman;
}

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

test("las metas solicitadas reutilizan mazos e historiales existentes sin inventar contenido", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const goals = new Map([
    ["pokemon-1ra-generacion", 80], ["pokemon-2da-generacion", 80], ["pokemon-3ra-generacion", 80], ["pokemon-4ta-generacion", 80],
    ["letra-de-canciones", 80], ["frases-peliculas", 70], ["refranes-dichos-incompletos", 60], ["numeros-romanos", 60], ["operaciones-matematicas", 60], ["peliculas", 80], ["artistas-musicales", 80], ["personajes-videojuegos", 80],
    ["videojuegos", 90], ["logos-marcas", 73], ["empresas-cadenas-comida", 80], ["aplicaciones-digitales", 80],
  ]);
  for (const [id, target] of goals) {
    const category = catalog.categories.find((item) => item.id === id);
    assert.ok(category, `${id} está en el catálogo`);
    assert.equal(category.targetCards, target, id);
    assert.ok(fs.existsSync(path.join(ROOT, "content", category.deckFile)), `${id} conserva una plantilla`);
  }
  for (const id of ["pokemon-1ra-generacion", "pokemon-4ta-generacion", "personajes-videojuegos", "logos-marcas", "aplicaciones-digitales"]) {
    const category = catalog.categories.find((item) => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    assert.equal(deck.cards.length, id === "logos-marcas" ? 73 : 80, `${id} integra el mazo completo`);
  }
  for (const id of ["pokemon-2da-generacion", "pokemon-3ra-generacion", "peliculas", "videojuegos", "artistas-musicales", "empresas-cadenas-comida"]) {
    const category = catalog.categories.find((item) => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    const expectedCount = id === "videojuegos" ? 90 : 80;
    assert.equal(deck.cards.length, expectedCount, `${id} integra el mazo completo`);
    assert.equal(category.difficultyMode, "fixed", `${id} conserva el orden sin inventar niveles`);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, expectedCount, `${id} conserva IDs únicos`);
    assert.equal(new Set(deck.cards.map(card => card.image)).size, expectedCount, `${id} conserva imágenes únicas`);
    assert.ok(deck.cards.every(card => card.image.startsWith(`/media/${id}/`) && /^asset-\d{3}\.(?:png|jpe?g|webp)$/i.test(path.posix.basename(card.image))), `${id} usa nombres públicos neutrales`);
    assert.ok(deck.cards.every(card => !card.difficulty && card.alt !== card.answer), `${id} no inventa niveles ni expone la respuesta en alt`);
  }
  const songsCategory = catalog.categories.find(item => item.id === "letra-de-canciones");
  const songsDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", songsCategory.deckFile), "utf8"));
  assert.equal(songsDeck.cards.length, 80);
  assert.ok(songsDeck.cards.every(card => card.type === "audio" && card.audioFile && card.title && card.answer));
  assert.equal(songsCategory.activationPending, undefined);
  assert.equal(songsCategory.gameMode, "free-for-all");
  const aDondeVamos = songsDeck.cards.find(card => card.audioFile === "a_donde_vamos_a_parar.mp3");
  assert.equal(aDondeVamos.artist, "Marco Antonio Solís");
  assert.equal(aDondeVamos.answer, "A dónde vamos a parar — Marco Antonio Solís");
  assert.equal(songsDeck.cards.filter(card => card.metadataNeedsReview).length, 0);
  const first = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  const fourth = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-4ta-generacion/cards.json"), "utf8"));
  const firstAnswers = new Set(first.cards.map((card) => card.answer.normalize("NFKC").toLocaleLowerCase("en")));
  assert.equal(fourth.cards.some((card) => firstAnswers.has(card.answer.normalize("NFKC").toLocaleLowerCase("en"))), false, "los mazos Pokémon existentes no se solapan");
  assert.equal(catalog.categories.find((item) => item.id === "personajes-harry-potter").name, "Universo Harry Potter");
  assert.equal(catalog.categories.find((item) => item.id === "dragon-ball-z").name, "Universo Dragon Ball");
  for (const [id, name] of [
    ["empresas-cadenas-comida", "Logos de comida"],
    ["logos-marcas", "Logos de empresas"], ["partes-items-carro", "Partes de un carro"],
    ["pokemon-1ra-generacion", "Pokémon 1.ª generación"], ["pokemon-2da-generacion", "Pokémon 2.ª generación"],
    ["pokemon-3ra-generacion", "Pokémon 3.ª generación"], ["pokemon-4ta-generacion", "Pokémon 4.ª generación"], ["marcas-carros", "Marcas de carros"],
  ]) assert.equal(catalog.categories.find(item => item.id === id)?.name, name, id);
  for (const id of ["personajes-television-animacion", "series", "actores-actrices", "sonidos-populares", "universo-biblico", "libros-de-la-biblia", "hazanas-biblicas", "pokemon-experto"]) {
    assert.equal(catalog.categories.some(item => item.id === id), true, `${id} está en el catálogo solicitado`);
  }
  for (const id of ["personajes-disney", "personajes-pixar", "personajes-dreamworks", "personajes-caricaturas-clasicas", "titulos-animes"]) {
    assert.equal(catalog.categories.some(item => item.id === id), false, `${id} fue fusionado fuera del catálogo activo`);
  }
  const marvelCategory = catalog.categories.find(item => item.id === "personajes-marvel");
  assert.equal(marvelCategory.targetCards, 80);
  assert.equal(marvelCategory.minimumNormalCards ?? catalog.minimumNormalCards, 40);
  assert.equal(marvelCategory.pilotOnly, false);
  assert.equal(catalog.categories.find(item => item.id === "personajes-dc").targetCards, 80);
  for (const id of ["comidas", "juegos-mesa", "bebidas", "cosas-picar", "escuela-aprendizaje"]) {
    assert.equal(catalog.categories.some(item => item.id === id), false, `${id} permanece fuera del catálogo activo`);
  }
  const residentCategory = catalog.categories.find(item => item.id === "universo-resident");
  const residentDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", residentCategory.deckFile), "utf8"));
  assert.equal(residentDeck.cards.length, 40, "Resident Evil integra las imágenes entregadas con respuestas verificadas");
  const marioCategory = catalog.categories.find(item => item.id === "mario-bros");
  assert.equal(marioCategory.name, "Universo Mario Bros");
  assert.equal(marioCategory.section, "Universos");
  const marioDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", marioCategory.deckFile), "utf8"));
  assert.equal(marioDeck.cards.length, 60, "Mario integra las imágenes proporcionadas con nombres neutrales y respuestas derivadas de los archivos");
  const popularSounds = catalog.categories.find(item => item.id === "sonidos-populares");
  assert.equal(popularSounds.name, "Sonidos Populares");
  assert.equal(popularSounds.section, "Música");
  assert.equal(popularSounds.activationPending, undefined);
  assert.equal(popularSounds.gameMode, "free-for-all");
  assert.equal(popularSounds.targetCards, 70);
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, "content", popularSounds.deckFile), "utf8")).cards.length, 70, "sonidos integra los 70 clips en Todos contra todos");
});

test("las colas sin dificultad siguen a easy, medium y hard y conservan el orden aprobado", () => {
  const cards = [
    { id: "tail-1" }, { id: "hard-1", difficulty: "hard" }, { id: "easy-1", difficulty: "easy" },
    { id: "medium-1", difficulty: "medium" }, { id: "tail-2" },
  ];
  const order = shuffledCardsByDifficulty(cards, { difficultyMode: "gradual", progressionStyle: "stepped", allowUnratedTail: true, random: () => 0 });
  assert.deepEqual(order.slice(-2).map(card => card.id), ["tail-1", "tail-2"]);
  assert.deepEqual(order.slice(0, 3).map(card => card.difficulty), ["easy", "medium", "hard"]);
  let available = cards;
  for (const level of ["easy", "medium", "hard"]) {
    const eligible = cardsAtCurrentDifficulty(available, { difficultyMode: "gradual", progressionStyle: "stepped", allowUnratedTail: true });
    assert.ok(eligible.length);
    assert.ok(eligible.every(card => card.difficulty === level));
    available = available.filter(card => card.id !== eligible[0].id);
  }
  const tail = cardsAtCurrentDifficulty(available, { difficultyMode: "gradual", progressionStyle: "stepped", allowUnratedTail: true });
  assert.deepEqual(tail.map(card => card.id), ["tail-1", "tail-2"]);
});

test("la nueva mezcla conserva fáciles primero y evita repetir casi el mismo prefijo", () => {
  const cards = [
    ...Array.from({ length: 6 }, (_, index) => ({ id: `e${index}`, difficulty: "easy" })),
    ...Array.from({ length: 4 }, (_, index) => ({ id: `m${index}`, difficulty: "medium" })),
    ...Array.from({ length: 3 }, (_, index) => ({ id: `h${index}`, difficulty: "hard" })),
  ];
  const firstCycle = shuffledCardsByDifficulty(cards, {
    difficultyMode: "gradual",
    progressionStyle: "stepped",
    random: () => 0,
  });
  const nextCycle = shuffledCardsByDifficulty(cards, {
    difficultyMode: "gradual",
    progressionStyle: "stepped",
    previousOrder: firstCycle.map((card) => card.id),
    random: () => 0,
  });
  assert.deepEqual(firstCycle.map((card) => card.difficulty), [
    ...Array(6).fill("easy"), ...Array(4).fill("medium"), ...Array(3).fill("hard"),
  ]);
  assert.equal(new Set(firstCycle.map((card) => card.id)).size, cards.length, "no repite tarjetas dentro del ciclo");
  const samePrefixPositions = firstCycle.slice(0, 5).filter((card, index) => card.id === nextCycle[index].id).length;
  assert.ok(samePrefixPositions < 4, "un reinicio no reproduce casi el mismo prefijo de cinco tarjetas");
});

test("todas las categorías del catálogo usan progresión estricta stepped", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  assert.equal(catalog.categories.length, 55);
  for (const category of catalog.categories) assert.equal(category.progressionStyle, "stepped", category.id);
});

test("las cinco categorías Pokémon barajan todas las tarjetas sin agrupar por dificultad", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const ids = ["pokemon-1ra-generacion", "pokemon-2da-generacion", "pokemon-3ra-generacion", "pokemon-4ta-generacion", "pokemon-experto"];
  for (const id of ids) {
    const category = catalog.categories.find(item => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    assert.equal(deck.cards.length, category.targetCards, `${id} conserva sus ${category.targetCards} tarjetas`);
    assert.equal(category.shuffleAllCards, true, `${id} solicita orden aleatorio completo`);
    const shuffled = shuffledCardsByDifficulty(deck.cards, {
      difficultyMode: category.difficultyMode, progressionStyle: category.progressionStyle,
      allowUnratedTail: Boolean(category.allowUnratedTail), shuffleAllCards: category.shuffleAllCards, random: () => 0,
    });
    assert.equal(shuffled.length, category.targetCards);
    assert.deepEqual(new Set(shuffled.map(card => card.id)), new Set(deck.cards.map(card => card.id)));
    const eligible = cardsAtCurrentDifficulty(deck.cards, {
      totalCards: category.targetCards, usedCount: 0, difficultyMode: category.difficultyMode,
      progressionStyle: category.progressionStyle, allowUnratedTail: Boolean(category.allowUnratedTail),
      shuffleAllCards: category.shuffleAllCards,
    });
    assert.equal(eligible.length, category.targetCards, `${id} puede sacar cualquier nivel desde la primera ronda`);
  }
});

test("los mazos graduales agotan niveles; los fijos preservan el orden salvo que pidan mezcla", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const rank = { easy: 0, medium: 1, hard: 2 };
  for (const category of catalog.categories) {
    if (!category.deckFile) continue;
    const file = path.join(ROOT, "content", category.deckFile);
    const deck = JSON.parse(fs.readFileSync(file, "utf8"));
    if (category.shuffleAllCards) {
      const shuffled = shuffledCardsByDifficulty(deck.cards, {
        difficultyMode: category.difficultyMode,
        progressionStyle: category.progressionStyle,
        allowUnratedTail: Boolean(category.allowUnratedTail),
        shuffleAllCards: true,
        random: () => 0,
      });
      assert.equal(shuffled.length, deck.cards.length, `${category.id} mezcla todas las tarjetas`);
      assert.deepEqual(new Set(shuffled.map(card => card.id)), new Set(deck.cards.map(card => card.id)), `${category.id} no omite ni duplica tarjetas`);
      assert.notDeepEqual(shuffled, deck.cards, `${category.id} no conserva el orden lineal de origen`);
      const eligible = cardsAtCurrentDifficulty(deck.cards, {
        totalCards: deck.cards.length, usedCount: 0, difficultyMode: category.difficultyMode,
        progressionStyle: category.progressionStyle, allowUnratedTail: Boolean(category.allowUnratedTail), shuffleAllCards: true,
      });
      assert.equal(eligible.length, deck.cards.length, `${category.id} no agrupa la salida por dificultad`);
      continue;
    }
    if (category.difficultyMode === "fixed") {
      assert.ok(deck.cards.every(card => card.difficulty === undefined), `${category.id} no inventa niveles`);
      const fixedOrder = shuffledCardsByDifficulty(deck.cards, { difficultyMode: "fixed", progressionStyle: category.progressionStyle, shuffleFixed: Boolean(category.shuffleFixed), random: () => 0 });
      if (category.shuffleFixed) {
        assert.deepEqual(new Set(fixedOrder), new Set(deck.cards), `${category.id} conserva todas las tarjetas`);
        assert.notDeepEqual(fixedOrder, deck.cards, `${category.id} mezcla el orden expresamente solicitado`);
      } else {
        assert.deepEqual(fixedOrder, deck.cards, `${category.id} conserva el orden de origen`);
      }
      assert.deepEqual(cardsAtCurrentDifficulty(deck.cards, { totalCards: deck.cards.length, usedCount: 0, difficultyMode: "fixed", progressionStyle: category.progressionStyle }), deck.cards);
      continue;
    }
    let available = deck.cards;
    let previousRank = -1;
    let usedCount = 0;
    while (available.length) {
      const eligible = cardsAtCurrentDifficulty(available, {
        totalCards: deck.cards.length,
        usedCount,
        difficultyMode: category.difficultyMode,
        progressionStyle: category.progressionStyle,
        allowUnratedTail: Boolean(category.allowUnratedTail),
      });
      assert.ok(eligible.length, `${category.id} conserva tarjetas elegibles`);
      const currentCard = eligible[0];
      if (currentCard.difficulty === undefined) {
        assert.equal(category.allowUnratedTail, true, `${category.id} solo admite cola sin nivel explícita`);
        assert.ok(previousRank >= rank.hard, `${category.id} ofrece la cola después de hard`);
        assert.ok(eligible.every(card => card.difficulty === undefined), `${category.id} conserva junta la cola sin nivel`);
      } else {
        const difficultyRank = rank[currentCard.difficulty];
        assert.notEqual(difficultyRank, undefined, `${category.id} tiene dificultad válida`);
        assert.ok(eligible.every((card) => card.difficulty === currentCard.difficulty), `${category.id} no mezcla niveles`);
        assert.ok(difficultyRank >= previousRank, `${category.id} no retrocede de nivel`);
        previousRank = difficultyRank;
      }
      available = available.filter((card) => card.id !== currentCard.id);
      usedCount++;
    }
    assert.equal(usedCount, deck.cards.length, category.id);
  }
});

test("los mazos ampliados quedan listos con rutas neutrales y Bombanana restaurada", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  for (const [id, target] of [
    ["pokemon-1ra-generacion", 80], ["pokemon-2da-generacion", 80], ["pokemon-3ra-generacion", 80],
    ["pokemon-4ta-generacion", 80], ["peliculas", 80], ["videojuegos", 90], ["artistas-musicales", 80],
    ["personajes-videojuegos", 80], ["logos-marcas", 73], ["empresas-cadenas-comida", 80], ["aplicaciones-digitales", 80],
  ]) {
    const category = catalog.categories.find(item => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks", id, "cards.json"), "utf8"));
    assert.equal(category.targetCards, target, id);
    assert.equal(deck.cards.length, target, id);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, target, `${id} IDs`);
    assert.equal(new Set(deck.cards.map(card => card.image)).size, target, `${id} imágenes`);
    assert.ok(deck.cards.every(card => card.image.startsWith(`/media/${id}/asset-`)), `${id} rutas neutrales`);
  }
  const videoGames = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/videojuegos/cards.json"), "utf8"));
  const bombanana = videoGames.cards.find(card => card.answer === "Bombanana");
  assert.equal(bombanana.id, "videojuegos-039");
  assert.equal(path.basename(bombanana.image), "asset-039.jpeg");
  assert.equal(bombanana.alt === bombanana.answer, false);
  assert.deepEqual(videoGames.cards.slice(-10).map(card => card.answer), [
    "War Thunder", "Heroes & Generals", "Escape from Tarkov", "Peak", "Brawlhalla",
    "SpeedRunners", "Fenix Rage", "Pico Park", "Robocraft", "Secret Neighbor",
  ]);
  assert.ok(videoGames.cards.slice(-10).every(card => !card.difficulty && card.image.startsWith("/media/videojuegos/asset-")));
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

test("Marvel: las 80 tarjetas tienen imágenes locales únicas y normalizadas", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/personajes-marvel/cards.json"), "utf8"));
  const directory = path.join(ROOT, "content/decks/personajes-marvel");
  assert.equal(deck.cards.length, 80);
  assert.equal(fs.existsSync(path.join(directory, "pending")), false);
  assert.ok(deck.cards.some(card => card.answer === "Reed Richards" && card.image.endsWith("asset-034.png")));
  assert.ok(deck.cards.some(card => card.answer === "Invisible Woman" && card.image.endsWith("asset-039.png")));
  const category = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8")).categories.find(item => item.id === "personajes-marvel");
  assert.equal(category.targetCards, 80);
  assert.equal(category.pilotOnly, false, "Marvel completo sigue disponible en Normal");
  assert.equal(category.pilotAllowed, false, "el mazo ya alcanzó sus 80 tarjetas objetivo");
  assert.equal(category.allowUnratedTail, true, "las imágenes nuevas conservan la dificultad no indicada");
  assert.equal(isDeckPlayable(category, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false);
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 80);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 80);
  assert.deepEqual(
    deck.cards.map(card => path.basename(card.image)).sort(),
    fs.readdirSync(directory).filter(file => /^asset-\d{3}\.(?:png|jpe?g)$/i.test(file)).sort(),
  );
  for (const [index, card] of deck.cards.entries()) {
    assert.equal(card.type, "image");
    assert.match(card.image, /^\/media\/personajes-marvel\/asset-\d{3}\.(?:png|jpe?g)$/i);
    assert.ok(Array.isArray(card.acceptedAnswers));
    assert.equal(index < 40 ? ["easy", "medium", "hard"].includes(card.difficulty) : card.difficulty === undefined, true);
    const imagePath = path.join(directory, path.basename(card.image));
    const image = fs.readFileSync(imagePath);
    if (index < 40) {
      assert.equal(image.readUInt32BE(16), 1920, `${card.id} original image width`);
      assert.equal(image.readUInt32BE(20), 1080, `${card.id} original image height`);
    }
  }
});

test("Medios de transporte, instrumentos musicales y logos usan rutas neutrales y disponibilidad correcta", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  assert.equal(catalog.minimumNormalCards, 40, "el mínimo global de Normal no cambia");
  assert.deepEqual(catalog.categories.filter(item => item.minimumNormalCards !== undefined).map(item => item.id), ["instrumentos-musicales"], "solo el mazo autorizado tiene excepción");
  const checks = [
    ["medios-transporte", 40, 40, 40],
    ["instrumentos-musicales", 30, 30, 30],
    ["logos-marcas", 73, 73, 40],
    ["aplicaciones-digitales", 80, 80, 40],
  ];
  for (const [id, count, target, normalMinimum] of checks) {
    const directory = path.join(ROOT, "content/decks", id);
    const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
    const category = catalog.categories.find(item => item.id === id);
    assert.equal(deck.cards.length, count, id);
    assert.equal(category.targetCards, target, id);
    assert.equal(category.minimumNormalCards ?? 40, normalMinimum, id);
    assert.equal(Boolean(category.pilotAllowed), false, id);
    assert.equal(Boolean(category.pilotOnly), false, id);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, count, `${id} IDs únicos`);
    assert.equal(new Set(deck.cards.map(card => card.image)).size, count, `${id} rutas únicas`);
    assert.equal(fs.readdirSync(directory).filter(file => /^asset-\d{3}\.png$/.test(file)).length, count, `${id} archivos neutrales`);
    for (const card of deck.cards) {
      assert.match(card.image, new RegExp(`^/media/${id}/asset-\\d{3}\\.png$`), card.id);
      assert.ok(fs.existsSync(path.join(directory, path.basename(card.image))), `${card.id} image`);
      if (card.difficulty !== undefined) assert.ok(["easy", "medium", "hard"].includes(card.difficulty), card.id);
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
  assert.equal(logoDeck.cards.length, 73);
  assert.equal(logoDeck.cards.filter(card => card.difficulty === undefined).length, 50);
  assert.equal(logoDeck.cards.slice(-50).every(card => card.difficulty === undefined), true);
  assert.deepEqual(logoDeck.cards.map((card, index) => card.image), Array.from({ length: 73 }, (_, index) => `/media/logos-marcas/asset-${String(index + 1).padStart(3, "0")}.png`));
  assert.equal(fs.readdirSync(path.join(ROOT, "content/decks/logos-marcas")).filter(file => /_[0-9]+\.png$/i.test(file)).length, 0, "los archivos públicos no revelan respuestas por nombre");
  assert.equal(fs.readdirSync(path.join(ROOT, "assets/deck-source-originals/logos-marcas-refresh")).filter(file => /\.png$/i.test(file)).length, 73, "se conservan los originales proporcionados");
  assert.equal(catalog.categories.find(item => item.id === "logos-marcas").allowUnratedTail, true);
  const appDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/aplicaciones-digitales/cards.json"), "utf8"));
  assert.equal(appDeck.cards.length, 80);
  assert.equal(appDeck.cards.filter(card => card.difficulty === undefined).length, 40);
  assert.equal(catalog.categories.find(item => item.id === "aplicaciones-digitales").allowUnratedTail, true);
});

test("Pokémon, videojuegos y banderas: respuestas, archivos y rutas únicas por mazo", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const expectedPokemon = ["Articuno", "Beedrill", "Bellsprout", "Bulbasaur", "Chansey", "Cubone", "Ditto", "Exeggcute", "Farfetch'd", "Gastly", "Grimer", "Growlithe", "Koffing", "Lickitung", "Magnemite", "Mankey", "Moltres", "Muk", "Nidoran♀", "Nidorina", "Nidorino", "Oddish", "Pidgeotto", "Pinsir", "Poliwhirl", "Ponyta", "Rattata", "Sandshrew", "Scyther", "Seadra", "Seel", "Slowpoke", "Snorlax", "Staryu", "Tentacool", "Tentacruel", "Vulpix", "Weedle", "Weezing", "Zapdos"];
  const additionalPokemon = ["Abra", "Aerodactyl", "Alakazam", "Arbok", "Arcanine", "Butterfree", "Caterpie", "Charmeleon", "Clefable", "Clefairy", "Cloyster", "Dewgong", "Diglett", "Dodrio", "Doduo", "Dragonair", "Drowzee", "Dugtrio", "Electabuzz", "Electrode", "Fearow", "Flareon", "Gloom", "Goldeen", "Golduck", "Golem", "Graveler", "Hitmonchan", "Hitmonlee", "Horsea", "Ivysaur", "Kabuto", "Kabutops", "Kakuna", "Kingler", "Machoke", "Machop", "Marowak", "Omanyte", "Porygon"];
  expectedPokemon.push(...additionalPokemon);
  const expectedGames = ["Bomberman", "Bowser", "Carl Johnson", "César Vialpando", "Coco Bandicoot", "Crash Bandicoot", "Dante", "Donkey Kong", "Ellie", "GLaDOS", "Gustave", "Jill Valentine", "Joel Miller", "Kirby", "Knuckles", "Kratos", "Lara Croft", "Link", "Luigi", "Mario", "Mega Man", "Miles Morales", "Nathan Drake", "The Onion King", "Pac-Man", "Princess Peach", "Rayman", "Ryu", "Ryu Hayabusa", "Samus Aran", "Scorpion", "Simon Belmont", "Sonic", "Sora", "Spyro", "Steve", "Sub-Zero", "Tails", "Terry Bogard", "Yoshi"];
  const expectedCountries = ["Alemania", "Arabia Saudita", "Argentina", "Australia", "Brasil", "Canadá", "China", "Colombia", "Corea del Sur", "Cuba", "Dinamarca", "Egipto", "España", "Estados Unidos", "Filipinas", "Finlandia", "Francia", "Grecia", "India", "Indonesia", "Irlanda", "Israel", "Italia", "Jamaica", "Japón", "México", "Nepal", "Noruega", "Nueva Zelanda", "Países Bajos", "Portugal", "Reino Unido", "Rusia", "Sudáfrica", "Suecia", "Suiza", "Tailandia", "Turquía", "Ucrania", "Vietnam", "Albania", "Austria", "Azerbaiyán", "Bangladesh", "Bélgica", "Bulgaria", "Catar", "Chequia", "Chile", "Corea del Norte", "Costa Rica", "Croacia", "Ecuador", "Estonia", "Georgia", "Ghana", "Guatemala", "Haití", "Honduras", "Hungría", "Irak", "Irán", "Islandia", "Kenia", "Líbano", "Malasia", "Marruecos", "Mónaco", "Nigeria", "Pakistán", "Panamá", "Perú", "Polonia", "República Dominicana", "Rumania", "Serbia", "Singapur", "Taiwán", "Túnez", "Uruguay"];

  for (const [id, expected, target] of [["pokemon-1ra-generacion", expectedPokemon, 80], ["personajes-videojuegos", expectedGames, 80], ["banderas", expectedCountries, 80]]) {
    const directory = path.join(ROOT, "content/decks", id);
    const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
    const category = catalog.categories.find(item => item.id === id);
    assert.equal(deck.cards.length, id === "personajes-videojuegos" ? 80 : expected.length, id);
    assert.equal(category.targetCards, target, id);
    assert.equal(Boolean(category.pilotOnly), false, id);
    assert.equal(Boolean(category.pilotAllowed), id === "pokemon-1ra-generacion", id);
    assert.equal(isDeckPlayable(category, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false, id);
    assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true, id);
    if (id === "personajes-videojuegos") {
      assert.ok(expected.every(answer => deck.cards.some(card => card.answer === answer)), `${id} conserva las 40 respuestas previas`);
      assert.equal(deck.cards.length, 80, `${id} integra 40 nuevas respuestas`);
    } else assert.deepEqual(new Set(deck.cards.map(card => card.answer)), new Set(expected), `${id} respuestas correctas y completas`);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, deck.cards.length, `${id} IDs únicos`);
    assert.equal(new Set(deck.cards.map(card => card.image)).size, deck.cards.length, `${id} rutas únicas`);
    // Puede haber imágenes locales reservadas para tarjetas futuras; solo las imágenes referenciadas se publican.
    assert.equal(new Set(deck.cards.map(card => decodeURIComponent(path.posix.basename(card.image)))).size, deck.cards.length, `${id} todas las imágenes activas se usan una sola vez`);
    for (const card of deck.cards) {
      assert.equal(card.type, "image", card.id);
      if (card.difficulty !== undefined) assert.ok(["easy", "medium", "hard"].includes(card.difficulty), card.id);
      else assert.equal(id === "personajes-videojuegos", true, `${card.id} sin dificultad solo en la cola acordada`);
      assert.ok(card.answer && card.alt, card.id);
      assert.match(card.image, /^\/media\/[a-z0-9-]+\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+\.(?:png|jpe?g)$/i, card.id);
      const filePath = path.join(directory, decodeURIComponent(path.posix.basename(card.image)));
      const dimensions = imageDimensions(filePath);
      assert.ok(["png", "jpeg"].includes(dimensions.format), `${card.id} format`);
      assert.ok(dimensions.width >= 1920 && (id === "banderas" ? dimensions.height >= 1000 : dimensions.height >= 1080), `${card.id} ${dimensions.width}x${dimensions.height}`);
      if (id === "pokemon-1ra-generacion") assert.deepEqual([dimensions.width, dimensions.height], [1920, 1080], `${card.id} Pokémon source size`);
    }
  }
  const pokemon = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  assert.equal(pokemon.cards.filter(card => /^pokemon-\d{3}$/.test(card.id)).length, 17, "17 IDs Pokémon correctos conservados");
  const videoGames = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/videojuegos/cards.json"), "utf8"));
  const parasiteEve = videoGames.cards.find(card => card.id === "videojuegos-071");
  assert.equal(parasiteEve.answer, "Parasite Eve");
  assert.equal(parasiteEve.image, "/media/videojuegos/asset-071.png");
});

test("los cuatro mazos de texto tienen 40 tarjetas y direcciones correctas", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const source = JSON.parse(fs.readFileSync(path.join(ROOT, "content/sources/versiculos-rvr1960.json"), "utf8"));
  const verses = new Map(source.verses.map(verse => [verse.id, verse]));
  for (const [id, direction] of [
    ["versiculos-biblicos", "text-to-reference"],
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
  const archivedInverted = JSON.parse(fs.readFileSync(path.join(ROOT, "content/retired-decks/versiculos-biblicos-invertidos/cards.json"), "utf8"));
  assert.equal(archivedInverted.cards.length, 40, "los versos invertidos quedan recuperables aunque no estén activos");

  const content = loadContent();
  const bibleCategory = content.categoriesById.get("versiculos-biblicos");
  const bibleDeck = content.decksById.get("versiculos-biblicos");
  const resolvedVerse = resolveVerseCard(bibleDeck.cards[0], content.sourcesById, { answerScope: bibleCategory.answerScope });
  assert.equal(resolvedVerse.prompt, content.sourcesById.get(bibleDeck.cards[0].sourceId).text);
  assert.equal(resolvedVerse.answer, "Juan", "la respuesta es solo el libro, sin capítulo ni versículo");
  assert.deepEqual(resolvedVerse.acceptedAnswers, []);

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

test("Números romanos conserva sus 40 tarjetas y valida automáticamente las 20 nuevas hasta 60", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/numeros-romanos/cards.json"), "utf8"));
  const pairs = [
    ["I", 1], ["II", 2], ["III", 3], ["IV", 4], ["V", 5], ["VI", 6], ["VII", 7], ["VIII", 8], ["IX", 9], ["X", 10],
    ["XI", 11], ["XII", 12], ["XIII", 13], ["XIV", 14], ["XV", 15], ["XVI", 16], ["XVIII", 18], ["XIX", 19], ["XX", 20], ["XXI", 21], ["XXIV", 24], ["XXV", 25], ["XXVII", 27], ["XXIX", 29], ["XXX", 30],
    ["XXXII", 32], ["XXXIV", 34], ["XXXVIII", 38], ["XXXIX", 39], ["XL", 40], ["XLII", 42], ["XLIV", 44], ["XLIX", 49], ["L", 50], ["LIV", 54], ["LVIII", 58], ["LX", 60], ["LXIX", 69], ["XC", 90], ["C", 100],
    ["CIV", 104], ["CXIX", 119], ["CXXXIV", 134], ["CXLVIII", 148], ["CLXIII", 163], ["CLXXVI", 176], ["CLXXXIX", 189], ["CCIV", 204], ["CCXLVIII", 248], ["CCXCIV", 294],
    ["CCCXLVII", 347], ["CCCLXXXVIII", 388], ["CDXLIX", 449], ["CDXCVI", 496], ["DXLIV", 544], ["DCLXXVIII", 678], ["DCCXLIX", 749], ["DCCCLXIV", 864], ["CMXLIV", 944], ["MCMXCIX", 1999],
  ];
  const category = catalog.categories.find(item => item.id === "numeros-romanos");
  assert.equal(deck.cards.length, 60);
  assert.equal(category.targetCards, 60);
  assert.equal(category.pilotAllowed, false);
  assert.equal(isDeckPlayable(category, { availableCards: 60, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 60);
  deck.cards.forEach((card, index) => {
    assert.equal(card.type, "text");
    assert.equal(card.prompt, pairs[index][0]);
    assert.equal(card.answer, String(pairs[index][1]));
    assert.equal(card.difficulty, index < 10 ? "easy" : index < 25 ? "medium" : index < 40 ? "hard" : index < 50 ? "medium" : "hard");
    assert.equal(romanToDecimal(card.prompt), Number(card.answer), `${card.id}: el valor decimal coincide con el numeral`);
    assert.equal(decimalToRoman(Number(card.answer)), card.prompt, `${card.id}: el numeral es canónico`);
  });
});

test("Pokémon 1.ª generación: las imágenes integradas existen, son únicas y conservan resolución original", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "pokemon-1ra-generacion");
  const directory = path.join(ROOT, "content/decks/pokemon-1ra-generacion");
  const originalFiles = fs.readdirSync(directory).filter(file => /\.(?:png|jpe?g)$/i.test(file));
  assert.equal(originalFiles.length, 80);
  assert.equal(deck.cards.length, 80);
  assert.equal(category.targetCards, 80);
  assert.equal(category.pilotAllowed, true);
  assert.equal(category.pilotOnly, false);
  assert.equal(isDeckPlayable(category, { availableCards: 39, minimumNormalCards: 40, mode: "normal" }), false);
  assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(isDeckPlayable(category, { availableCards: 24, minimumNormalCards: 40, mode: "test" }), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 80);
  assert.equal(new Set(deck.cards.map(card => card.answer.toLocaleLowerCase("en"))).size, 80);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 80);
  for (const card of deck.cards) {
    assert.equal(card.type, "image");
    assert.ok(card.answer);
    assert.match(card.image, /^\/media\/pokemon-1ra-generacion\/.+\.(?:png|jpe?g)$/i);
    const filename = decodeURIComponent(path.posix.basename(card.image));
    assert.ok(originalFiles.includes(filename));
    const dimensions = imageDimensions(path.join(directory, filename));
    assert.deepEqual([dimensions.width, dimensions.height], [1920, 1080], `${card.id} dimensions`);
  }
});

test("Pokémon 4.ª generación integra sus 40 imágenes, respuestas y dificultades", () => {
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
  assert.equal(category.name, "Pokémon 4.ª generación");
  assert.equal(category.deckFile, "decks/pokemon-4ta-generacion/cards.json");
  assert.equal(category.targetCards, 80);
  assert.equal(Boolean(category.pilotAllowed), false);
  assert.equal(category.allowUnratedTail, true);
  assert.equal(deck.id, "pokemon-4ta-generacion");
  assert.equal(deck.cards.length, 80);
  assert.deepEqual(deck.cards.slice(0, 40).map(card => card.answer), expectedAnswers);
  assert.equal(deck.cards.slice(40).every(card => card.difficulty === undefined), true);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 80);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 80);
  const difficultyCounts = { easy: 0, medium: 0, hard: 0 };
  for (const [index, card] of deck.cards.entries()) {
    if (card.difficulty) difficultyCounts[card.difficulty]++;
    if (index < 40) assert.equal(card.id, `pokemon-4ta-generacion-${String(index + 1).padStart(3, "0")}`);
    assert.equal(card.type, "image");
    assert.equal(card.alt, "Imagen de un Pokémon");
    assert.doesNotMatch(card.alt, new RegExp(card.answer, "i"));
    assert.match(card.image, /^\/media\/pokemon-4ta-generacion\/asset-\d{3}\.jpg$/);
    assert.equal(card.source.author, null);
    assert.match(card.source.license, /no verificados|pendientes de verificación/i);
    const imagePath = path.join(directory, path.posix.basename(card.image));
    assert.ok(fs.existsSync(imagePath), `${card.id} imagen local`);
    assert.deepEqual([imageDimensions(imagePath).width, imageDimensions(imagePath).height], [1920, 1080], card.id);
  }
  assert.deepEqual(difficultyCounts, { easy: 12, medium: 20, hard: 8 });
  assert.equal(isDeckPlayable(category, { availableCards: 80, minimumNormalCards: 40, mode: "normal" }), true);
  assert.equal(isDeckPlayable(category, { availableCards: 80, minimumNormalCards: 40, mode: "test" }), false);
});

test("las 60 operaciones matemáticas tienen una sola etapa, resultados correctos y operadores permitidos", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "operaciones-matematicas");
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/operaciones-matematicas/cards.json"), "utf8"));
  assert.equal(category.targetCards, 60);
  assert.equal(deck.cards.length, 60);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 60);
  for (const card of deck.cards) {
    assert.equal(validateMathCard(card), null, `${card.id}: ${card.prompt}`);
    assert.equal((card.prompt.match(/[+−×÷]/g) || []).length, 1, card.id);
    assert.match(card.prompt, / = \?$/u, `${card.id} muestra la igualdad incompleta`);
    assert.doesNotMatch(card.prompt, /[÷/()^]/u, `${card.id} no incluye división, paréntesis ni potencia`);
  }
  assert.deepEqual(deck.cards.slice(40).map(card => [card.prompt, card.answer, card.difficulty]), [
    ["42 + 29 = ?", "71", "medium"], ["56 − 28 = ?", "28", "medium"], ["7 × 8 = ?", "56", "medium"],
    ["96 − 72 = ?", "24", "medium"], ["17 + 15 = ?", "32", "medium"], ["17 × 4 = ?", "68", "medium"],
    ["72 − 36 = ?", "36", "medium"], ["13 × 7 = ?", "91", "medium"], ["34 − 13 = ?", "21", "medium"],
    ["27 + 46 = ?", "73", "medium"], ["347 + 586 = ?", "933", "hard"], ["903 − 467 = ?", "436", "hard"],
    ["48 × 17 = ?", "816", "hard"], ["725 + 468 = ?", "1193", "hard"], ["1204 − 786 = ?", "418", "hard"],
    ["36 × 24 = ?", "864", "hard"], ["1587 + 946 = ?", "2533", "hard"], ["2000 − 847 = ?", "1153", "hard"],
    ["58 × 27 = ?", "1566", "hard"], ["83 × 46 = ?", "3818", "hard"],
  ]);
});

test("Frases de películas, Dichos y sus 33/20 nuevas tarjetas conservan contenido, IDs y dificultades", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const expected = [
    ["frases-peliculas", "Frases de películas"],
    ["refranes-dichos-incompletos", "Dichos populares incompletos"],
  ];
  for (const [id, name] of expected) {
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/decks/${id}/cards.json`), "utf8"));
    const category = catalog.categories.find(item => item.id === id);
    const expectedCount = id === "frases-peliculas" ? 70 : 60;
    const originalTarget = id === "frases-peliculas" ? 70 : 60;
    assert.equal(category.name, name);
    assert.equal(category.targetCards, originalTarget);
    assert.equal(deck.id, id);
    assert.equal(deck.cards.length, expectedCount);
    assert.equal(new Set(deck.cards.map(card => card.id)).size, expectedCount);
    assert.equal(new Set(deck.cards.map(card => card.prompt)).size, expectedCount);
    for (const [index, card] of deck.cards.entries()) {
      const originalIndex = Number(card.id.slice(-3)) - 1;
      if (id === "frases-peliculas") assert.match(card.id, /^frases-peliculas-\d{3}$/);
      else assert.equal(card.id, `${id}-${String(index + 1).padStart(3, "0")}`);
      assert.equal(card.type, "text");
      assert.ok(card.prompt && card.answer);
      assert.equal(Object.hasOwn(card, "title"), false, `${card.id} no repite la pista en un título`);
      assert.equal(card.difficulty, originalIndex < 10 ? "easy" : originalIndex < 27 ? "medium" : originalIndex < 40 ? "hard" : id === "refranes-dichos-incompletos" && originalIndex < 50 ? "medium" : "hard", card.id);
    }
    if (id === "frases-peliculas") {
      assert.deepEqual(deck.cards.filter(card => ["Nadaremos, nadaremos", "¡Mamma mia!", "Dar cera, pulir cera"].includes(card.prompt)).map(card => card.prompt), []);
      assert.equal(deck.cards.filter(card => card.prompt === "Paz interior").length, 1);
      assert.deepEqual(deck.cards.slice(-33).map(card => [card.prompt, card.answer]), [
        ["Le haré una oferta que no podrá rechazar", "El padrino"], ["¡Esto es Esparta!", "300"],
        ["Ahora me he convertido en la muerte, la destructora de mundos", "Oppenheimer"], ["¡Ka-chow!", "Cars"],
        ["Quiero ser un niño de verdad", "Pinocho"], ["La diferencia entre un villano y un supervillano es la presentación", "Megamente"],
        ["No hay ingrediente secreto", "Kung Fu Panda"], ["Bonitos y gorditos, muchachos", "Madagascar"],
        ["¡Fue sin querer queriendo!", "El Chavo del 8"], ["¡No contaban con mi astucia!", "El Chapulín Colorado"],
        ["¡Ay, caramba!", "Los Simpson"], ["¡Estoy listo, estoy listo!", "Bob Esponja"],
        ["¿Qué hay de nuevo, viejo?", "Looney Tunes"], ["¡Kamehameha!", "Dragon Ball"],
        ["¡Pikachu, yo te elijo!", "Pokémon"], ["¡Voy a ser el rey de los piratas!", "One Piece"],
        ["¡En el nombre de la Luna, te castigaré!", "Sailor Moon"], ["No estoy en peligro, yo soy el peligro", "Breaking Bad"],
        ["Se acerca el invierno", "Game of Thrones"], ["Este es el camino", "The Mandalorian"],
        ["¡Wingardium Leviosa!", "Harry Potter y la piedra filosofal"], ["¡Wakanda por siempre!", "Pantera Negra"],
        ["¡Soy Batman!", "Batman"], ["¡Soy el rey del mundo!", "Titanic"], ["¿Y perry?", "Phineas y Ferb"],
        ["¡Por el poder de Grayskull!", "He-Man"],
        ["Lo mismo que hacemos todas las noches, Pinky. ¡Tratar de conquistar el mundo!", "Pinky y Cerebro"],
        ["Azúcar, flores y muchos colores", "Las chicas superpoderosas"],
        ["Espejito, espejito, ¿quién es la más bella de todas?", "Blancanieves"],
        ["¡Un mago nunca llega tarde!", "El señor de los anillos"], ["Bienvenidos a Jurassic Park", "Jurassic Park"],
        ["¡Señor Stark, no me siento tan bien!", "Avengers: Infinity War"], ["Bond. James Bond", "James Bond"],
      ]);
    }
  }
  const films = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/frases-peliculas/cards.json"), "utf8")).cards;
  assert.equal(films[0].prompt, "No, yo soy tu padre");
  assert.equal(films[0].answer, "Star Wars: Episodio V — El Imperio contraataca");
  assert.equal(films[7].prompt, "No se trata de lo fuerte que golpeas, sino de la fuerza con la que puedes recibir un golpe y seguir avanzando");
  const sayings = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/refranes-dichos-incompletos/cards.json"), "utf8")).cards;
  assert.deepEqual([sayings[0].prompt, sayings[0].answer], ["A caballo regalado…", "No se le mira el diente"]);
  assert.deepEqual([sayings[39].prompt, sayings[39].answer], ["Dios los cría…", "Y ellos se juntan"]);
  assert.deepEqual(sayings.slice(40).map(card => [card.prompt, card.answer, card.difficulty]), [
    ["El que no arriesga…", "No gana", "medium"], ["Más vale solo…", "Que mal acompañado", "medium"],
    ["Donde hubo fuego…", "Cenizas quedan", "medium"], ["El que calla…", "Otorga", "medium"],
    ["Una imagen vale…", "Más que mil palabras", "medium"], ["La curiosidad…", "Mató al gato", "medium"],
    ["Las apariencias…", "Engañan", "medium"], ["Cada oveja…", "Con su pareja", "medium"],
    ["El que busca…", "Encuentra", "medium"], ["No por mucho madrugar…", "Amanece más temprano", "medium"],
    ["El que se fue a Sevilla…", "Perdió su silla", "hard"], ["Más vale maña…", "Que fuerza", "hard"],
    ["Lo barato…", "Sale caro", "hard"], ["De músico, poeta y loco…", "Todos tenemos un poco", "hard"],
    ["Donde manda capitán…", "No manda marinero", "hard"], ["El que la sigue…", "La consigue", "hard"],
    ["El muerto al hoyo…", "Y el vivo al gozo", "hard"], ["No se puede estar…", "En misa y en la procesión", "hard"],
    ["A perro flaco…", "Todo son pulgas", "hard"], ["Más vale malo conocido…", "Que bueno por conocer", "hard"],
  ]);
});
