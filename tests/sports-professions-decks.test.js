const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadContent } = require("../lib/content");
const { isDeckPlayable, shuffledCardsByDifficulty } = require("../lib/game-rules");

const ROOT = path.resolve(__dirname, "..");
const DECKS = [
  { id: "juguetes", folder: "deportes", name: "Deportes", alt: "Imagen de un deporte" },
  { id: "herramientas-reparaciones", folder: "profesiones", name: "Profesiones", alt: "Imagen de una profesión" },
];

test("Deportes y Profesiones integran 40 imágenes neutrales, sin niveles inventados y listas para Normal", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const loaded = loadContent();
  for (const { id, folder, name, alt } of DECKS) {
    const category = catalog.categories.find((item) => item.id === id);
    const directory = path.join(ROOT, `content/decks/${folder}`);
    const archiveDirectory = path.join(ROOT, `assets/deck-source-originals/${folder}`);
    const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
    const assets = fs.readdirSync(directory).filter((file) => /^asset-\d{3}\.png$/i.test(file)).sort();
    const originals = fs.readdirSync(archiveDirectory).filter((file) => /\.png$/i.test(file));

    assert.ok(category);
    assert.equal(category.name, name);
    assert.equal(category.deckFile, `decks/${folder}/cards.json`);
    assert.equal(category.targetCards, 40);
    assert.equal(category.difficultyMode, "fixed");
    assert.equal(category.shuffleFixed, true);
    assert.equal(category.supportsEra, false);
    assert.equal(category.pilotAllowed, false);
    assert.equal(category.pilotOnly, false);
    assert.equal(deck.id, id, "el ID interno preexistente se conserva");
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
      const filename = `asset-${String(index + 1).padStart(3, "0")}.png`;
      assert.equal(card.id, `${id}-${String(index + 1).padStart(3, "0")}`);
      assert.equal(card.type, "image");
      assert.equal(card.image, `/media/${id}/${filename}`, "la URL conserva el ID interno, no revela la respuesta");
      assert.equal(card.alt, alt);
      assert.ok(card.answer);
      assert.deepEqual(card.acceptedAnswers, []);
      assert.equal(card.difficulty, undefined);
      assert.match(card.source.license, /por verificar/i);
      const bytes = fs.readFileSync(path.join(directory, filename));
      assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a");
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1920, 1080]);
    }

    const sourceNotes = fs.readFileSync(path.join(directory, "FUENTES.md"), "utf8");
    assert.match(sourceNotes, /licencias.*no se han documentado/i);
    assert.match(sourceNotes, /no tienen niveles de dificultad proporcionados/i);
    const rows = [...sourceNotes.matchAll(/^\| `asset-(\d{3})\.png` \| `([^`]+)` \| (.+) \|$/gm)];
    assert.equal(rows.length, 40);
    rows.forEach(([, number, original, answer], index) => {
      assert.equal(Number(number), index + 1);
      assert.equal(answer, deck.cards[index].answer);
      assert.ok(originals.includes(original));
    });
  }
});
