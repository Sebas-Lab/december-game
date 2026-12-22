const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

test("Películas conserva 80 tarjetas y alinea los reemplazos de Transformers, Todo poderoso y Truman", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find((item) => item.id === "peliculas");
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/peliculas/cards.json"), "utf8"));
  assert.ok(category);
  assert.equal(category.targetCards, 80);
  assert.equal(deck.cards.length, 80);
  assert.equal(new Set(deck.cards.map((card) => card.id)).size, 80);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, 80);

  const transformers = deck.cards.find((item) => item.id === "peliculas-034");
  assert.equal(transformers.answer, "Transformers");
  assert.equal(transformers.image, "/media/peliculas/asset-034.jpg");
  assert.equal(transformers.source.origin, "Imagen de reemplazo proporcionada por el usuario: asset-034.jpg (Optimus Prime / Transformers)");
  assert.ok(fs.existsSync(path.join(ROOT, "content/decks/peliculas/asset-034.jpg")));
  assert.ok(fs.existsSync(path.join(ROOT, "assets/deck-source-originals/peliculas/transformers_asset-034.jpg")));
  assert.equal(deck.cards.filter((card) => card.answer === "Transformers").length, 1);

  const todoPoderoso = deck.cards.find((item) => item.id === "peliculas-025");
  assert.equal(todoPoderoso.answer, "Todo poderoso");
  assert.equal(todoPoderoso.image, "/media/peliculas/asset-025.jpg");
  assert.ok(fs.existsSync(path.join(ROOT, "content/decks/peliculas/asset-025.jpg")));
  assert.equal(todoPoderoso.source.origin, "Imagen de reemplazo proporcionada por el usuario: asset-025.jpg");
  assert.equal(deck.cards.filter((card) => card.answer === "Todo poderoso").length, 1);

  const truman = deck.cards.find((item) => item.id === "peliculas-058");
  assert.equal(truman.answer, "El show de Truman");
  assert.equal(truman.image, "/media/peliculas/asset-058.jpg");
  assert.ok(fs.existsSync(path.join(ROOT, "content/decks/peliculas/asset-058.jpg")));

  const sherlock = deck.cards.find((item) => item.id === "peliculas-055");
  assert.equal(sherlock.answer, "Sherlock Holmes");
  assert.equal(sherlock.image, "/media/peliculas/asset-055.png");
  assert.ok(fs.existsSync(path.join(ROOT, "content/decks/peliculas/asset-055.png")));
  assert.ok(fs.existsSync(path.join(ROOT, "assets/deck-source-originals/peliculas/sherlock_holmes.png")));

  const residentEvil = deck.cards.find((item) => item.id === "peliculas-076");
  assert.equal(residentEvil.answer, "Resident Evil");
  assert.equal(residentEvil.image, "/media/peliculas/asset-076.jpg");
  assert.ok(fs.existsSync(path.join(ROOT, "content/decks/peliculas/asset-076.jpg")));
  assert.ok(fs.existsSync(path.join(ROOT, "assets/deck-source-originals/peliculas/resident_evil.jpg")));

  const sources = fs.readFileSync(path.join(ROOT, "content/decks/peliculas/FUENTES.md"), "utf8");
  assert.match(sources, /\| 034 \| `asset-034\.jpg` \(reemplazo proporcionado\) \| `Transformers` \| `asset-034\.jpg` \|/);
  assert.match(sources, /\| 025 \| `asset-025\.jpg` \(reemplazo proporcionado\) \| `Todo poderoso` \| `asset-025\.jpg` \|/);
  assert.match(sources, /\| 058 \| `el_show_truman\.jpg` \| `El show de Truman` \| `asset-058\.jpg` \|/);
  assert.match(sources, /\| 055 \| `sherlock_holmes\.png` \| `Sherlock Holmes` \| `asset-055\.png` \|/);
  assert.match(sources, /\| 076 \| `resident_evil\.jpg` \| `Resident Evil` \| `asset-076\.jpg` \|/);
});
