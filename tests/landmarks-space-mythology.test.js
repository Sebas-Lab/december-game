const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadContent } = require("../lib/content");
const { isDeckPlayable, shuffledCardsByDifficulty } = require("../lib/game-rules");

const ROOT = path.resolve(__dirname, "..");
const DECKS = [
  { id: "monumentos-lugares-emblematicos", name: "Monumentos/Lugares emblemáticos", alt: "Imagen de un monumento o lugar emblemático" },
  { id: "espacio", name: "Espacio", alt: "Imagen de un elemento espacial" },
  { id: "mitologia", name: "Mitología", alt: "Imagen de una criatura mitológica" },
];

test("Monumentos, Espacio y Mitología integran sus 40 imágenes, con rutas neutrales y sin niveles inventados", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const loaded = loadContent();
  for (const { id, name, alt } of DECKS) {
    const category = catalog.categories.find((item) => item.id === id);
    const directory = path.join(ROOT, "content/decks", id);
    const archiveDirectory = path.join(ROOT, "assets/deck-source-originals", id);
    const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
    const assets = fs.readdirSync(directory).filter((file) => /^asset-\d{3}\.(?:png|jpe?g|webp)$/i.test(file)).sort();
    const originals = fs.readdirSync(archiveDirectory).filter((file) => /\.(?:png|jpe?g|webp)$/i.test(file));

    assert.ok(category);
    assert.equal(category.name, name);
    assert.equal(category.targetCards, 40);
    assert.equal(category.difficultyMode, "fixed");
    assert.equal(category.shuffleFixed, true);
    assert.equal(category.supportsEra, false);
    assert.equal(category.pilotAllowed, false);
    assert.equal(category.pilotOnly, false);
    assert.equal(deck.id, id, "el ID existente permanece estable");
    assert.equal(deck.cards.length, 40);
    assert.equal(new Set(deck.cards.map((card) => card.id)).size, 40);
    assert.equal(new Set(deck.cards.map((card) => card.answer.toLocaleLowerCase("es"))).size, 40);
    assert.deepEqual(deck.cards.map((card) => path.posix.basename(card.image)).sort(), assets);
    assert.equal(assets.length, 40);
    assert.equal(originals.length, 40);
    assert.equal(loaded.errors.some((error) => error.includes(id)), false);
    assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);

    const shuffled = shuffledCardsByDifficulty(deck.cards, { difficultyMode: "fixed", shuffleFixed: true });
    assert.equal(shuffled.length, 40);
    assert.equal(new Set(shuffled.map((card) => card.id)).size, 40);
    assert.notDeepEqual(shuffled.map((card) => card.id), deck.cards.map((card) => card.id));

    for (const [index, card] of deck.cards.entries()) {
      const filename = path.posix.basename(card.image);
      assert.equal(card.id, `${id}-${String(index + 1).padStart(3, "0")}`);
      assert.equal(card.type, "image");
      assert.match(card.image, new RegExp(`^/media/${id}/asset-\\d{3}\\.(?:png|jpe?g|webp)$`, "i"));
      assert.equal(card.alt, alt);
      assert.ok(card.answer);
      assert.deepEqual(card.acceptedAnswers, []);
      assert.equal(card.difficulty, undefined);
      assert.match(card.source.license, /por verificar/i);
      const bytes = fs.readFileSync(path.join(directory, filename));
      if (/\.png$/i.test(filename)) assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a");
      else assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8], `${card.id} es una imagen JPEG válida`);
    }

    const notes = fs.readFileSync(path.join(directory, "FUENTES.md"), "utf8");
    assert.match(notes, /licencia y permiso de redistribución no documentados/i);
    assert.match(notes, /no se proporcionaron niveles de dificultad/i);
    const rows = [...notes.matchAll(/^\| `asset-\d{3}\.(?:png|jpe?g|webp)` \| `([^`]+)` \| (.+) \|$/gm)];
    assert.equal(rows.length, 40);
    rows.forEach(([, original, answer], index) => {
      assert.equal(answer, deck.cards[index].answer);
      assert.ok(originals.includes(original));
    });
  }
});
