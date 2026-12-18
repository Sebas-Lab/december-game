const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const { visualPayloadHash } = require("./image-test-utils");

test("Series y animes integra 80 títulos con IDs estables, rutas únicas y fuentes archivadas", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find((item) => item.id === "series");
  const directory = path.join(ROOT, "content/decks/series");
  const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
  assert.ok(category);
  assert.equal(category.targetCards, 80);
  assert.equal(category.difficultyMode, "fixed");
  assert.equal(category.shuffleFixed, true);
  assert.equal(category.pilotAllowed, false);
  assert.equal(deck.cards.length, 80);
  assert.deepEqual(deck.cards.map((card) => card.id), Array.from({ length: 80 }, (_, i) => `series-${String(i + 1).padStart(3, "0")}`));
  assert.equal(new Set(deck.cards.map((card) => card.answer)).size, 80);
  assert.equal(new Set(deck.cards.map((card) => card.id)).size, 80);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, 80);
  const replacement = deck.cards.find(card => card.id === "series-055");
  assert.equal(replacement?.image, "/media/series/asset-055.jpeg");
  assert.equal(replacement?.answer, "Arcane");
  assert.doesNotMatch(JSON.stringify(replacement), /Prison Break/i, "la tarjeta ya no conserva la respuesta obsoleta");
  assert.deepEqual(replacement?.acceptedAnswers, []);
  assert.equal(deck.cards.filter((card) => card.answer === "Arcane").length, 1, "Arcane no está duplicada");
  assert.equal(replacement?.alt, "Imagen de una serie o anime", "el alt es neutral y no revela la respuesta");
  assert.doesNotMatch(replacement?.image || "", /arcane/i, "la ruta pública no revela la respuesta");
  assert.match(replacement?.source?.origin || "", /asset-055\.jpeg/);
  assert.equal(visualPayloadHash(path.join(directory, "asset-055.jpeg")), visualPayloadHash(path.join(ROOT, "assets/deck-source-originals/series/asset-055.jpeg")));

  const files = fs.readdirSync(directory);
  const activeMedia = files.filter((name) => /\.(?:png|jpe?g|webp)$/i.test(name)).sort();
  const referenced = deck.cards.map((card) => path.posix.basename(card.image)).sort();
  assert.deepEqual(referenced, activeMedia, "no hay imágenes sueltas ni tarjetas sin imagen");
  assert.ok(deck.cards.every((card) => card.difficulty === undefined), "no se inventaron niveles");
  for (const card of deck.cards) {
    assert.equal(card.type, "image");
    assert.ok(card.answer.trim());
    assert.ok(card.alt);
    assert.ok(Array.isArray(card.acceptedAnswers));
    assert.ok(card.source?.origin);
    assert.match(card.source.license, /no indicad/i);
    const image = fs.readFileSync(path.join(directory, path.basename(card.image)));
    if (card.image.toLowerCase().endsWith(".png")) assert.equal(image.toString("hex", 0, 8), "89504e470d0a1a0a");
    else assert.deepEqual([image[0], image[1]], [0xff, 0xd8]);
  }
  const originals = path.join(ROOT, "assets/deck-source-originals/series");
  assert.equal(fs.readdirSync(originals).filter((name) => /\.(?:png|jpe?g|webp)$/i.test(name)).length, 81, "80 originales previos y el reemplazo suministrado de asset-055 se conservan fuera de las rutas públicas");
  assert.match(fs.readFileSync(path.join(directory, "FUENTES.md"), "utf8"), /permisos\/licencias de redistribución no están verificados/i);
});
