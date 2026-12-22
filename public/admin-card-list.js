(function exposeAdminCardList(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DecemberAdminCardList = api;
})(typeof globalThis === "object" ? globalThis : this, function createAdminCardListApi() {
  function reconcileKeyedElements(container, items, { nodesByKey, keyOf, keyFromNode, createNode, updateNode }) {
    const wantedKeys = new Set();
    let changed = false;

    items.forEach((item, index) => {
      const key = String(keyOf(item));
      wantedKeys.add(key);
      let node = nodesByKey.get(key);
      if (!node) {
        node = createNode(item);
        nodesByKey.set(key, node);
        changed = true;
      }
      updateNode(node, item);
      const currentAtIndex = container.children[index] || null;
      if (currentAtIndex !== node) {
        container.insertBefore(node, currentAtIndex);
        changed = true;
      }
    });

    for (const node of Array.from(container.children)) {
      const rawKey = keyFromNode(node);
      if (rawKey === null || rawKey === undefined) continue;
      const key = String(rawKey);
      if (!wantedKeys.has(key)) {
        container.removeChild(node);
        nodesByKey.delete(key);
        changed = true;
      }
    }

    return { changed, nodesByKey };
  }

  function compactTextPreview(value, maxCharacters = 100) {
    const text = String(value ?? "").trim();
    const characters = Array.from(text);
    if (characters.length <= maxCharacters) return text;
    const prefix = characters.slice(0, maxCharacters).join("");
    const lastSpace = prefix.lastIndexOf(" ");
    const excerpt = lastSpace >= maxCharacters * 0.6 ? prefix.slice(0, lastSpace) : prefix;
    return `${excerpt.trimEnd()}…`;
  }

  function parsePokemonExpertAnswer(answer) {
    const knownLabels = new Map([
      ["Pokémon mostrado", "pokemon"],
      ["Nivel de evolución", "detail"],
      ["Método de evolución", "detail"],
      ["Evoluciona a", "evolution"],
      ["También puede evolucionar a", "evolution"],
    ]);
    return String(answer ?? "").split(/\r?\n/).map((line) => {
      const separator = line.indexOf(":");
      if (separator < 0) return { label: "", value: line, kind: "detail" };
      const label = line.slice(0, separator).trim();
      return { label, value: line.slice(separator + 1).trim(), kind: knownLabels.get(label) || "detail" };
    });
  }

  function formatCardDetails(card) {
    const difficulty = { easy: "Fácil", medium: "Media", hard: "Difícil" }[card.difficulty] || "Sin nivel";
    const rows = [];
    if (card.title) rows.push(["Título", card.title]);
    if (card.type === "audio") {
      rows.push(["Audio", card.audioFile || "Archivo pendiente"]);
      if (card.title) rows.push(["Título", card.title]);
      if (card.artist) rows.push(["Artista", card.artist]);
    } else if (card.prompt) rows.push([card.type === "text" ? "Enunciado" : "Pista pública", card.prompt]);
    if (card.answer) rows.push(["Respuesta", card.answer]);
    if (card.acceptedAnswers?.length) rows.push(["También acepta", card.acceptedAnswers.join(" · ")]);
    rows.push(["Dificultad", difficulty]);
    if (card.year !== null && card.year !== undefined) {
      rows.push(["Año", card.yearContext ? `${card.year} · ${card.yearContext}` : String(card.year)]);
    }
    if (card.id) rows.push(["ID", card.id]);
    return rows;
  }

  return { reconcileKeyedElements, formatCardDetails, parsePokemonExpertAnswer, compactTextPreview };
});
