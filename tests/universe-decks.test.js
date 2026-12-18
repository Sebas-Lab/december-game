const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadContent } = require("../lib/content");
const { isDeckPlayable } = require("../lib/game-rules");

const ROOT = path.resolve(__dirname, "..");
const UNIVERSES = [
  "personajes-star-wars",
  "universo-resident",
  "personajes-senor-anillos",
  "personajes-simpson",
];

test("los cuatro universos quedan completos, jugables en Normal y con respuestas privadas", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const content = loadContent();

  for (const id of UNIVERSES) {
    const category = catalog.categories.find((item) => item.id === id);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks", id, "cards.json"), "utf8"));
    const deckDir = path.join(ROOT, "content/decks", id);
    const archiveDir = path.join(ROOT, "assets/deck-source-originals", id);
    const assets = fs.readdirSync(deckDir).filter((file) => /^asset-\d{3}\.(?:png|jpe?g)$/i.test(file)).sort();
    const originals = fs.readdirSync(archiveDir).filter((file) => /\.(?:png|jpe?g)$/i.test(file));

    assert.ok(category, `${id} está activo en el catálogo`);
    assert.equal(category.targetCards, 40);
    assert.equal(category.difficultyMode, "fixed", "sin niveles de dificultad inventados");
    assert.equal(isDeckPlayable(category, { availableCards: 40, minimumNormalCards: 40, mode: "normal" }), true);
    assert.equal(content.errors.some((error) => error.includes(id)), false);
    assert.equal(content.decksById.get(id).cards.length, 40);
    assert.equal(deck.id, id);
    assert.equal(deck.cards.length, 40);
    assert.equal(new Set(deck.cards.map((card) => card.id)).size, 40);
    assert.equal(new Set(deck.cards.map((card) => card.image)).size, 40);
    assert.equal(assets.length, 40);
    assert.equal(originals.length, 40);
    assert.deepEqual(deck.cards.map((card) => path.posix.basename(card.image)).sort(), assets);

    for (const card of deck.cards) {
      assert.equal(card.difficulty, undefined);
      assert.match(card.image, new RegExp(`^/media/${id}/asset-\\d{3}\\.(?:png|jpe?g)$`, "i"));
      assert.equal(card.alt, "Imagen para identificar", "el nombre de archivo/alt no revela la respuesta");
      assert.ok(card.answer);
      assert.ok(Array.isArray(card.acceptedAnswers));
      assert.match(card.source.license, /no verificados/i);
      assert.ok(fs.existsSync(path.join(ROOT, "content/decks", id, path.posix.basename(card.image))));
    }

    const sources = fs.readFileSync(path.join(deckDir, "FUENTES.md"), "utf8");
    assert.match(sources, /licencias y permisos de redistribución: no verificados/i);
    assert.match(sources, /orden de tarjetas es alfabético/i);
    assert.equal((sources.match(/^\| `asset-\d{3}\.(?:png|jpe?g)`/gm) || []).length, 40);
  }
});
