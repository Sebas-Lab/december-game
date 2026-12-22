const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { visualPayloadHash } = require("./image-test-utils");

const ROOT = path.resolve(__dirname, "..");
const expected = [
  ["Bulbasaur", "Ivysaur", 16], ["Ivysaur", "Venusaur", 32], ["Charmander", "Charmeleon", 16], ["Charmeleon", "Charizard", 36], ["Squirtle", "Wartortle", 16], ["Wartortle", "Blastoise", 36],
  ["Caterpie", "Metapod", 7], ["Metapod", "Butterfree", 10], ["Weedle", "Kakuna", 7], ["Kakuna", "Beedrill", 10], ["Pidgey", "Pidgeotto", 18], ["Pidgeotto", "Pidgeot", 36],
  ["Rattata", "Raticate", 20], ["Spearow", "Fearow", 20], ["Ekans", "Arbok", 22], ["Sandshrew", "Sandslash", 22], ["Seel", "Dewgong", 34], ["Goldeen", "Seaking", 33],
  ["Zubat", "Golbat", 22], ["Oddish", "Gloom", 21], ["Paras", "Parasect", 24], ["Venonat", "Venomoth", 31], ["Diglett", "Dugtrio", 26], ["Meowth", "Persian", 28],
  ["Psyduck", "Golduck", 33], ["Mankey", "Primeape", 28], ["Poliwag", "Poliwhirl", 25], ["Abra", "Kadabra", 16], ["Machop", "Machoke", 28], ["Bellsprout", "Weepinbell", 21],
  ["Tentacool", "Tentacruel", 30], ["Geodude", "Graveler", 25], ["Ponyta", "Rapidash", 40], ["Slowpoke", "Slowbro", 37], ["Magnemite", "Magneton", 30], ["Doduo", "Dodrio", 31],
  ["Grimer", "Muk", 38], ["Gastly", "Haunter", 25], ["Drowzee", "Hypno", 26], ["Krabby", "Kingler", 28], ["Voltorb", "Electrode", 30], ["Cubone", "Marowak", 28],
  ["Koffing", "Weezing", 35], ["Rhyhorn", "Rhydon", 42], ["Horsea", "Seadra", 32], ["Magikarp", "Gyarados", 20], ["Omanyte", "Omastar", 40], ["Kabuto", "Kabutops", 40],
  ["Dratini", "Dragonair", 30], ["Dragonair", "Dragonite", 55],
  ["Chikorita", "Bayleef", 16], ["Bayleef", "Meganium", 32], ["Cyndaquil", "Quilava", 14], ["Quilava", "Typhlosion", 36],
  ["Totodile", "Croconaw", 18], ["Croconaw", "Feraligatr", 30], ["Sentret", "Furret", 15], ["Hoothoot", "Noctowl", 20],
  ["Ledyba", "Ledian", 18], ["Spinarak", "Ariados", 22], ["Mareep", "Flaaffy", 15], ["Flaaffy", "Ampharos", 30],
  ["Hoppip", "Skiploom", 18], ["Skiploom", "Jumpluff", 27], ["Wooper", "Quagsire", 20], ["Treecko", "Grovyle", 16],
  ["Grovyle", "Sceptile", 36], ["Torchic", "Combusken", 16], ["Combusken", "Blaziken", 36], ["Mudkip", "Marshtomp", 16],
  ["Marshtomp", "Swampert", 36], ["Poochyena", "Mightyena", 18], ["Zigzagoon", "Linoone", 20], ["Silcoon", "Beautifly", 10],
  ["Cascoon", "Dustox", 10], ["Lotad", "Lombre", 14], ["Seedot", "Nuzleaf", 14], ["Taillow", "Swellow", 22],
  ["Wingull", "Pelipper", 25], ["Ralts", "Kirlia", 20],
];

function assertNoImageTextMetadata(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.toString("hex", 0, 8) === "89504e470d0a1a0a") {
    let offset = 8;
    while (offset < bytes.length) {
      const size = bytes.readUInt32BE(offset);
      const type = bytes.toString("ascii", offset + 4, offset + 8);
      assert.ok(!["tEXt", "zTXt", "iTXt", "eXIf"].includes(type), `${file} no incluye ${type}`);
      offset += size + 12;
      if (type === "IEND") break;
    }
    return;
  }
  let offset = 2;
  while (offset < bytes.length && bytes[offset] === 0xff) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda) break;
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = bytes.readUInt16BE(offset);
    assert.ok(![0xe1, 0xed, 0xfe].includes(marker), `${file} no incluye metadatos EXIF/XMP/IPTC/comentario`);
    assert.ok(!(marker >= 0xe0 && marker <= 0xef) || [0xe0, 0xe2, 0xee].includes(marker), `${file} no incluye segmentos APP de metadatos`);
    offset += length;
  }
}

test("Pokémon Experto conserva sus 80 tarjetas, integra 20 métodos verificados y mantiene las respuestas privadas", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find((item) => item.id === "pokemon-experto");
  const directory = path.join(ROOT, "content/decks/pokemon-experto");
  const originalsDirectory = path.join(ROOT, "assets/deck-source-originals/pokemon-experto");
  const deck = JSON.parse(fs.readFileSync(path.join(directory, "cards.json"), "utf8"));
  assert.equal(category.targetCards, 100);
  assert.equal(category.difficultyMode, "fixed");
  assert.equal(category.shuffleFixed, true);
  assert.equal(category.shuffleAllCards, true);
  assert.equal(category.imagePromptPublic, false);
  assert.equal(deck.cards.length, 100);
  assert.deepEqual(deck.cards.map((card) => card.id), Array.from({ length: 100 }, (_, i) => `pokemon-experto-${String(i + 1).padStart(3, "0")}`));
  assert.equal(new Set(deck.cards.map((card) => card.id)).size, 100);
  assert.equal(new Set(deck.cards.map((card) => card.image)).size, 100);
  assert.deepEqual(fs.readdirSync(directory).filter((file) => /^asset-\d{3}\.jpg$/i.test(file)).sort(), deck.cards.map((card) => path.posix.basename(card.image)).sort());
  assert.equal(fs.readdirSync(originalsDirectory).filter((file) => /\.(?:png|jpe?g|webp)$/i.test(file)).length, 100);

  const names = new Set();
  const evolutions = new Set();
  for (const [index, card] of deck.cards.entries()) {
    assert.equal(card.prompt, undefined, `${card.id} no tiene pista pública`);
    assert.equal(card.alt, "Imagen de un Pokémon", `${card.id} no filtra el nombre`);
    assert.equal(card.type, "image");
    assert.equal(card.difficulty, undefined, `${card.id} no recibió dificultad inventada`);
    assert.match(card.image, /^\/media\/pokemon-experto\/asset-\d{3}\.jpg$/);
    assert.match(card.source.reference, /^https:\/\/pokeapi\.co\/api\/v2\/pokemon-species\/\d+\/$/);
    assert.match(card.source.evolutionReference, /^https:\/\/pokeapi\.co\/api\/v2\/evolution-chain\/\d+\/$/);
    assert.match(card.source.license, /no verificados/i);
    const active = path.join(directory, path.posix.basename(card.image));
    assertNoImageTextMetadata(active);
    assert.deepEqual([...fs.readFileSync(active).subarray(0, 2)], [0xff, 0xd8]);
    if (index < 80) {
      const [shown, evolution, level] = expected[index];
      assert.equal(card.answer, `Pokémon mostrado: ${shown}\nNivel de evolución: ${level}\nEvoluciona a: ${evolution}`, card.id);
      assert.deepEqual(card.acceptedAnswers, []);
      assert.equal(card.image, `/media/pokemon-experto/asset-${String(index + 1).padStart(3, "0")}.jpg`);
      names.add(shown.toLowerCase());
      evolutions.add(evolution.toLowerCase());
      continue;
    }
    const newCard = [
      ["Exeggcute", "Exeggutor", "Piedra Hoja", "exeggcute", 102, 45],
      ["Staryu", "Starmie", "Piedra Agua", "staryu", 120, 56],
      ["Shellder", "Cloyster", "Piedra Agua", "shellder", 90, 39],
      ["Clefairy", "Clefable", "Piedra Lunar", "clefairy", 35, 14],
      ["Onix", "Steelix", "Intercambio con Revestimiento Metálico", "onix", 95, 41],
      ["Scyther", "Scizor", "Intercambio con Revestimiento Metálico", "scyther", 123, 58],
      ["Porygon", "Porygon2", "Intercambio con Mejora", "porygon", 137, 68],
      ["Sunkern", "Sunflora", "Piedra Solar", "sunkern", 191, 94],
      ["Skitty", "Delcatty", "Piedra Lunar", "skitty", 300, 148],
      ["Clamperl", "Huntail", "Intercambio con Diente Marino", "clamperl", 366, 188],
      ["Vulpix (forma de Kanto)", "Ninetales (forma de Kanto)", "Piedra Fuego", "vulpix", 37, 15],
      ["Growlithe", "Arcanine", "Piedra Fuego", "growlithe", 58, 25],
      ["Jigglypuff", "Wigglytuff", "Piedra Lunar", "jigglypuff", 39, 16],
      ["Pikachu", "Raichu", "Piedra Trueno", "pikachu", 25, 10],
      ["Roselia", "Roserade", "Piedra Día", "roselia", 315, 158],
      ["Misdreavus", "Mismagius", "Piedra Noche", "misdreavus", 200, 98],
      ["Murkrow", "Honchkrow", "Piedra Noche", "murkrow", 198, 97],
      ["Electabuzz", "Electivire", "Intercambio con Electrizador", "electabuzz", 125, 60],
      ["Magmar", "Magmortar", "Intercambio con Magmatizador", "magmar", 126, 61],
      ["Dusclops", "Dusknoir", "Intercambio con Tela Terrible", "dusclops", 356, 182],
    ][index - 80];
    const [shown, evolution, method, sourceName, speciesId, chainId] = newCard;
    const suffix = shown === "Vulpix (forma de Kanto)" ? "Vulpix" : shown;
    assert.equal(card.answer, `Pokémon mostrado: ${shown}\nMétodo de evolución: ${method}\nEvoluciona a: ${evolution}`, card.id);
    assert.deepEqual(card.acceptedAnswers, shown === "Clamperl" ? ["Gorebyss — Intercambio con Escama Marina"] : []);
    assert.equal(card.image, `/media/pokemon-experto/asset-${String(index + 1).padStart(3, "0")}.jpg`);
    assert.equal(card.source.reference, `https://pokeapi.co/api/v2/pokemon-species/${speciesId}/`);
    assert.equal(card.source.evolutionReference, `https://pokeapi.co/api/v2/evolution-chain/${chainId}/`);
    const original = path.join(originalsDirectory, `${sourceName}.jpg`);
    assert.equal(visualPayloadHash(active), visualPayloadHash(original), `${card.id} conserva la imagen proporcionada de ${sourceName}`);
    names.add(suffix.toLowerCase());
    evolutions.add(evolution.toLowerCase());
    if (shown === "Clamperl") evolutions.add("gorebyss");
  }
  assert.equal(names.size, 100, "no se repiten Pokémon mostrados");
  assert.equal(evolutions.size, 101, "no se repiten evoluciones de destino, incluida la alternativa de Clamperl");
  assert.equal(expected.some(([shown]) => /^nidoran/i.test(shown)), false);
  assert.equal(fs.readdirSync(originalsDirectory).some((file) => /nidoran/i.test(file)), false);
  const clamperl = deck.cards[89];
  assert.match(clamperl.answer, /Diente Marino[\s\S]*Huntail/);
  assert.deepEqual(clamperl.acceptedAnswers, ["Gorebyss — Intercambio con Escama Marina"]);
  const sources = fs.readFileSync(path.join(directory, "FUENTES.md"), "utf8");
  assert.match(sources, /20 imágenes del usuario/);
  assert.match(sources, /Piedra Fuego/);
  assert.match(sources, /PokéAPI/);
});
