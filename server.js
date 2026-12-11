const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { PUBLIC_DIR, loadContent, resolveVerseCard } = require("./lib/content");
const { isDeckPlayable } = require("./lib/game-rules");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_HOST_MODE = process.env.PUBLIC_HOST_MODE === "true";
const PERSIST_DECK_USAGE = process.env.PERSIST_DECK_USAGE !== "false";
const HOST_TOKEN = process.env.HOST_TOKEN || randomBytes(18).toString("hex");
const USAGE_FILE = PERSIST_DECK_USAGE
  ? path.resolve(process.env.DECK_USAGE_FILE || path.join(__dirname, "data", "deck-usage.json"))
  : null;
const ANSWER_REVEAL_MS = 800;
const PASS_REVEAL_MS = 1_500;
const MEDIA_ROUTE = /^\/media\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+(?:\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+)*\.(?:jpe?g|png|webp)$/i;
const content = loadContent();

for (const error of content.errors) console.error(`[contenido] ${error}`);

function hasHostAccess(req, url) {
  if (PUBLIC_HOST_MODE) return true;
  const provided = String(req.headers["x-host-token"] || url.searchParams.get("key") || "");
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(HOST_TOKEN);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

function readUsageStore() {
  if (!PERSIST_DECK_USAGE || !fs.existsSync(USAGE_FILE)) return new Map();
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(USAGE_FILE, "utf8"));
  } catch (error) {
    throw new Error(`No se puede leer ${USAGE_FILE}; no se reiniciará el historial de tarjetas: ${error.message}`);
  }
  if (parsed.schemaVersion !== 1 || !parsed.usedByCategory || typeof parsed.usedByCategory !== "object" || Array.isArray(parsed.usedByCategory)) {
    throw new Error(`Formato inválido en ${USAGE_FILE}; se detiene el servidor para evitar reiniciar el historial.`);
  }
  const used = new Map();
  for (const [categoryId, ids] of Object.entries(parsed.usedByCategory)) {
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
      throw new Error(`Historial inválido para ${categoryId} en ${USAGE_FILE}; no se reiniciará automáticamente.`);
    }
    used.set(categoryId, new Set(ids));
  }
  return used;
}

let usedCardIdsByCategory = readUsageStore();

function persistUsageStore() {
  if (!PERSIST_DECK_USAGE) return;
  const usedByCategory = Object.fromEntries(
    [...usedCardIdsByCategory.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([categoryId, ids]) => [categoryId, [...ids].sort()]),
  );
  const payload = JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(), usedByCategory }, null, 2);
  const temporaryPath = `${USAGE_FILE}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(USAGE_FILE), { recursive: true });
  try {
    fs.writeFileSync(temporaryPath, `${payload}\n`, "utf8");
    fs.renameSync(temporaryPath, USAGE_FILE);
  } catch (error) {
    try { fs.rmSync(temporaryPath, { force: true }); } catch {}
    throw error;
  }
}

function usedSetFor(categoryId) {
  if (!usedCardIdsByCategory.has(categoryId)) usedCardIdsByCategory.set(categoryId, new Set());
  return usedCardIdsByCategory.get(categoryId);
}

function cardsFor(categoryId) {
  return content.decksById.get(categoryId)?.cards || [];
}

function categorySummary(category) {
  const cards = cardsFor(category.id);
  const cardIds = new Set(cards.map((card) => card.id));
  const usedSet = usedSetFor(category.id);
  const usedCards = [...usedSet].filter((cardId) => cardIds.has(cardId)).length;
  const totalCards = cards.length;
  const availableCards = Math.max(0, totalCards - usedCards);
  const targetCards = category.targetCards ?? content.catalog.targetCards;
  const minimumNormalCards = category.minimumNormalCards ?? content.catalog.minimumNormalCards ?? 40;
  const invalid = content.invalidCategoryIds.has(category.id);
  const pilotOnly = Boolean(category.pilotOnly);
  const normalPlayable = isDeckPlayable(category, { availableCards, minimumNormalCards, invalid, mode: "normal" });
  const testPlayable = isDeckPlayable(category, { availableCards, minimumNormalCards, invalid, mode: "test" });
  let readiness = "planned";
  if (invalid) readiness = "invalid";
  else if (totalCards > 0 && availableCards === 0) readiness = "exhausted";
  else if (totalCards === 0) readiness = "planned";
  else if (pilotOnly || (availableCards < minimumNormalCards && category.pilotAllowed)) readiness = "pilot";
  else if (availableCards >= minimumNormalCards && totalCards >= targetCards) readiness = "ready";
  else if (availableCards >= minimumNormalCards) readiness = "partial";
  else readiness = "below-minimum";
  return {
    id: category.id,
    name: category.name,
    mode: category.mode,
    difficultyMode: category.difficultyMode,
    progressionStyle: category.progressionStyle || "gentle",
    supportsEra: Boolean(category.supportsEra),
    scope: category.scope || null,
    targetCards,
    minimumNormalCards,
    totalCards,
    usedCards,
    availableCards,
    readiness,
    pilotAllowed: Boolean(category.pilotAllowed),
    pilotOnly,
    normalPlayable,
    testPlayable,
  };
}

function allDeckSummaries() {
  return content.categories.map(categorySummary);
}

function selectAvailableCard(category) {
  const deck = content.decksById.get(category.id);
  if (!deck || content.invalidCategoryIds.has(category.id)) return null;
  const used = usedSetFor(category.id);
  let available = deck.cards.filter((card) => !used.has(card.id));
  if (!available.length) return null;

  if (category.difficultyMode === "gradual") {
    const levels = ["easy", "medium", "hard"];
    const levelIndex = new Map(levels.map((level, index) => [level, index]));
    const usedCount = deck.cards.filter((card) => used.has(card.id)).length;
    const progressBand = Math.min(levels.length - 1, Math.floor((usedCount / deck.cards.length) * levels.length));
    let eligible = available.filter((card) => levelIndex.get(card.difficulty) <= progressBand);
    if (!eligible.length) {
      const nextLevel = levels.find((level) => available.some((card) => card.difficulty === level));
      eligible = available.filter((card) => card.difficulty === nextLevel);
    }
    if (category.progressionStyle === "stepped") {
      const nextLevel = levels.find((level) => eligible.some((card) => card.difficulty === level));
      eligible = eligible.filter((card) => card.difficulty === nextLevel);
    } else {
      const weighted = [];
      for (const candidate of eligible) {
        const rank = levelIndex.get(candidate.difficulty) ?? levels.length - 1;
        for (let weight = 0; weight < levels.length - rank; weight++) weighted.push(candidate);
      }
      eligible = weighted;
    }
    available = eligible;
  }

  const card = available[Math.floor(Math.random() * available.length)];
  used.add(card.id);
  try {
    persistUsageStore();
  } catch (error) {
    used.delete(card.id);
    throw error;
  }
  return card;
}

function resolveCard(categoryId, cardId) {
  const card = cardsFor(categoryId).find((candidate) => candidate.id === cardId);
  if (!card) return null;
  if (card.sourceId) {
    const resolved = resolveVerseCard(card, content.sourcesById);
    return resolved ? { ...card, ...resolved } : null;
  }
  return { ...card, acceptedAnswers: Array.isArray(card.acceptedAnswers) ? card.acceptedAnswers : [] };
}

function createWaitingState(version = 0) {
  return {
    status: "waiting",
    version,
    categoryId: null,
    mode: null,
    gameId: null,
    currentCardId: null,
    durationSeconds: 40,
    players: [
      { name: "", remainingMs: 40_000 },
      { name: "", remainingMs: 40_000 },
    ],
    activePlayerIndex: 0,
    revealedAnswer: null,
    revealOutcome: null,
    revealUntil: null,
    advanceTurnAfterReveal: false,
    lastClockAt: null,
  };
}

let gameState = createWaitingState();

function visibleSeconds(remainingMs) {
  return Math.max(0, Math.ceil(remainingMs / 1_000));
}

function exhaustCurrentDeck() {
  gameState.status = "deck_exhausted";
  gameState.currentCardId = null;
  gameState.revealedAnswer = null;
  gameState.revealOutcome = null;
  gameState.revealUntil = null;
  gameState.advanceTurnAfterReveal = false;
  gameState.lastClockAt = null;
  gameState.version++;
}

function updateGame(now = Date.now()) {
  if (gameState.status !== "playing") return;

  if (gameState.revealUntil !== null) {
    const failedReveal = gameState.revealOutcome === "pass";
    if (failedReveal && gameState.lastClockAt !== null) {
      const player = gameState.players[gameState.activePlayerIndex];
      const previousSeconds = visibleSeconds(player.remainingMs);
      const elapsedMs = Math.max(0, now - gameState.lastClockAt);
      player.remainingMs = Math.max(0, player.remainingMs - elapsedMs);
      gameState.lastClockAt = now;
      const currentSeconds = visibleSeconds(player.remainingMs);
      if (player.remainingMs === 0) {
        gameState.status = "finished";
        gameState.revealedAnswer = null;
        gameState.revealOutcome = null;
        gameState.revealUntil = null;
        gameState.advanceTurnAfterReveal = false;
        gameState.lastClockAt = null;
        gameState.version++;
        return;
      }
      if (currentSeconds !== previousSeconds) gameState.version++;
    }

    if (now >= gameState.revealUntil) {
      let nextCard;
      try {
        nextCard = selectAvailableCard(content.categoriesById.get(gameState.categoryId));
      } catch (error) {
        console.error(`[mazo] No se pudo guardar el uso de una tarjeta: ${error.message}`);
        gameState.status = "storage_error";
        gameState.currentCardId = null;
        gameState.revealedAnswer = null;
        gameState.revealOutcome = null;
        gameState.revealUntil = null;
        gameState.advanceTurnAfterReveal = false;
        gameState.lastClockAt = null;
        gameState.version++;
        return;
      }
      if (!nextCard) {
        exhaustCurrentDeck();
        return;
      }
      const advanceTurn = gameState.advanceTurnAfterReveal;
      const revealOutcome = gameState.revealOutcome;
      gameState.revealedAnswer = null;
      gameState.revealOutcome = null;
      gameState.revealUntil = null;
      gameState.advanceTurnAfterReveal = false;
      if (advanceTurn) gameState.activePlayerIndex = 1 - gameState.activePlayerIndex;
      gameState.currentCardId = nextCard.id;
      if (revealOutcome !== "pass" || gameState.lastClockAt === null) gameState.lastClockAt = now;
      gameState.version++;
    }
    return;
  }

  if (gameState.lastClockAt === null) {
    gameState.lastClockAt = now;
    return;
  }

  const player = gameState.players[gameState.activePlayerIndex];
  const previousSeconds = visibleSeconds(player.remainingMs);
  const elapsedMs = Math.max(0, now - gameState.lastClockAt);
  player.remainingMs = Math.max(0, player.remainingMs - elapsedMs);
  gameState.lastClockAt = now;
  const currentSeconds = visibleSeconds(player.remainingMs);

  if (player.remainingMs === 0) {
    gameState.status = "finished";
    gameState.revealedAnswer = null;
    gameState.revealOutcome = null;
    gameState.revealUntil = null;
    gameState.advanceTurnAfterReveal = false;
    gameState.lastClockAt = null;
    gameState.version++;
  } else if (currentSeconds !== previousSeconds) {
    gameState.version++;
  }
}

function publicState() {
  updateGame();
  const category = gameState.categoryId ? content.categoriesById.get(gameState.categoryId) : null;
  const resolvedCard = gameState.currentCardId ? resolveCard(gameState.categoryId, gameState.currentCardId) : null;
  const phase = gameState.status === "playing"
    ? (gameState.revealUntil === null ? "turn" : "revealing")
    : gameState.status;
  const isImage = resolvedCard?.type === "image";
  const isText = resolvedCard?.type === "text";

  return {
    status: gameState.status,
    phase,
    version: gameState.version,
    categoryId: gameState.categoryId,
    category: category?.name || "",
    mode: gameState.mode,
    gameId: gameState.gameId,
    durationSeconds: gameState.durationSeconds,
    players: gameState.players.map((player) => ({
      name: player.name,
      remainingSeconds: visibleSeconds(player.remainingMs),
    })),
    activePlayerIndex: gameState.activePlayerIndex,
    cardType: resolvedCard?.type || null,
    prompt: isText ? resolvedCard.prompt : null,
    image: isImage ? { src: resolvedCard.image, alt: resolvedCard.alt || "Imagen de la tarjeta" } : null,
    // La respuesta solo se publica durante la breve fase posterior a Correcto.
    revealedAnswer: phase === "revealing" ? gameState.revealedAnswer : null,
    revealOutcome: phase === "revealing" ? gameState.revealOutcome : null,
  };
}

function privateHostState() {
  const state = publicState();
  const card = gameState.currentCardId ? resolveCard(gameState.categoryId, gameState.currentCardId) : null;
  return {
    ...state,
    correctAnswer: card?.answer || null,
    acceptedAnswers: Array.isArray(card?.acceptedAnswers) ? card.acceptedAnswers : [],
  };
}

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function serveFile(res, filename) {
  fs.stat(filename, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }

    const stream = fs.createReadStream(filename);
    stream.on("error", (streamError) => {
      console.error(`[archivo] No se pudo transmitir ${filename}: ${streamError.message}`);
      if (res.headersSent) {
        res.destroy(streamError);
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
    });
    res.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filename).toLowerCase()] || "application/octet-stream",
      "Content-Length": stats.size,
      "Cache-Control": "no-cache",
    });
    stream.pipe(res);
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10_000) {
        reject(new Error("La solicitud es demasiado grande."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("El formato de la solicitud no es válido."));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (req.method === "GET" && url.pathname === "/api/state") {
    sendJson(res, 200, publicState());
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/host/state") {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    sendJson(res, 200, privateHostState());
    return;
  }

  const hostDeckCardsMatch = url.pathname.match(/^\/api\/host\/decks\/([a-z0-9-]+)\/cards$/);
  if (req.method === "GET" && hostDeckCardsMatch) {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    const categoryId = hostDeckCardsMatch[1];
    const category = content.categoriesById.get(categoryId);
    const deck = content.decksById.get(categoryId);
    if (!category || !deck || content.invalidCategoryIds.has(categoryId)) {
      sendJson(res, 404, { error: "No se encontró un mazo válido para esta categoría." });
      return;
    }
    const used = usedSetFor(categoryId);
    const cards = deck.cards.map((storedCard) => {
      const card = resolveCard(categoryId, storedCard.id) || storedCard;
      return {
        id: card.id,
        type: card.type,
        image: card.image || null,
        alt: card.alt || null,
        prompt: card.prompt || null,
        answer: card.answer,
        acceptedAnswers: Array.isArray(card.acceptedAnswers) ? card.acceptedAnswers : [],
        difficulty: card.difficulty || null,
        year: card.year ?? null,
        yearContext: card.yearContext || null,
        status: used.has(card.id) ? "used" : "available",
      };
    });
    sendJson(res, 200, { category: categorySummary(category), cards });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/decks") {
    sendJson(res, 200, { targetCards: content.catalog.targetCards, categories: allDeckSummaries() });
    return;
  }

  const resetDeckMatch = url.pathname.match(/^\/api\/decks\/([a-z0-9-]+)\/reset$/);
  if (req.method === "POST" && resetDeckMatch) {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    if (gameState.status === "playing") {
      sendJson(res, 409, { error: "No se puede reiniciar un mazo durante una partida activa." });
      return;
    }

    const categoryId = resetDeckMatch[1];
    const category = content.categoriesById.get(categoryId);
    if (!category || !content.decksById.has(categoryId) || content.invalidCategoryIds.has(categoryId)) {
      sendJson(res, 404, { error: "No se encontró un mazo válido para reiniciar." });
      return;
    }

    try {
      const payload = await readJson(req);
      if (gameState.status === "playing") {
        sendJson(res, 409, { error: "La partida se activó; no se reinició el mazo." });
        return;
      }
      const summary = categorySummary(category);
      if (payload.confirmed !== true || payload.categoryId !== categoryId || payload.categoryName !== category.name || payload.usedCards !== summary.usedCards || payload.availableCards !== summary.availableCards || payload.totalCards !== summary.totalCards) {
        sendJson(res, 409, { error: "La confirmación no coincide con la categoría y el recuento actuales. Revisa los datos e inténtalo otra vez." });
        return;
      }
      if (summary.usedCards === 0) {
        sendJson(res, 409, { error: "Este mazo no tiene tarjetas usadas que reiniciar." });
        return;
      }

      const previousUsage = new Set(usedSetFor(categoryId));
      usedSetFor(categoryId).clear();
      try {
        persistUsageStore();
      } catch (error) {
        usedCardIdsByCategory.set(categoryId, previousUsage);
        throw error;
      }
      sendJson(res, 200, { reset: true, category: categorySummary(category) });
    } catch (error) {
      sendJson(res, 500, { error: error.message || "No se pudo guardar el reinicio del mazo." });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/start") {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado. Abre el enlace privado del anfitrión." });
      return;
    }
    if (gameState.status !== "waiting") {
      sendJson(res, 409, { error: "La partida actual todavía no está lista para iniciar otra." });
      return;
    }

    try {
      const payload = await readJson(req);
      const names = Array.isArray(payload.players)
        ? payload.players.map((name) => String(name || "").trim())
        : [];
      const categoryId = String(payload.category || "");
      const mode = String(payload.mode || "");
      const durationSeconds = Number(payload.durationSeconds);
      const category = content.categoriesById.get(categoryId);
      const summary = category ? categorySummary(category) : null;

      if (names.length !== 2 || names.some((name) => !name || name.length > 40)) {
        sendJson(res, 400, { error: "Escribe los nombres de los dos jugadores (máximo 40 caracteres)." });
        return;
      }
      if (!Number.isInteger(durationSeconds) || durationSeconds < 5 || durationSeconds > 600) {
        sendJson(res, 400, { error: "El tiempo debe ser un número entero entre 5 y 600 segundos." });
        return;
      }
      if (!["normal", "test"].includes(mode)) {
        sendJson(res, 400, { error: "Selecciona una partida normal o el modo de prueba del anfitrión." });
        return;
      }
      const modeAllowed = mode === "normal" ? summary?.normalPlayable : summary?.testPlayable;
      if (!category || !modeAllowed) {
        let reason;
        if (!summary) reason = "Esta categoría todavía no tiene un mazo disponible.";
        else if (summary.readiness === "invalid") reason = "El mazo tiene errores de validación y no se puede iniciar.";
        else if (mode === "normal" && summary.pilotOnly) {
          const missing = Math.max(0, summary.minimumNormalCards - summary.availableCards);
          reason = `Este mazo piloto tiene ${summary.availableCards} disponibles; faltan ${missing} para Normal. Selecciona Modo de prueba.`;
        } else if (mode === "normal") {
          const missing = Math.max(0, summary.minimumNormalCards - summary.availableCards);
          reason = `Quedan ${summary.availableCards} tarjetas disponibles; faltan ${missing} para el mínimo normal de ${summary.minimumNormalCards}.`;
        } else if (summary.readiness === "exhausted") reason = "El mazo está agotado. No se reinició automáticamente; usa Ver mazos para decidir qué hacer.";
        else reason = "Esta categoría no está habilitada para el modo de prueba del anfitrión.";
        sendJson(res, 409, { error: reason });
        return;
      }

      const firstCard = selectAvailableCard(category);
      if (!firstCard) {
        sendJson(res, 409, { error: "El mazo se agotó antes de iniciar. No se reinició automáticamente." });
        return;
      }
      const now = Date.now();
      gameState = {
        status: "playing",
        version: gameState.version + 1,
        categoryId,
        mode,
        gameId: randomBytes(12).toString("hex"),
        currentCardId: firstCard.id,
        durationSeconds,
        players: names.map((name) => ({ name, remainingMs: durationSeconds * 1_000 })),
        activePlayerIndex: 0,
        revealedAnswer: null,
        revealOutcome: null,
        revealUntil: null,
        advanceTurnAfterReveal: false,
        lastClockAt: now,
      };
      sendJson(res, 200, privateHostState());
    } catch (error) {
      sendJson(res, 500, { error: error.message || "No se pudo iniciar la partida." });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/new-game") {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    if (!["finished", "deck_exhausted", "storage_error"].includes(gameState.status)) {
      sendJson(res, 409, { error: "La partida actual todavía no ha terminado." });
      return;
    }

    gameState = createWaitingState(gameState.version + 1);
    // Preparar otra partida nunca reinicia las tarjetas usadas de ninguna categoría.
    sendJson(res, 200, publicState());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/action") {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    try {
      const payload = await readJson(req);
      const now = Date.now();
      updateGame(now);
      if (gameState.status !== "playing") {
        const message = gameState.status === "deck_exhausted"
          ? "El mazo se agotó. No se reinició automáticamente."
          : "El duelo ya terminó.";
        sendJson(res, 409, { error: message });
        return;
      }
      if (gameState.revealUntil !== null) {
        sendJson(res, 409, { error: "Espera a que termine de mostrarse la respuesta." });
        return;
      }
      if (payload.action === "pass") {
        const card = resolveCard(gameState.categoryId, gameState.currentCardId);
        if (!card) {
          sendJson(res, 500, { error: "No se pudo resolver la respuesta de esta tarjeta." });
          return;
        }
        gameState.revealedAnswer = card.answer;
        gameState.revealOutcome = "pass";
        gameState.revealUntil = now + PASS_REVEAL_MS;
        gameState.advanceTurnAfterReveal = false;
        gameState.lastClockAt = now;
        gameState.version++;
        sendJson(res, 200, privateHostState());
        return;
      }
      if (payload.action === "correct") {
        const card = resolveCard(gameState.categoryId, gameState.currentCardId);
        if (!card) {
          sendJson(res, 500, { error: "No se pudo resolver la respuesta de esta tarjeta." });
          return;
        }
        gameState.revealedAnswer = card.answer;
        gameState.revealOutcome = "correct";
        gameState.revealUntil = now + ANSWER_REVEAL_MS;
        gameState.advanceTurnAfterReveal = true;
        gameState.lastClockAt = null;
        gameState.version++;
        sendJson(res, 200, privateHostState());
        return;
      }
      sendJson(res, 400, { error: "Acción no reconocida." });
    } catch (error) {
      sendJson(res, 500, { error: error.message || "No se pudo procesar la acción." });
    }
    return;
  }

  if (req.method === "GET" && ["/", "/screen", "/principalscreen"].includes(url.pathname)) {
    serveFile(res, path.join(PUBLIC_DIR, "screen.html"));
    return;
  }
  if (req.method === "GET" && url.pathname === "/host") {
    if (!hasHostAccess(req, url)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Usa el enlace privado del anfitrión que aparece al iniciar el servidor.");
      return;
    }
    serveFile(res, path.join(PUBLIC_DIR, "host.html"));
    return;
  }
  if (req.method === "GET" && ["/styles.css", "/screen.js", "/host.js", "/admin-card-list.js", "/favicon.png"].includes(url.pathname)) {
    serveFile(res, path.join(PUBLIC_DIR, url.pathname.slice(1)));
    return;
  }
  if (req.method === "GET" && MEDIA_ROUTE.test(url.pathname)) {
    let mediaPath;
    try {
      mediaPath = url.pathname.slice("/media/".length).split("/").map((part) => decodeURIComponent(part));
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }
    if (mediaPath.some((part) => !part || part === "." || part === ".." || /[\\/\0]/.test(part))) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }
    const publicImagePath = path.resolve(PUBLIC_DIR, "media", ...mediaPath);
    const deckImagePath = mediaPath.length > 1
      ? path.resolve(__dirname, "content", "decks", ...mediaPath)
      : null;
    serveFile(res, deckImagePath && fs.existsSync(deckImagePath) ? deckImagePath : publicImagePath);
    return;
  }
  if (req.method === "GET" && (/^\/sounds\/(?:duel_song|correct_answer|end_round)\.mp3$/i.test(url.pathname) || url.pathname === "/sounds/wrong_answer.wav")) {
    serveFile(res, path.join(__dirname, "sounds", path.basename(url.pathname)));
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("No encontrado");
});

const ticker = setInterval(() => {
  try {
    updateGame();
  } catch (error) {
    console.error(`[partida] ${error.message}`);
  }
}, 100);
ticker.unref();

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", () => {
    const hostPath = PUBLIC_HOST_MODE ? "/host" : `/host?key=${HOST_TOKEN}`;
    console.log(`Pantalla pública: http://localhost:${PORT}/principalscreen`);
    console.log(`${PUBLIC_HOST_MODE ? "Panel público" : "Panel privado"} del anfitrión: http://localhost:${PORT}${hostPath}`);
    if (PERSIST_DECK_USAGE) console.log(`Registro persistente de tarjetas usadas: ${USAGE_FILE}`);
    else console.log("El uso de tarjetas solo se conserva en la memoria de esta instancia.");
    const lanAddresses = Object.values(os.networkInterfaces())
      .flat()
      .filter((entry) => entry && entry.family === "IPv4" && !entry.internal)
      .map((entry) => entry.address);
    for (const address of [...new Set(lanAddresses)]) {
      console.log(`En esta red — pantalla: http://${address}:${PORT}/principalscreen`);
      console.log(`En esta red — ${PUBLIC_HOST_MODE ? "panel público" : "panel privado"}: http://${address}:${PORT}${hostPath}`);
    }
  });
}

module.exports = server;
