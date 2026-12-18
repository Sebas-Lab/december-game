const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { visualPayloadHash } = require("./image-test-utils");

const ROOT = path.resolve(__dirname, "..");

test("Actores/Actrices integra las 40 imágenes aportadas con nombres y rutas neutrales", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find((item) => item.id === "actores-actrices");
  const directory = path.join(ROOT, "content/decks/actores-actrices");
  const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
  const archive = path.join(ROOT, "assets/deck-source-originals/actores-actrices");
  assert.equal(category.targetCards, 40);
  assert.equal(category.difficultyMode, "fixed");
  assert.equal(category.shuffleFixed, true);
  assert.equal(deck.cards.length, 40);
  assert.equal(new Set(deck.cards.map((card) => card.id)).size, 40);
  assert.equal(new Set(deck.cards.map((card) => card.answer)).size, 40);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, 40);
  assert.equal(fs.readdirSync(archive).filter((file) => /\.(?:png|jpe?g)$/i.test(file)).length, 40);
  assert.deepEqual(
    fs.readdirSync(directory).filter((file) => /^asset-\d{3}\.(?:png|jpe?g)$/i.test(file)).sort(),
    deck.cards.map((card) => path.posix.basename(card.image)).sort(),
  );
  for (const [index, card] of deck.cards.entries()) {
    assert.equal(card.id, `actores-actrices-${String(index + 1).padStart(3, "0")}`);
    assert.equal(card.type, "image");
    assert.equal(card.difficulty, undefined);
    assert.equal(card.prompt, undefined);
    assert.equal(card.alt, "Retrato de una persona");
    assert.match(card.image, /^\/media\/actores-actrices\/asset-\d{3}\.(?:png|jpe?g)$/i);
    const originalName = card.source.origin.replace(/^Imagen proporcionada por el usuario: /, "");
    assert.ok(fs.existsSync(path.join(archive, originalName)), `${originalName} archivado`);
    assert.match(card.source.license, /no verificados/i);
    assert.ok(card.answer.trim());
    const active = path.join(directory, path.posix.basename(card.image));
    assert.equal(visualPayloadHash(active), visualPayloadHash(path.join(archive, originalName)), `${card.id} conserva intacta la imagen`);
    const bytes = fs.readFileSync(active);
    if (card.image.endsWith(".png")) assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a");
    else assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8]);
  }
  const roberto = deck.cards.find((card) => card.source.origin.includes("robert_gomes_bolaños"));
  assert.equal(roberto.answer, "Roberto Gómez Bolaños");
  assert.match(fs.readFileSync(path.join(directory, "FUENTES.md"), "utf8"), /redistribución no están verificados/i);
});
