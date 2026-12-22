const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { compactTextPreview, formatCardDetails, parsePokemonExpertAnswer, reconcileKeyedElements } = require("../public/admin-card-list.js");
const STYLES = fs.readFileSync(path.join(__dirname, "../public/styles.css"), "utf8");
const HOST = fs.readFileSync(path.join(__dirname, "../public/host.js"), "utf8");

class FakeContainer {
  children = [];

  insertBefore(node, reference) {
    if (node === reference) return node;
    const oldIndex = this.children.indexOf(node);
    if (oldIndex >= 0) this.children.splice(oldIndex, 1);
    const index = reference ? this.children.indexOf(reference) : -1;
    if (index >= 0) this.children.splice(index, 0, node);
    else this.children.push(node);
    return node;
  }

  removeChild(node) {
    const index = this.children.indexOf(node);
    if (index >= 0) this.children.splice(index, 1);
    return node;
  }
}

function reconcile(container, cards, nodeById, createNode, updateNode) {
  return reconcileKeyedElements(container, cards, {
    nodesByKey: nodeById,
    keyOf: (card) => card.id,
    keyFromNode: (node) => node.dataset.cardId ?? null,
    createNode,
    updateNode,
  });
}

test("Ver mazos: tarjetas abiertas siguen abiertas y los mismos nodos se actualizan", () => {
  const container = new FakeContainer();
  const nodes = new Map();
  let creates = 0;
  let updates = 0;
  const createNode = (card) => {
    creates++;
    return { dataset: { cardId: card.id }, status: card.status, open: false };
  };
  const updateNode = (node, card) => {
    updates++;
    node.status = card.status;
  };
  const original = [{ id: "card-1", status: "Disponible" }, { id: "card-2", status: "Usada" }];

  reconcile(container, original, nodes, createNode, updateNode);
  const expanded = nodes.get("card-1");
  expanded.open = true;
  expanded.open = false;
  assert.equal(expanded.open, false, "el control permite cerrar la tarjeta manualmente");
  expanded.open = true;
  assert.equal(expanded.open, true, "el control permite abrir la tarjeta manualmente");

  const refreshed = original.map((card) => card.id === "card-1" ? { ...card, status: "Usada" } : { ...card });
  reconcile(container, refreshed, nodes, createNode, updateNode);
  assert.equal(nodes.get("card-1"), expanded, "actualizar el estado reutiliza el mismo elemento details");
  assert.equal(expanded.status, "Usada", "aplica el dato nuevo sin perder la expansión");
  assert.equal(expanded.open, true);

  for (let cycle = 0; cycle < 4; cycle++) {
    reconcile(container, refreshed.map((card) => ({ ...card })), nodes, createNode, updateNode);
    assert.equal(nodes.get("card-1"), expanded, "la actualización reutiliza el mismo elemento details");
    assert.equal(expanded.open, true, `la tarjeta permanece abierta tras el ciclo ${cycle + 1}`);
  }

  assert.equal(creates, 2, "no reconstruye tarjetas existentes");
  assert.equal(updates, 12, "aplica los datos de las seis sincronizaciones");
  assert.deepEqual(container.children, [nodes.get("card-1"), nodes.get("card-2")]);
});

test("Ver mazos: el panel completo es el único scroll vertical y permite gesto táctil central", () => {
  assert.match(STYLES, /\.host-shell:has\(> #deck-admin-view:\s*not\(\[hidden\]\)\)\s*\{[^}]*height:\s*100svh;[^}]*overflow:\s*hidden;/s);
  assert.match(STYLES, /#deck-admin-view:not\(\[hidden\]\)\s*\{[^}]*overflow-y:\s*auto;[^}]*-webkit-overflow-scrolling:\s*touch;[^}]*touch-action:\s*auto;/s);
  assert.match(STYLES, /#deck-admin-view:not\(\.is-detail\):not\(\[hidden\]\)\s*\{\s*touch-action:\s*pan-y;/);
  assert.match(STYLES, /#deck-admin-view:not\(\.is-detail\) \.deck-admin-heading::after\s*\{\s*pointer-events:\s*none;/);
});

test("La interfaz ajusta los nombres largos de categoría en selector, partida y Ver mazos", () => {
  assert.match(HOST, /deck\.name\.length > 22 \? " has-long-name"/);
  assert.match(HOST, /const shortDecks = sectionDecks\.filter\(\(deck\) => deck\.name\.length <= 22\)/);
  assert.match(HOST, /const sectionOrphanId = shortDecks\.length % 2 \? shortDecks\.at\(-1\)\.id : null/);
  assert.match(HOST, /deck\.id === sectionOrphanId \? " is-section-orphan"/);
  assert.match(STYLES, /\.category-choice \{[^}]*height:\s*max-content;/);
  assert.match(STYLES, /\.category-choice\.has-long-name,\s*\.category-choice\.is-section-orphan \{\s*grid-column:\s*1 \/ -1;/);
  assert.match(STYLES, /\.category-choice-name \{[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(STYLES, /\.category-picker-copy strong \{[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(STYLES, /\.admin-category-item-copy strong \{[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(STYLES, /\.category-subtitle \{[^}]*overflow-wrap:\s*break-word;/);
  assert.match(STYLES, /#deck-admin-view\.is-detail \.admin-detail-heading h2 \{[^}]*font-size:\s*clamp\(22px,/);
});

test("Ver mazos y selector marcan en verde los mazos disponibles en cualquier modo, incluido audio", () => {
  assert.match(HOST, /counts\.classList\.toggle\('is-available', allowed\)/, "el selector refleja la disponibilidad del modo elegido");
  assert.match(HOST, /counts\.classList\.toggle\('is-available', deck\.availableForGameModes\)/, "Ver mazos refleja la disponibilidad de cualquier modo");
  assert.match(STYLES, /\.category-choice-counts\.is-available \{ color: var\(--lime\);/);
  assert.match(STYLES, /#deck-admin-view \.admin-category-item-copy small\.is-available \{ color: var\(--lime\);/);
});

test("Pantalla pública: la barra flotante aumenta texto y escala con el viewport", () => {
  assert.match(STYLES, /\.scoreboard\s*\{[^}]*width:\s*min\(74vw,\s*1440px\);[^}]*min-height:\s*clamp\(72px,\s*8\.5vh,\s*108px\);/s);
  assert.match(STYLES, /\.player-name\s*\{[^}]*font-size:\s*clamp\(1rem,\s*2vw,\s*2\.35rem\);/s);
  assert.match(STYLES, /\.timer strong\s*\{[^}]*font-size:\s*clamp\(1\.25rem,\s*2\.8vw,\s*3\.1rem\);/s);
});

test("Versículos: la vista compacta trunca en límite de palabra y conserva pistas cortas", () => {
  assert.equal(compactTextPreview("Texto breve", 20), "Texto breve");
  assert.equal(compactTextPreview("alpha beta gamma delta", 16), "alpha beta…");
});

test("Ver mazos: las pistas privadas de tarjetas visuales muestran instrucciones y respuesta", () => {
  assert.deepEqual(formatCardDetails({
    id: "pokemon-experto-001",
    type: "image",
    prompt: "Indica el método, condición y tipo(s).",
    answer: "Pokémon mostrado: Charmander\nNivel de evolución: 16\nEvoluciona a: Charmeleon",
    difficulty: "easy",
  }), [
    ["Pista pública", "Indica el método, condición y tipo(s)."],
    ["Respuesta", "Pokémon mostrado: Charmander\nNivel de evolución: 16\nEvoluciona a: Charmeleon"],
    ["Dificultad", "Fácil"],
    ["ID", "pokemon-experto-001"],
  ]);
});

test("Pokémon Experto: el host recibe las líneas etiquetadas y destaca especie, método/nivel y evolución", () => {
  assert.deepEqual(parsePokemonExpertAnswer("Pokémon mostrado: Onix\nMétodo de evolución: Intercambio con Revestimiento Metálico\nEvoluciona a: Steelix"), [
    { label: "Pokémon mostrado", value: "Onix", kind: "pokemon" },
    { label: "Método de evolución", value: "Intercambio con Revestimiento Metálico", kind: "detail" },
    { label: "Evoluciona a", value: "Steelix", kind: "evolution" },
  ]);
  assert.deepEqual(parsePokemonExpertAnswer("Pokémon mostrado: Bulbasaur\nNivel de evolución: 16\nEvoluciona a: Ivysaur").map(({ kind }) => kind), ["pokemon", "detail", "evolution"]);
  assert.match(HOST, /state\.categoryId === "pokemon-experto"/);
  assert.match(HOST, /hostCurrentAnswer\.replaceChildren\(\)/);
  assert.match(STYLES, /host-pokemon-answer-line--pokemon .*host-pokemon-answer-value, .*host-pokemon-answer-line--evolution .*host-pokemon-answer-value/);
});

test("Ver mazos: los detalles incluyen respuesta, alternativas y dificultad", () => {
  assert.deepEqual(formatCardDetails({
    id: "math-001",
    type: "text",
    prompt: "2 + 3 = ?",
    answer: "5",
    acceptedAnswers: ["cinco", "05"],
    difficulty: "easy",
  }), [
    ["Enunciado", "2 + 3 = ?"],
    ["Respuesta", "5"],
    ["También acepta", "cinco · 05"],
    ["Dificultad", "Fácil"],
    ["ID", "math-001"],
  ]);
});
