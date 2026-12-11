const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const DECKS = ["marcas-carros", "comidas", "dispositivos-tecnologicos", "electrodomesticos", "objetos-hogar", "personas-influyentes", "partes-items-carro", "animales", "verduras-vegetales", "personajes-harry-potter", "dragon-ball-z", "consolas"];

test("Los doce mazos visuales integrados tienen 40 imágenes neutrales listas para Normal", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));

  for (const id of DECKS) {
    const category = catalog.categories.find((item) => item.id === id);
    const dir = path.join(ROOT, "content/decks", id);
    const deck = JSON.parse(fs.readFileSync(path.join(dir, "cards.json"), "utf8"));

    assert.ok(category, `${id} está en el catálogo`);
    assert.equal(category.targetCards, 40);
    assert.equal(Boolean(category.pilotAllowed), false);
    assert.equal(Boolean(category.pilotOnly), false);
    assert.equal(deck.id, id);
    assert.equal(deck.cards.length, 40);
    assert.deepEqual(
      deck.cards.map((card) => card.difficulty),
      [...Array(10).fill("easy"), ...Array(17).fill("medium"), ...Array(13).fill("hard")],
    );
    assert.equal(new Set(deck.cards.map((card) => card.id)).size, 40);

    const assets = fs.readdirSync(dir).filter((name) => /^asset-\d{3}\.(?:png|jpe?g)$/i.test(name)).sort();
    const cardAssets = deck.cards.filter((card) => card.image.startsWith(`/media/${id}/`)).map((card) => path.posix.basename(card.image)).sort();
    assert.deepEqual(assets, cardAssets, `${id} cada imagen local neutral se usa exactamente una vez`);
    assert.equal(new Set(deck.cards.map((card) => card.image)).size, 40);

    for (const [index, card] of deck.cards.entries()) {
      const filename = path.posix.basename(card.image);
      const shared = card.image === "/media/shared-asset-001.png";
      assert.ok(shared ? id === "verduras-vegetales" : new RegExp(`^/media/${id}/asset-\\d{3}\\.(?:png|jpe?g)$`, "i").test(card.image), `${id}/${filename} neutral route`);
      assert.equal(card.type, "image");
      assert.ok(card.alt);
      assert.ok(card.answer);
      assert.ok(Array.isArray(card.acceptedAnswers));
      assert.match(card.source.origin, /^(?:Imagen proporcionada por el usuario;|Copia de una imagen (?:proporcionada|aportada) por el usuario)/);
      assert.match(card.source.license, /no verificados/);

      const imagePath = shared ? path.join(ROOT, "public/media", filename) : path.join(dir, filename);
      const bytes = fs.readFileSync(imagePath);
      if (/\.png$/i.test(filename)) {
        assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a", `${id}/${filename} PNG signature`);
        if (["marcas-carros", "comidas", "dispositivos-tecnologicos", "electrodomesticos", "objetos-hogar", "personas-influyentes", "animales", "consolas"].includes(id)) {
          assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1920, 1080], `${id}/${filename} dimensions`);
        }
        if (id === "partes-items-carro") {
          const expectedDimensions = filename === "asset-026.png" ? [1536, 1024] : [1672, 941];
          assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], expectedDimensions, `${id}/${filename} dimensions`);
        }
      } else {
        assert.equal(bytes[0], 0xff, `${id}/${filename} JPEG signature`);
        assert.equal(bytes[1], 0xd8, `${id}/${filename} JPEG signature`);
      }
    }

    const sources = fs.readFileSync(path.join(dir, "FUENTES.md"), "utf8");
    assert.match(sources, /licencia.*no verificadas/i);
    assert.equal((sources.match(/^\| `(?:asset-\d{3}\.(?:png|jpe?g)|shared-asset-\d{3}\.png)`/gm) || []).length, 40);
  }

  assert.equal(catalog.categories.find(item => item.id === "personajes-harry-potter").name, "Mundo de Harry Potter");
  assert.equal(catalog.categories.find(item => item.id === "dragon-ball-z").name, "Mundo de Dragon Ball");
  assert.equal(catalog.categories.find(item => item.id === "dragon-ball-z").scope, "Incluye personajes, lugares, técnicas y objetos de Dragon Ball Z; excluye Dragon Ball Super.");
  const vegetables = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/verduras-vegetales/cards.json"), "utf8"));
  assert.equal(vegetables.cards[9].answer, "Aguacate");
  assert.match(vegetables.cards[9].source.origin, /frutas\/asset-011\.png/);
  assert.equal(vegetables.cards.some((card) => /hogwarts\.jpg$/i.test(card.image)), false);
  assert.match(
    fs.readFileSync(path.join(ROOT, "content/decks/verduras-vegetales/FUENTES.md"), "utf8"),
    /hogwarts\.jpg.*fuera de la carpeta pública/i,
  );

  const people = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/personas-influyentes/cards.json"), "utf8"));
  const correctedPortrait = people.cards.find(card => card.source.origin.endsWith("nikola_tesla.png."));
  assert.equal(correctedPortrait.answer, "Charlie Chaplin", "el retrato del archivo nikola_tesla.png se identifica como Charlie Chaplin");

  const animals = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/animales/cards.json"), "utf8"));
  const expectedAnimals = ["Caballo", "Cerdo", "Conejo", "Delfín", "Elefante", "Gato", "León", "Oso", "Perro", "Vaca", "Águila", "Búho", "Canguro", "Cebra", "Cocodrilo", "Flamenco", "Gallina", "Jirafa", "Koala", "Lobo", "Loro", "Mono", "Panda", "Pingüino", "Rana", "Tortuga", "Zorro", "Ajolote", "Capibara", "Lémur", "Ornitorrinco", "Oveja", "Pavo real", "Perezoso", "Pulpo", "Rinoceronte", "Serpiente", "Suricata", "Tiburón", "Tigre"];
  assert.deepEqual(new Set(animals.cards.map(card => card.answer)), new Set(expectedAnimals));
});
