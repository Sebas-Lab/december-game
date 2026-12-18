const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const normalize = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").replace(/[^a-z0-9]/g, "");

function assertDeckAssets(id, expectedCount) {
  const dir = path.join(ROOT, "content/decks", id);
  const deck = readJson(`content/decks/${id}/cards.json`);
  const files = fs.readdirSync(dir);
  const assets = files.filter((name) => /^asset-\d{3}\.(?:png|jpe?g|webp)$/i.test(name)).sort();
  const mediaFiles = files.filter((name) => /\.(?:png|jpe?g|webp|gif)$/i.test(name)).sort();
  const cardAssets = deck.cards.map((card) => path.posix.basename(card.image)).sort();
  assert.deepEqual(mediaFiles, assets, `${id} has no source images or other orphan media in the active folder`);
  assert.equal(deck.cards.length, expectedCount, `${id} card count`);
  assert.equal(new Set(deck.cards.map((card) => card.id)).size, expectedCount, `${id} unique IDs`);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, expectedCount, `${id} unique image paths`);
  assert.deepEqual(cardAssets, assets, `${id} every active image is used exactly once and every card image exists`);

  for (const card of deck.cards) {
    assert.equal(card.type, "image");
    assert.ok(card.answer.trim(), `${card.id} has a private answer`);
    assert.ok(card.alt, `${card.id} has an answer-free public alt`);
    assert.ok(Array.isArray(card.acceptedAnswers));
    assert.ok(card.source?.origin);
    assert.match(card.source.license, /no indicada|no verificados/i);
    const filename = path.posix.basename(card.image);
    const bytes = fs.readFileSync(path.join(dir, filename));
    if (/\.png$/i.test(filename)) assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a", `${id}/${filename} PNG signature`);
    else {
      assert.equal(bytes[0], 0xff, `${id}/${filename} JPEG signature`);
      assert.equal(bytes[1], 0xd8, `${id}/${filename} JPEG signature`);
    }
  }
  return deck;
}

test("Televisión/animación, DC y Marvel: IDs estables, contenido completo e imágenes usadas una vez", () => {
  const catalog = readJson("content/catalog.json");
  const tvCategory = catalog.categories.find((item) => item.id === "personajes-television-animacion");
  const dcCategory = catalog.categories.find((item) => item.id === "personajes-dc");
  const marvelCategory = catalog.categories.find((item) => item.id === "personajes-marvel");
  assert.ok(tvCategory);
  assert.ok(dcCategory);
  assert.ok(marvelCategory);
  assert.equal(tvCategory.targetCards, 80);
  assert.equal(tvCategory.difficultyMode, "fixed");
  assert.equal(tvCategory.shuffleFixed, true);
  assert.equal(tvCategory.pilotAllowed, false);
  assert.equal(dcCategory.targetCards, 80);
  assert.equal(dcCategory.difficultyMode, "fixed");
  assert.equal(dcCategory.shuffleFixed, true);
  assert.equal(dcCategory.pilotAllowed, false);
  assert.equal(marvelCategory.targetCards, 80);
  assert.equal(marvelCategory.allowUnratedTail, true);
  assert.equal(marvelCategory.pilotAllowed, false);

  const tv = assertDeckAssets("personajes-television-animacion", 80);
  const dc = assertDeckAssets("personajes-dc", 80);
  const marvel = assertDeckAssets("personajes-marvel", 80);
  assert.deepEqual(tv.cards.map((card) => card.id), Array.from({ length: 80 }, (_, index) => `personajes-television-animacion-${String(index + 1).padStart(3, "0")}`));
  assert.deepEqual(dc.cards.map((card) => card.id), Array.from({ length: 80 }, (_, index) => `personajes-dc-${String(index + 1).padStart(3, "0")}`));
  assert.deepEqual(marvel.cards.map((card) => card.id), Array.from({ length: 80 }, (_, index) => `personajes-marvel-${String(index + 1).padStart(3, "0")}`));

  assert.ok(tv.cards.every((card) => card.difficulty === undefined), "television/animation has no invented difficulties");
  assert.ok(dc.cards.every((card) => card.difficulty === undefined), "DC has no invented difficulties");
  assert.ok(marvel.cards.slice(0, 40).every((card) => ["easy", "medium", "hard"].includes(card.difficulty)), "existing Marvel levels are preserved");
  assert.ok(marvel.cards.slice(40).every((card) => card.difficulty === undefined), "new Marvel cards have no invented difficulties");

  for (const id of ["personajes-television-animacion", "personajes-dc", "personajes-marvel"]) {
    const dir = path.join(ROOT, "content/decks", id);
    const originalDir = path.join(ROOT, "assets/deck-source-originals", id);
    const originalNames = fs.readdirSync(originalDir).filter((name) => /\.(?:png|jpe?g|webp)$/i.test(name));
    assert.equal(originalNames.length, id === "personajes-marvel" ? 40 : 80, `${id} original files preserved outside the public deck folder`);
    const sources = fs.readFileSync(path.join(dir, "FUENTES.md"), "utf8");
    assert.match(sources, /no est[aá]n verificados/i);
  }

  const answersByDeck = [tv, dc, marvel].map((deck) => new Set(deck.cards.flatMap((card) => [card.answer, ...card.acceptedAnswers]).map(normalize)));
  for (let left = 0; left < answersByDeck.length; left++) {
    for (let right = left + 1; right < answersByDeck.length; right++) {
      assert.equal([...answersByDeck[left]].filter((answer) => answersByDeck[right].has(answer)).length, 0, "no character-answer duplicates across the integrated TV, DC and Marvel decks");
    }
  }
});
