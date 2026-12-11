const test = require("node:test");
const assert = require("node:assert/strict");
const { compactTextPreview, formatCardDetails, reconcileKeyedElements } = require("../public/admin-card-list.js");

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

test("Versículos: la vista compacta trunca en límite de palabra y conserva pistas cortas", () => {
  assert.equal(compactTextPreview("Texto breve", 20), "Texto breve");
  assert.equal(compactTextPreview("alpha beta gamma delta", 16), "alpha beta…");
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
