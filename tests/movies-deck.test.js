const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

test("Películas conserva sus 80 tarjetas y el asset 058 se llama Todo poderoso", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find((item) => item.id === "peliculas");
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/peliculas/cards.json"), "utf8"));
  assert.ok(category);
  assert.equal(category.targetCards, 80);
  assert.equal(deck.cards.length, 80);
  assert.equal(new Set(deck.cards.map((card) => card.id)).size, 80);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, 80);

  const todoPoderoso = deck.cards.find((item) => item.id === "peliculas-058");
  assert.equal(todoPoderoso.answer, "Todo poderoso");
  assert.equal(todoPoderoso.image, "/media/peliculas/asset-058.jpg");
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
  assert.match(sources, /\| 058 \| `el_show_truman\.jpg` \| `Todo poderoso` \| `asset-058\.jpg` \|/);
  assert.match(sources, /\| 055 \| `sherlock_holmes\.png` \| `Sherlock Holmes` \| `asset-055\.png` \|/);
  assert.match(sources, /\| 076 \| `resident_evil\.jpg` \| `Resident Evil` \| `asset-076\.jpg` \|/);
});
