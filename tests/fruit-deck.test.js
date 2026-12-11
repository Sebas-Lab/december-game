const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const DECK_DIR = path.join(ROOT, "content/decks/frutas");

test("Frutas: 40 imágenes HD neutrales y dificultad progresiva", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find(item => item.id === "frutas");
  const deck = JSON.parse(fs.readFileSync(path.join(DECK_DIR, "cards.json"), "utf8"));

  assert.equal(deck.id, "frutas");
  assert.equal(deck.cards.length, 40);
  assert.equal(category.targetCards, 40);
  assert.equal(category.minimumNormalCards ?? catalog.minimumNormalCards, 40);
  assert.equal(category.pilotOnly, undefined);
  assert.equal(category.pilotAllowed, undefined);
  assert.deepEqual(new Set(deck.cards.slice(0, 10).map(card => card.difficulty)), new Set(["easy"]));
  assert.deepEqual(new Set(deck.cards.slice(10, 27).map(card => card.difficulty)), new Set(["medium"]));
  assert.deepEqual(new Set(deck.cards.slice(27).map(card => card.difficulty)), new Set(["hard"]));
  assert.equal(deck.cards[0].answer, "Manzana");
  assert.equal(deck.cards.at(-1).answer, "Tamarindo");
  assert.match(deck.cards[25].source.origin, /papaya\.png/);
  assert.equal(new Set(deck.cards.map(card => card.id)).size, 40);
  assert.equal(new Set(deck.cards.map(card => card.image)).size, 40);

  const assets = fs.readdirSync(DECK_DIR).filter(file => /^asset-\d{3}\.png$/.test(file)).sort();
  assert.deepEqual(assets, Array.from({ length: 40 }, (_, index) => `asset-${String(index + 1).padStart(3, "0")}.png`));
  for (const [index, card] of deck.cards.entries()) {
    const expectedAsset = `asset-${String(index + 1).padStart(3, "0")}.png`;
    assert.equal(card.type, "image");
    assert.equal(card.image, `/media/frutas/${expectedAsset}`);
    assert.equal(card.alt, "Fotografía de una fruta, sin texto.");
    assert.ok(Array.isArray(card.acceptedAnswers));
    assert.ok(card.source.origin.startsWith("Imagen proporcionada por el usuario; archivo original:"));
    assert.ok(card.source.author);
    assert.ok(card.source.license);

    const bytes = fs.readFileSync(path.join(DECK_DIR, expectedAsset));
    assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a", `${expectedAsset} PNG signature`);
    assert.equal(bytes.readUInt32BE(16), 1920, `${expectedAsset} width`);
    assert.equal(bytes.readUInt32BE(20), 1080, `${expectedAsset} height`);
  }
  const sources = fs.readFileSync(path.join(DECK_DIR, "FUENTES.md"), "utf8");
  assert.match(sources, /1920 × 1080 px/);
  assert.match(sources, /fondo blanco visualmente uniforme/);
  assert.equal((sources.match(/^\| `asset-\d{3}\.png` \|/gm) || []).length, 40);
});
