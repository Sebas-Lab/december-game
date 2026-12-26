const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { CONTENT_DIR, PUBLIC_DIR, SOUNDS_DIR, loadContent, resolveVerseCard } = require("./lib/content");
const { cardsAtCurrentDifficulty, isDeckPlayable, shuffledCardsByDifficulty } = require("./lib/game-rules");
const { ArenaService } = require("./lib/arena");
const { DleService } = require("./lib/dle");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_HOST_MODE = process.env.PUBLIC_HOST_MODE === "true";
const PERSIST_DECK_USAGE = process.env.PERSIST_DECK_USAGE !== "false";
const HOST_TOKEN = process.env.HOST_TOKEN || randomBytes(18).toString("hex");
const USAGE_FILE = PERSIST_DECK_USAGE
  ? path.resolve(process.env.DECK_USAGE_FILE || path.join(__dirname, "data", "deck-usage.json"))
  : null;
const ANSWER_REVEAL_MS = Math.max(1, Number(process.env.ANSWER_REVEAL_MS) || 800);
const PASS_REVEAL_MS = 1_500;
const HYMNS_REVEAL_MS = Math.max(1, Number(process.env.HYMNS_REVEAL_MS) || 3_000);
const MIN_AUDIO_LISTEN_MS = 3_000;
const DEFAULT_MAX_ATTEMPTS = 2;
const DEFAULT_POINTS_TO_WIN = 7;
const GAME_MODES = new Set(["duel", "free-for-all", "attempts"]);
const SELECTABLE_SETUP_MODES = new Set([...GAME_MODES, "arena", "dle"]);
const COUNTDOWN_STEP_MS = Math.max(1, Number(process.env.COUNTDOWN_STEP_MS) || 1_000);
const configuredCountdownLeadIn = Number(process.env.COUNTDOWN_LEAD_IN_MS);
const COUNTDOWN_LEAD_IN_MS = Number.isFinite(configuredCountdownLeadIn) && configuredCountdownLeadIn >= 0 ? configuredCountdownLeadIn : 300;
const COUNTDOWN_DURATION_MS = COUNTDOWN_STEP_MS * 3;
const START_CUE_MS = Math.min(800, COUNTDOWN_STEP_MS);
const MEDIA_ROUTE = /^\/media\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+(?:\/(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+)*\.(?:jpe?g|png|webp)$/i;
const AUDIO_ROUTE = /^\/audio\/([a-z0-9]+(?:-[a-z0-9]+)*)\/track-(\d{3})\.(mp3|m4a)$/i;
const content = loadContent();
const arena = new ArenaService(content);
const dleData = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "dle", "datasets.json"), "utf8"));
const dle = new DleService(dleData);

for (const error of content.errors) console.error(`[contenido] ${error}`);

function numericInput(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) return Number(value);
  return Number.NaN;
}

function hasHostAccess(req, url) {
  if (PUBLIC_HOST_MODE) return true;
  const provided = String(req.headers["x-host-token"] || url.searchParams.get("key") || "");
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(HOST_TOKEN);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

function localInviteOrigin(req) {
  const forwarded = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const protocol = forwarded === "https" || req.socket.encrypted ? "https:" : "http:";
  const rawHost = String(req.headers.host || `localhost:${PORT}`);
  const requested = new URL(`${protocol}//${rawHost}`);
  const localNames = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);
  if (!localNames.has(requested.hostname.toLowerCase())) return requested.origin;
  const configured = String(process.env.ARENA_PUBLIC_HOST || "").trim();
  const lanHost = configured || Object.values(os.networkInterfaces()).flat().find((entry) => entry && entry.family === "IPv4" && !entry.internal)?.address;
  if (!lanHost) throw new Error("No se encontró una IP de red local para generar una invitación escaneable desde un celular.");
  const port = requested.port ? `:${requested.port}` : "";
  return `${protocol}//${lanHost}${port}`;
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
const shuffledCardOrderByCategory = new Map();
const previousShuffleOrderByCategory = new Map();
const preparedShuffleByCategory = new Set();

function prepareCategoryShuffle(category) {
  const deck = content.decksById.get(category.id);
  if (!deck) return;
  const used = usedSetFor(category.id);
  const available = deck.cards.filter((card) => !used.has(card.id));
  const previousOrder = previousShuffleOrderByCategory.get(category.id) || shuffledCardOrderByCategory.get(category.id) || [];
  const order = shuffledCardsByDifficulty(available, {
    difficultyMode: category.difficultyMode,
    progressionStyle: category.progressionStyle || "stepped",
    allowUnratedTail: Boolean(category.allowUnratedTail),
    shuffleFixed: Boolean(category.shuffleFixed),
    shuffleAllCards: Boolean(category.shuffleAllCards),
    previousOrder,
  }).map((card) => card.id);
  shuffledCardOrderByCategory.set(category.id, order);
  previousShuffleOrderByCategory.set(category.id, order);
  preparedShuffleByCategory.add(category.id);
}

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
  const activationPending = Boolean(category.activationPending);
  const freeForAllPlayable = !activationPending && category.gameMode === "free-for-all" && !invalid && totalCards >= targetCards && availableCards > 0;
  const normalPlayable = !activationPending && category.gameMode !== "free-for-all" && isDeckPlayable(category, { availableCards, minimumNormalCards, invalid, mode: "normal" });
  const testPlayable = !activationPending && category.gameMode !== "free-for-all" && isDeckPlayable(category, { availableCards, minimumNormalCards, invalid, mode: "test" });
  const availableForGameModes = !activationPending && !invalid && availableCards > 0
    && (totalCards >= targetCards || normalPlayable || testPlayable || freeForAllPlayable);
  let readiness = "planned";
  if (invalid) readiness = "invalid";
  else if (activationPending) readiness = "planned";
  else if (totalCards > 0 && availableCards === 0) readiness = "exhausted";
  else if (totalCards === 0) readiness = "planned";
  else if (freeForAllPlayable) readiness = "ready";
  else if (pilotOnly || (availableCards < minimumNormalCards && category.pilotAllowed)) readiness = "pilot";
  else if (availableCards >= minimumNormalCards && totalCards >= targetCards) readiness = "ready";
  else if (availableCards >= minimumNormalCards) readiness = "partial";
  else readiness = "below-minimum";
  return {
    id: category.id,
    name: category.name,
    mode: category.mode,
    gameMode: category.gameMode || null,
    legacyGameMode: category.gameMode || null,
    supportedGameModes: availableForGameModes ? [...GAME_MODES] : [],
    difficultyMode: category.difficultyMode,
    progressionStyle: category.progressionStyle || "stepped",
    shuffleFixed: Boolean(category.shuffleFixed),
    supportsEra: Boolean(category.supportsEra),
    scope: category.scope || null,
    section: category.section || null,
    targetCards,
    minimumNormalCards,
    totalCards,
    usedCards,
    availableCards,
    readiness,
    pilotAllowed: Boolean(category.pilotAllowed),
    pilotOnly,
    activationPending,
    normalPlayable,
    testPlayable,
    freeForAllPlayable,
    availableForGameModes,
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

  const usedCount = deck.cards.filter((card) => used.has(card.id)).length;
  available = cardsAtCurrentDifficulty(available, {
    totalCards: deck.cards.length,
    usedCount,
    difficultyMode: category.difficultyMode,
    progressionStyle: category.progressionStyle || "stepped",
    allowUnratedTail: Boolean(category.allowUnratedTail),
    shuffleAllCards: Boolean(category.shuffleAllCards),
  });

  const order = shuffledCardOrderByCategory.get(category.id);
  const eligibleIds = new Set(available.map((card) => card.id));
  let card = order?.length
    ? available.find((candidate) => candidate.id === order.find((cardId) => eligibleIds.has(cardId)))
    : null;
  if (!card) {
    const index = Math.floor(Math.random() * available.length);
    card = available[index];
  }
  used.add(card.id);
  try {
    persistUsageStore();
  } catch (error) {
    used.delete(card.id);
    throw error;
  }
  return card;
}

function selectNextFreeForAllCard(category) {
  if (!category || content.invalidCategoryIds.has(category.id)) return null;
  return selectAvailableCard(category);
}

function resolveCard(categoryId, cardId) {
  const card = cardsFor(categoryId).find((candidate) => candidate.id === cardId);
  if (!card) return null;
  if (card.sourceId) {
    const category = content.categoriesById.get(categoryId);
    const resolved = resolveVerseCard(card, content.sourcesById, { answerScope: category?.answerScope || null });
    return resolved ? { ...card, ...resolved } : null;
  }
  return { ...card, acceptedAnswers: Array.isArray(card.acceptedAnswers) ? card.acceptedAnswers : [] };
}

function publicAudioUrl(categoryId, card) {
  if (card?.type !== "audio") return null;
  const extension = path.extname(card.audioFile || "").toLowerCase();
  if (!['.mp3', '.m4a'].includes(extension)) return null;
  const trackIndex = cardsFor(categoryId).findIndex((candidate) => candidate.id === card.id);
  return trackIndex >= 0 ? `/audio/${categoryId}/track-${String(trackIndex + 1).padStart(3, "0")}${extension}` : null;
}

function createWaitingState(version = 0) {
  return {
    status: "waiting",
    version,
    categoryId: null,
    selectedGameMode: null,
    setupPreview: { players: ["Jugador 1", "Jugador 2"], maxAttempts: DEFAULT_MAX_ATTEMPTS, pointsToWin: DEFAULT_POINTS_TO_WIN },
    gameMode: null,
    legacyMode: null,
    maxAttempts: null,
    pointsToWin: null,
    winner: null,
    gameId: null,
    currentCardId: null,
    imageSequence: 0,
    imageLoadStatus: null,
    audioPlaySequence: 0,
    audioPlaybackStatus: null,
    audioPlaybackStartedAt: null,
    audioPlaybackEndedAt: null,
    audioPlaybackId: null,
    audioPlaybackClientId: null,
    audioPlaybackClientStartedAt: null,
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
const actionResponseCache = new Map();

function resetImageLoad(card) {
  gameState.imageSequence = (gameState.imageSequence || 0) + 1;
  gameState.imageLoadStatus = card?.type === "image" ? "pending" : null;
}

function resetAudioPlayback(card) {
  gameState.audioPlaybackStatus = card?.type === "audio" ? "pending" : null;
  gameState.audioPlaybackStartedAt = null;
  gameState.audioPlaybackEndedAt = null;
  gameState.audioPlaybackId = null;
  gameState.audioPlaybackClientId = null;
  gameState.audioPlaybackClientStartedAt = null;
}

function visibleSeconds(remainingMs) {
  return Math.max(0, Math.ceil(remainingMs / 1_000));
}

function exhaustCurrentDeck() {
  gameState.status = "deck_exhausted";
  gameState.currentCardId = null;
  resetImageLoad(null);
  gameState.revealedAnswer = null;
  gameState.revealOutcome = null;
  gameState.revealUntil = null;
  gameState.advanceTurnAfterReveal = false;
  gameState.lastClockAt = null;
  gameState.version++;
}

function updateGame(now = Date.now()) {
  if (gameState.status === "countdown") {
    if (now - gameState.countdownStartedAt >= COUNTDOWN_DURATION_MS) {
      gameState.status = "playing";
      gameState.countdownCueUntil = now + START_CUE_MS;
      const firstCard = resolveCard(gameState.categoryId, gameState.currentCardId);
      gameState.lastClockAt = gameState.gameMode === "duel" && ["audio", "image"].includes(firstCard?.type) ? null : now;
      gameState.version++;
    }
    return;
  }
  if (gameState.status !== "playing") return;

  if (gameState.gameMode === "free-for-all") {
    if (gameState.revealUntil !== null && now >= gameState.revealUntil) {
      let nextCard;
      try {
        nextCard = selectNextFreeForAllCard(content.categoriesById.get(gameState.categoryId), gameState.currentCardId);
      } catch (error) {
        console.error(`[mazo] No se pudo guardar el uso de una tarjeta: ${error.message}`);
        gameState.status = "storage_error";
        gameState.currentCardId = null;
        gameState.revealedAnswer = null;
        gameState.revealOutcome = null;
        gameState.revealUntil = null;
        gameState.lastClockAt = null;
        gameState.version++;
        return;
      }
      if (!nextCard) {
        exhaustCurrentDeck();
        return;
      }
      gameState.currentCardId = nextCard.id;
      resetImageLoad(nextCard);
      gameState.audioPlaySequence++;
      resetAudioPlayback(nextCard);
      gameState.revealedAnswer = null;
      gameState.revealOutcome = null;
      gameState.revealUntil = null;
      gameState.advanceTurnAfterReveal = false;
      gameState.version++;
    }
    return;
  }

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
        gameState.winner = gameState.players[1 - gameState.activePlayerIndex]?.name || null;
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
      if (gameState.gameMode === "attempts" && gameState.winner) {
        gameState.status = "finished";
        gameState.currentCardId = null;
        gameState.revealedAnswer = null;
        gameState.revealOutcome = null;
        gameState.revealUntil = null;
        gameState.advanceTurnAfterReveal = false;
        gameState.lastClockAt = null;
        gameState.version++;
        return;
      }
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
      if (advanceTurn) {
        gameState.activePlayerIndex = 1 - gameState.activePlayerIndex;
        if (gameState.gameMode === "attempts") {
          gameState.players[gameState.activePlayerIndex].attemptsRemaining = gameState.maxAttempts;
        }
      }
      gameState.currentCardId = nextCard.id;
      resetImageLoad(nextCard);
      if (nextCard.type === "audio") gameState.audioPlaySequence++;
      resetAudioPlayback(nextCard);
      gameState.lastClockAt = gameState.gameMode === "duel" && !["audio", "image"].includes(nextCard.type)
        ? (revealOutcome !== "pass" || gameState.lastClockAt === null ? now : gameState.lastClockAt)
        : null;
      gameState.version++;
    }
    return;
  }

  if (gameState.gameMode === "duel" && resolveCard(gameState.categoryId, gameState.currentCardId)?.type === "audio") {
    if (gameState.audioPlaybackStatus === "ended"
      && gameState.audioPlaybackStartedAt !== null
      && now - gameState.audioPlaybackStartedAt >= MIN_AUDIO_LISTEN_MS) {
      gameState.audioPlaybackStatus = "complete";
      gameState.lastClockAt = now;
      gameState.version++;
    }
    if (gameState.audioPlaybackStatus !== "complete") return;
  }

  if (gameState.gameMode !== "duel") return;
  const currentCard = resolveCard(gameState.categoryId, gameState.currentCardId);
  if (currentCard?.type === "image" && gameState.imageLoadStatus !== "ready") return;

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
    gameState.winner = gameState.players[1 - gameState.activePlayerIndex]?.name || null;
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
  const now = Date.now();
  const canShowCard = gameState.status === "playing";
  const resolvedCard = canShowCard && gameState.currentCardId ? resolveCard(gameState.categoryId, gameState.currentCardId) : null;
  const audioListening = gameState.gameMode === "duel" && resolvedCard?.type === "audio"
    && gameState.audioPlaybackStatus !== "complete";
  const phase = gameState.status === "playing"
    ? (gameState.revealUntil !== null ? "revealing" : audioListening ? "listening" : "turn")
    : gameState.status;
  const countdownValue = gameState.status === "countdown"
    ? now < gameState.countdownStartedAt ? null : String(Math.max(1, 3 - Math.floor((now - gameState.countdownStartedAt) / COUNTDOWN_STEP_MS)))
    : gameState.status === "playing" && gameState.countdownCueUntil > now ? "¡YA!" : null;
  const isImage = resolvedCard?.type === "image";
  const isText = resolvedCard?.type === "text";
  const audioUrl = publicAudioUrl(gameState.categoryId, resolvedCard);

  return {
    status: gameState.status,
    phase,
    version: gameState.version,
    categoryId: gameState.categoryId,
    category: category?.name || "",
    selectedGameMode: gameState.status === "waiting" ? gameState.selectedGameMode : gameState.gameMode,
    setupPreview: gameState.status === "waiting" && gameState.selectedGameMode !== "dle"
      ? { ...gameState.setupPreview, players: [...gameState.setupPreview.players] }
      : null,
    gameMode: gameState.gameMode,
    mode: gameState.legacyMode,
    maxAttempts: gameState.maxAttempts,
    pointsToWin: gameState.pointsToWin,
    winner: gameState.winner,
    gameId: gameState.gameId,
    countdownStartedAt: gameState.countdownStartedAt || null,
    countdownValue,
    durationSeconds: gameState.durationSeconds,
    players: gameState.players.map((player) => ({
      name: player.name,
      remainingSeconds: Number.isFinite(player.remainingMs) ? visibleSeconds(player.remainingMs) : null,
      score: gameState.gameMode === "attempts" ? player.score : null,
      attemptsRemaining: gameState.gameMode === "attempts" ? player.attemptsRemaining : null,
    })),
    activePlayerIndex: gameState.activePlayerIndex,
    cardType: resolvedCard?.type || null,
    audioUrl,
    audioPlaySequence: audioUrl ? gameState.audioPlaySequence : null,
    audioPlaybackStatus: audioUrl ? gameState.audioPlaybackStatus : null,
    imageSequence: isImage ? gameState.imageSequence : null,
    imageLoadStatus: isImage ? gameState.imageLoadStatus : null,
    prompt: isText || category?.imagePromptPublic ? resolvedCard?.prompt || null : null,
    image: isImage ? { src: resolvedCard.image, alt: resolvedCard.alt || "Imagen de la tarjeta" } : null,
    // La respuesta solo se publica durante la breve fase posterior a una resolución.
    revealedAnswer: phase === "revealing" ? gameState.revealedAnswer : null,
    revealOutcome: phase === "revealing" ? gameState.revealOutcome : null,
    arena: arena.publicSnapshot(),
    dle: dle.snapshot(),
  };
}

function privateHostState() {
  const state = publicState();
  const card = gameState.currentCardId ? resolveCard(gameState.categoryId, gameState.currentCardId) : null;
  const category = gameState.categoryId ? content.categoriesById.get(gameState.categoryId) : null;
  const deckProgress = category ? categorySummary(category) : { usedCards: 0, totalCards: 0 };
  return {
    ...state,
    cardsUsed: deckProgress.usedCards,
    totalCards: deckProgress.totalCards,
    correctAnswer: card?.answer || null,
    audioTitle: card?.type === "audio" ? card.title || null : null,
    audioArtist: card?.type === "audio" ? card.artist || null : null,
    acceptedAnswers: Array.isArray(card?.acceptedAnswers) ? card.acceptedAnswers : [],
    answerReference: card?.reference || null,
    hymnContinuation: gameState.categoryId === "himnos-coros-estrofa" ? card?.answer || null : null,
    hymnTitle: gameState.categoryId === "himnos-coros-estrofa" ? card?.title || null : null,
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
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function serveFile(res, filename, req = null) {
  fs.stat(filename, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }

    const rangeHeader = req?.headers?.range;
    let start = 0;
    let end = stats.size - 1;
    let status = 200;
    const headers = {
      "Content-Type": mimeTypes[path.extname(filename).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
    };
    if (req) headers["Accept-Ranges"] = "bytes";
    if (rangeHeader) {
      const range = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!range || (!range[1] && !range[2])) {
        res.writeHead(416, { ...headers, "Content-Range": `bytes */${stats.size}` });
        res.end();
        return;
      }
      if (!range[1]) {
        const suffixLength = Number(range[2]);
        if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0 || stats.size === 0) {
          res.writeHead(416, { ...headers, "Content-Range": `bytes */${stats.size}` });
          res.end();
          return;
        }
        start = Math.max(0, stats.size - suffixLength);
      } else {
        start = Number(range[1]);
        end = range[2] ? Number(range[2]) : stats.size - 1;
      }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || start >= stats.size) {
        res.writeHead(416, { ...headers, "Content-Range": `bytes */${stats.size}` });
        res.end();
        return;
      }
      end = Math.min(end, stats.size - 1);
      status = 206;
      headers["Content-Range"] = `bytes ${start}-${end}/${stats.size}`;
    }
    headers["Content-Length"] = end - start + 1;

    const stream = fs.createReadStream(filename, { start, end });
    stream.on("error", (streamError) => {
      console.error(`[archivo] No se pudo transmitir ${filename}: ${streamError.message}`);
      if (res.headersSent) {
        res.destroy(streamError);
        return;
      }
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
    });
    res.writeHead(status, headers);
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

  if (req.method === "GET" && url.pathname === "/api/arena/decks") {
    sendJson(res, 200, { categories: arena.listDecks() });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/arena/create") {
    if (!hasHostAccess(req, url)) { sendJson(res, 403, { error: "Crea la sala desde el panel privado del anfitrión." }); return; }
    try {
      const payload = await readJson(req);
      sendJson(res, 200, arena.create({ ...payload, inviteOrigin: localInviteOrigin(req) }));
    } catch (error) { sendJson(res, error.status || 400, { error: error.message }); }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/arena/join") {
    try { sendJson(res, 200, arena.join(await readJson(req))); }
    catch (error) { sendJson(res, error.status || 400, { error: error.message }); }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/arena/state") {
    try {
      sendJson(res, 200, arena.state({ code: url.searchParams.get("code"), role: url.searchParams.get("role"), token: String(req.headers["x-arena-token"] || "") }));
    } catch (error) { sendJson(res, error.status || 400, { error: error.message }); }
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/arena/action") {
    try {
      const payload = await readJson(req);
      sendJson(res, 200, arena.action({ code: payload.code, token: String(req.headers["x-arena-token"] || ""), payload }));
    } catch (error) { sendJson(res, error.status || 400, { error: error.message }); }
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/dle/catalog") {
    sendJson(res, 200, { games: dle.catalog() });
    return;
  }
  if (req.method === "POST" && ["/api/dle/select", "/api/dle/start", "/api/dle/guess", "/api/dle/reveal", "/api/dle/reset"].includes(url.pathname)) {
    if (!hasHostAccess(req, url)) { sendJson(res, 403, { error: "Acceso al panel no autorizado." }); return; }
    if (gameState.status !== "waiting") { sendJson(res, 409, { error: "No se puede controlar DLE con otra partida activa." }); return; }
    try {
      const payload = await readJson(req);
      let result;
      if (url.pathname === "/api/dle/select") {
        result = dle.select(payload.gameId);
        gameState.selectedGameMode = "dle";
        gameState.version++;
      } else if (url.pathname === "/api/dle/start") {
        if (gameState.selectedGameMode !== "dle") throw Object.assign(new Error("Selecciona DLE en el panel del host antes de iniciar."), { status: 409 });
        result = dle.start();
      } else if (url.pathname === "/api/dle/guess") {
        if (gameState.selectedGameMode !== "dle") throw Object.assign(new Error("Selecciona DLE en el panel del host antes de enviar un intento."), { status: 409 });
        result = dle.submitGuess(payload.guess);
      } else if (url.pathname === "/api/dle/reveal") result = dle.reveal();
      else result = dle.reset();
      sendJson(res, 200, result);
    } catch (error) { sendJson(res, error.status || 400, { error: error.message }); }
    return;
  }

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

  if (req.method === "POST" && url.pathname === "/api/setup-mode") {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    if (gameState.status !== "waiting") {
      sendJson(res, 409, { error: "No se puede cambiar el modo con una partida activa." });
      return;
    }
    try {
      const payload = await readJson(req);
      const selectedMode = payload.gameMode;
      if (selectedMode !== null && (typeof selectedMode !== "string" || !SELECTABLE_SETUP_MODES.has(selectedMode))) {
        sendJson(res, 400, { error: "Selecciona 1 vs 1, Batalla por equipos, Por intentos, Arena o DLE." });
        return;
      }
      const preview = payload.setupPreview && typeof payload.setupPreview === "object" ? payload.setupPreview : {};
      const players = Array.isArray(preview.players)
        ? preview.players.slice(0, 2).map((name, index) => String(name ?? "").trim().slice(0, 40) || `Jugador ${index + 1}`)
        : gameState.setupPreview.players;
      const maxAttempts = numericInput(preview.maxAttempts);
      const pointsToWin = numericInput(preview.pointsToWin);
      gameState.setupPreview = {
        players: selectedMode === "dle" ? [] : players,
        maxAttempts: Number.isInteger(maxAttempts) && maxAttempts >= 1 && maxAttempts <= 100 ? maxAttempts : gameState.setupPreview.maxAttempts,
        pointsToWin: Number.isInteger(pointsToWin) && pointsToWin >= 1 && pointsToWin <= 10_000 ? pointsToWin : gameState.setupPreview.pointsToWin,
      };
      if (gameState.selectedGameMode !== selectedMode || selectedMode !== "dle") dle.clear();
      if (gameState.selectedGameMode !== selectedMode) {
        gameState.selectedGameMode = selectedMode;
        gameState.version++;
      }
      sendJson(res, 200, publicState());
    } catch (error) {
      sendJson(res, 400, { error: error.message || "No se pudo actualizar el modo de juego." });
    }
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
        audioFile: card.audioFile || null,
        title: card.title || null,
        artist: card.artist || null,
        metadataNeedsReview: Boolean(card.metadataNeedsReview),
        answer: card.answer,
        acceptedAnswers: Array.isArray(card.acceptedAnswers) ? card.acceptedAnswers : [],
        reference: card.reference || null,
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
    if (["playing", "countdown"].includes(gameState.status)) {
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
      if (["playing", "countdown"].includes(gameState.status)) {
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
      prepareCategoryShuffle(category);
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
      const hasExplicitGameMode = Object.hasOwn(payload, "gameMode");
      let gameMode;
      let legacyMode;
      if (hasExplicitGameMode) {
        if (typeof payload.gameMode !== "string" || !GAME_MODES.has(payload.gameMode)) {
          sendJson(res, 400, { error: "Selecciona gameMode: duel, free-for-all o attempts." });
          return;
        }
        gameMode = payload.gameMode;
        legacyMode = gameMode === "duel" ? "normal" : gameMode;
      } else {
        legacyMode = String(payload.mode || "");
        if (!["normal", "test", "free-for-all"].includes(legacyMode)) {
          sendJson(res, 400, { error: "Indica gameMode o un modo de inicio compatible: normal, test o free-for-all." });
          return;
        }
        gameMode = legacyMode === "free-for-all" ? "free-for-all" : "duel";
      }

      const durationSeconds = numericInput(payload.durationSeconds);
      const maxAttempts = gameMode === "attempts"
        ? (payload.maxAttempts === undefined ? DEFAULT_MAX_ATTEMPTS : numericInput(payload.maxAttempts))
        : null;
      const pointsToWin = gameMode === "attempts"
        ? (payload.pointsToWin === undefined ? DEFAULT_POINTS_TO_WIN : numericInput(payload.pointsToWin))
        : null;
      const category = content.categoriesById.get(categoryId);
      const summary = category ? categorySummary(category) : null;
      const hasTwoPlayers = gameMode !== "free-for-all";

      if (hasTwoPlayers && (names.length !== 2 || names.some((name) => !name || name.length > 40))) {
        sendJson(res, 400, { error: "Escribe los nombres de los dos jugadores (máximo 40 caracteres)." });
        return;
      }
      if (gameMode === "duel" && (!Number.isInteger(durationSeconds) || durationSeconds < 5 || durationSeconds > 600)) {
        sendJson(res, 400, { error: "El tiempo debe ser un número entero entre 5 y 600 segundos." });
        return;
      }
      if (gameMode === "attempts" && (!Number.isInteger(maxAttempts) || maxAttempts < 1)) {
        sendJson(res, 400, { error: "Los intentos máximos deben ser un entero positivo." });
        return;
      }
      if (gameMode === "attempts" && (!Number.isInteger(pointsToWin) || pointsToWin < 1)) {
        sendJson(res, 400, { error: "Los puntos para ganar deben ser un entero positivo." });
        return;
      }

      const legacyPlayable = legacyMode === "free-for-all"
        ? summary?.gameMode === "free-for-all" && summary?.freeForAllPlayable
        : legacyMode === "normal" ? summary?.normalPlayable : summary?.testPlayable;
      const modeAllowed = hasExplicitGameMode ? summary?.availableForGameModes : legacyPlayable;
      if (!category || !modeAllowed) {
        let reason;
        if (!summary) reason = "Esta categoría todavía no tiene un mazo disponible.";
        else if (summary.readiness === "invalid") reason = "El mazo tiene errores de validación y no se puede iniciar.";
        else if (summary.activationPending) reason = "Esta categoría está pendiente de activar su modo compatible.";
        else if (!hasExplicitGameMode && legacyMode === "free-for-all" && summary.gameMode !== "free-for-all") reason = "Esta categoría no admite Batalla por equipos en el modo de compatibilidad.";
        else if (!hasExplicitGameMode && legacyMode !== "free-for-all" && summary.gameMode === "free-for-all") reason = "Esta categoría debe iniciarse con gameMode explícito o en Batalla por equipos.";
        else if (summary.readiness === "exhausted") reason = "El mazo está agotado. No se reinició automáticamente; usa Ver mazos para decidir qué hacer.";
        else if (!hasExplicitGameMode && legacyMode === "normal" && summary.pilotOnly) {
          const missing = Math.max(0, summary.minimumNormalCards - summary.availableCards);
          reason = `Este mazo piloto tiene ${summary.availableCards} disponibles; faltan ${missing} para Normal. Selecciona Modo de prueba.`;
        } else if (!hasExplicitGameMode && legacyMode === "normal") {
          const missing = Math.max(0, summary.minimumNormalCards - summary.availableCards);
          reason = `Quedan ${summary.availableCards} tarjetas disponibles; faltan ${missing} para el mínimo normal de ${summary.minimumNormalCards}.`;
        } else reason = "Esta categoría todavía no tiene tarjetas disponibles para iniciar.";
        sendJson(res, 409, { error: reason });
        return;
      }

      if (!preparedShuffleByCategory.has(categoryId)) prepareCategoryShuffle(category);
      const firstCard = selectAvailableCard(category);
      if (!firstCard) {
        sendJson(res, 409, { error: "El mazo se agotó antes de iniciar. No se reinició automáticamente." });
        return;
      }
      preparedShuffleByCategory.delete(categoryId);
      const now = Date.now();
      dle.clear();
      gameState = {
        status: "countdown",
        version: gameState.version + 1,
        categoryId,
        gameMode,
        legacyMode,
        maxAttempts,
        pointsToWin,
        winner: null,
        gameId: randomBytes(12).toString("hex"),
        currentCardId: firstCard.id,
        imageSequence: firstCard.type === "image" ? 1 : 0,
        imageLoadStatus: firstCard.type === "image" ? "pending" : null,
        audioPlaySequence: firstCard.type === "audio" ? 1 : 0,
        audioPlaybackStatus: firstCard.type === "audio" ? "pending" : null,
        audioPlaybackStartedAt: null,
        audioPlaybackEndedAt: null,
        audioPlaybackId: null,
        audioPlaybackClientId: null,
        audioPlaybackClientStartedAt: null,
        countdownStartedAt: now + COUNTDOWN_LEAD_IN_MS,
        countdownCueUntil: null,
        durationSeconds: gameMode === "duel" ? durationSeconds : 0,
        players: gameMode === "free-for-all" ? [] : names.map((name) => ({
          name,
          remainingMs: gameMode === "duel" ? durationSeconds * 1_000 : null,
          score: 0,
          attemptsRemaining: gameMode === "attempts" ? maxAttempts : null,
        })),
        activePlayerIndex: 0,
        revealedAnswer: null,
        revealOutcome: null,
        revealUntil: null,
        advanceTurnAfterReveal: false,
        lastClockAt: null,
      };
      actionResponseCache.clear();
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
    dle.clear();
    actionResponseCache.clear();
    // Preparar otra partida nunca reinicia las tarjetas usadas de ninguna categoría.
    sendJson(res, 200, publicState());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/audio-playback") {
    try {
      const payload = await readJson(req);
      if (!GAME_MODES.has(gameState.gameMode) || typeof payload.gameId !== "string"
        || !Number.isInteger(payload.sequence) || typeof payload.clientId !== "string" || !payload.clientId
        || typeof payload.playbackId !== "string" || !payload.playbackId
        || !Number.isSafeInteger(payload.playbackStartedAt) || payload.playbackStartedAt < 1
        || !["started", "ended", "error"].includes(payload.event)) {
        sendJson(res, 400, { accepted: false, error: "Evento de reproducción inválido." });
        return;
      }

      const now = Date.now();
      updateGame(now);
      const card = resolveCard(gameState.categoryId, gameState.currentCardId);
      const matchesCurrentPlayback = gameState.status === "playing"
        && gameState.revealUntil === null
        && payload.gameId === gameState.gameId
        && payload.sequence === gameState.audioPlaySequence
        && card?.type === "audio";
      if (!matchesCurrentPlayback) {
        sendJson(res, 409, { accepted: false, error: "La reproducción ya no corresponde a la tarjeta actual." });
        return;
      }

      let accepted = true;
      if (payload.event === "started") {
        const sameScreen = gameState.audioPlaybackClientId === payload.clientId;
        const isNewPlayback = gameState.audioPlaybackId !== payload.playbackId
          || gameState.audioPlaybackClientStartedAt !== payload.playbackStartedAt;
        const staleStart = sameScreen && Number.isSafeInteger(gameState.audioPlaybackClientStartedAt)
          && payload.playbackStartedAt < gameState.audioPlaybackClientStartedAt;
        if (gameState.audioPlaybackStatus === "complete" || staleStart) {
          accepted = false;
        } else if (gameState.audioPlaybackStatus === "playing" && !sameScreen) {
          // Solo una pestaña pública controla la escucha de este audio a la vez.
          accepted = false;
        } else if (gameState.audioPlaybackStatus === "playing" && !isNewPlayback) {
          // El mismo play() puede confirmarse más de una vez sin reiniciar la escucha.
        } else if (gameState.audioPlaybackStatus === "pending" || gameState.audioPlaybackStatus === "error"
          || sameScreen && isNewPlayback) {
          gameState.audioPlaybackStatus = "playing";
          gameState.audioPlaybackStartedAt = now;
          gameState.audioPlaybackEndedAt = null;
          gameState.audioPlaybackId = payload.playbackId;
          gameState.audioPlaybackClientId = payload.clientId;
          gameState.audioPlaybackClientStartedAt = payload.playbackStartedAt;
          gameState.lastClockAt = null;
          gameState.version++;
        } else {
          accepted = false;
        }
      } else if (payload.event === "ended") {
        const ownsPlayback = gameState.audioPlaybackClientId === payload.clientId
          && gameState.audioPlaybackId === payload.playbackId
          && gameState.audioPlaybackClientStartedAt === payload.playbackStartedAt;
        if (gameState.audioPlaybackStatus === "playing" && ownsPlayback) {
          gameState.audioPlaybackStatus = gameState.gameMode === "duel" ? "ended" : "complete";
          gameState.audioPlaybackEndedAt = now;
          gameState.version++;
        } else if (!((gameState.audioPlaybackStatus === "ended" || gameState.audioPlaybackStatus === "complete") && ownsPlayback)) {
          accepted = false;
        }
      } else {
        const ownsPlayback = gameState.audioPlaybackClientId === payload.clientId
          && gameState.audioPlaybackId === payload.playbackId
          && gameState.audioPlaybackClientStartedAt === payload.playbackStartedAt;
        if (gameState.audioPlaybackStatus === "pending") {
          gameState.audioPlaybackStatus = "error";
          gameState.audioPlaybackStartedAt = null;
          gameState.audioPlaybackEndedAt = null;
          gameState.audioPlaybackId = payload.playbackId;
          gameState.audioPlaybackClientId = payload.clientId;
          gameState.audioPlaybackClientStartedAt = payload.playbackStartedAt;
          gameState.lastClockAt = null;
          gameState.version++;
        } else if (gameState.audioPlaybackStatus === "error" && ownsPlayback) {
          // Repetir el mismo aviso de error no crea nuevas transiciones.
        } else if (gameState.audioPlaybackStatus === "playing" && ownsPlayback) {
          gameState.audioPlaybackStatus = "error";
          gameState.audioPlaybackEndedAt = null;
          gameState.lastClockAt = null;
          gameState.version++;
        } else if (gameState.audioPlaybackStatus !== "error" || !ownsPlayback) {
          accepted = false;
        }
      }

      sendJson(res, 200, {
        accepted,
        gameId: gameState.gameId,
        sequence: gameState.audioPlaySequence,
        audioPlaybackStatus: gameState.audioPlaybackStatus,
        state: publicState(),
      });
    } catch (error) {
      sendJson(res, 500, { accepted: false, error: error.message || "No se pudo sincronizar la reproducción." });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/image-display") {
    try {
      const payload = await readJson(req);
      if (typeof payload.gameId !== "string" || !Number.isSafeInteger(payload.sequence) || payload.sequence < 1
        || typeof payload.clientId !== "string" || !payload.clientId
        || !["loading", "loaded", "error"].includes(payload.event)) {
        sendJson(res, 400, { accepted: false, error: "Evento de imagen inválido." });
        return;
      }

      const now = Date.now();
      updateGame(now);
      const card = resolveCard(gameState.categoryId, gameState.currentCardId);
      if (gameState.status !== "playing" || payload.gameId !== gameState.gameId
        || payload.sequence !== gameState.imageSequence || card?.type !== "image") {
        sendJson(res, 409, { accepted: false, error: "La imagen ya no corresponde a la tarjeta actual." });
        return;
      }

      let accepted = true;
      if (payload.event === "loading") {
        if (gameState.imageLoadStatus !== "pending") {
          gameState.imageLoadStatus = "pending";
          if (gameState.gameMode === "duel") gameState.lastClockAt = null;
          gameState.version++;
        }
      } else if (payload.event === "loaded") {
        if (gameState.imageLoadStatus !== "ready") {
          gameState.imageLoadStatus = "ready";
          if (gameState.gameMode === "duel" && gameState.revealUntil === null) gameState.lastClockAt = now;
          gameState.version++;
        }
      } else if (gameState.imageLoadStatus !== "error") {
        gameState.imageLoadStatus = "error";
        if (gameState.gameMode === "duel") gameState.lastClockAt = null;
        gameState.version++;
      }

      sendJson(res, 200, {
        accepted,
        gameId: gameState.gameId,
        sequence: gameState.imageSequence,
        imageLoadStatus: gameState.imageLoadStatus,
        state: publicState(),
      });
    } catch (error) {
      sendJson(res, 500, { accepted: false, error: error.message || "No se pudo sincronizar la imagen." });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/action") {
    if (!hasHostAccess(req, url)) {
      sendJson(res, 403, { error: "Acceso al panel no autorizado." });
      return;
    }
    try {
      const payload = await readJson(req);
      const actionId = payload.actionId;
      if (actionId !== undefined && (typeof actionId !== "string" || !actionId || actionId.length > 128)) {
        sendJson(res, 400, { error: "actionId debe ser un identificador de texto de hasta 128 caracteres." });
        return;
      }
      const needsActionId = (gameState.gameMode === "attempts" && ["wrong", "incorrect", "pass"].includes(payload.action))
        || (gameState.gameMode === "free-for-all" && payload.action === "pass");
      if (needsActionId && !actionId) {
        sendJson(res, 400, { error: "Esta acción requiere actionId para evitar aplicar un reintento dos veces." });
        return;
      }
      if (actionId && actionResponseCache.has(actionId)) {
        sendJson(res, 200, actionResponseCache.get(actionId));
        return;
      }
      const reply = (status, body) => {
        if (status === 200 && actionId) {
          if (actionResponseCache.size >= 256) actionResponseCache.delete(actionResponseCache.keys().next().value);
          actionResponseCache.set(actionId, body);
        }
        sendJson(res, status, body);
      };
      const now = Date.now();
      updateGame(now);
      if (payload.action === "end-game" && ["playing", "countdown"].includes(gameState.status)) {
        gameState.status = "finished";
        gameState.currentCardId = null;
        gameState.winner = null;
        resetImageLoad(null);
        resetAudioPlayback(null);
        gameState.revealedAnswer = null;
        gameState.revealOutcome = null;
        gameState.revealUntil = null;
        gameState.advanceTurnAfterReveal = false;
        gameState.lastClockAt = null;
        gameState.version++;
        reply(200, privateHostState());
        return;
      }
      if (gameState.status !== "playing") {
        const message = gameState.status === "deck_exhausted"
          ? "El mazo se agotó. No se reinició automáticamente."
          : "La partida ya terminó.";
        reply(409, { error: message });
        return;
      }
      if (gameState.revealUntil !== null) {
        reply(409, { error: "Espera a que termine de mostrarse la respuesta." });
        return;
      }
      if (payload.action === "pass" && gameState.gameMode === "attempts") {
        reply(409, { error: "En Por intentos no se puede pasar; acierta o agota los intentos para cambiar de turno." });
        return;
      }
      if (payload.action === "repeat-audio") {
        if (!publicAudioUrl(gameState.categoryId, resolveCard(gameState.categoryId, gameState.currentCardId))) {
          reply(409, { error: "Solo se puede repetir el audio de una tarjeta activa." });
          return;
        }
        gameState.audioPlaySequence++;
        resetAudioPlayback(resolveCard(gameState.categoryId, gameState.currentCardId));
        if (gameState.gameMode === "duel") gameState.lastClockAt = null;
        gameState.version++;
        reply(200, privateHostState());
        return;
      }
      if (payload.action === "retry-image") {
        const card = resolveCard(gameState.categoryId, gameState.currentCardId);
        if (card?.type !== "image" || gameState.imageLoadStatus !== "error") {
          reply(409, { error: "Solo se puede reintentar una imagen que no se pudo cargar." });
          return;
        }
        resetImageLoad(card);
        if (gameState.gameMode === "duel") gameState.lastClockAt = null;
        gameState.version++;
        reply(200, privateHostState());
        return;
      }
      if (payload.action === "wrong" || payload.action === "incorrect") {
        if (gameState.gameMode !== "attempts") {
          reply(409, { error: "Registrar un fallo solo está disponible en Por intentos." });
          return;
        }
        const activePlayer = gameState.players[gameState.activePlayerIndex];
        if (!activePlayer || activePlayer.attemptsRemaining < 1) {
          reply(409, { error: "El jugador activo no tiene intentos disponibles." });
          return;
        }
        let nextCard = null;
        if (activePlayer.attemptsRemaining === 1) {
          try {
            nextCard = selectAvailableCard(content.categoriesById.get(gameState.categoryId));
          } catch (error) {
            reply(500, { error: error.message || "No se pudo guardar el uso de la tarjeta." });
            return;
          }
        }
        activePlayer.attemptsRemaining--;
        if (activePlayer.attemptsRemaining === 0) {
          if (!nextCard) {
            exhaustCurrentDeck();
            reply(200, privateHostState());
            return;
          }
          gameState.activePlayerIndex = 1 - gameState.activePlayerIndex;
          gameState.players[gameState.activePlayerIndex].attemptsRemaining = gameState.maxAttempts;
          gameState.currentCardId = nextCard.id;
          resetImageLoad(nextCard);
          if (nextCard.type === "audio") gameState.audioPlaySequence++;
          resetAudioPlayback(nextCard);
        }
        gameState.version++;
        reply(200, privateHostState());
        return;
      }
      if (payload.action === "pass") {
        const card = resolveCard(gameState.categoryId, gameState.currentCardId);
        if (!card) {
          reply(500, { error: "No se pudo resolver la respuesta de esta tarjeta." });
          return;
        }
        gameState.revealedAnswer = card.answer;
        gameState.revealOutcome = "pass";
        const revealDuration = gameState.categoryId === "himnos-coros-estrofa"
          ? HYMNS_REVEAL_MS
          : gameState.gameMode === "free-for-all" ? ANSWER_REVEAL_MS : PASS_REVEAL_MS;
        gameState.revealUntil = now + revealDuration;
        gameState.advanceTurnAfterReveal = false;
        gameState.lastClockAt = gameState.gameMode === "duel" ? now : null;
        gameState.version++;
        reply(200, privateHostState());
        return;
      }
      if (payload.action === "correct") {
        const card = resolveCard(gameState.categoryId, gameState.currentCardId);
        if (!card) {
          reply(500, { error: "No se pudo resolver la respuesta de esta tarjeta." });
          return;
        }
        gameState.revealedAnswer = card.answer;
        gameState.revealOutcome = "correct";
        gameState.revealUntil = now + (gameState.categoryId === "himnos-coros-estrofa" ? HYMNS_REVEAL_MS : ANSWER_REVEAL_MS);
        if (gameState.gameMode === "attempts") {
          const activePlayer = gameState.players[gameState.activePlayerIndex];
          activePlayer.score++;
          if (activePlayer.score >= gameState.pointsToWin) gameState.winner = activePlayer.name;
        }
        gameState.advanceTurnAfterReveal = gameState.gameMode === "duel"
          || (gameState.gameMode === "attempts" && !gameState.winner);
        gameState.lastClockAt = null;
        gameState.version++;
        reply(200, privateHostState());
        return;
      }
      reply(400, { error: "Acción no reconocida." });
    } catch (error) {
      sendJson(res, 500, { error: error.message || "No se pudo procesar la acción." });
    }
    return;
  }

  if (req.method === "GET" && ["/", "/screen", "/principalscreen"].includes(url.pathname)) {
    serveFile(res, path.join(PUBLIC_DIR, "screen.html"));
    return;
  }
  if (req.method === "GET" && url.pathname === "/arena") {
    serveFile(res, path.join(PUBLIC_DIR, "arena.html"));
    return;
  }
  if (req.method === "GET" && url.pathname === "/dle") {
    if (!hasHostAccess(req, url)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("El DLE se abre desde el panel del anfitrión.");
      return;
    }
    serveFile(res, path.join(PUBLIC_DIR, "dle.html"));
    return;
  }
  if (req.method === "GET" && url.pathname === "/arcade") {
    serveFile(res, path.join(PUBLIC_DIR, "neon-tower.html"));
    return;
  }
  if (req.method === "GET" && url.pathname === "/host") {
    if (!hasHostAccess(req, url)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Usa el enlace privado del anfitrión que aparece al iniciar el servidor.");
      return;
    }
    const hostPage = url.searchParams.get("arena") === "1" ? "arena.html" : "host.html";
    serveFile(res, path.join(PUBLIC_DIR, hostPage));
    return;
  }
  if (req.method === "GET" && ["/styles.css", "/screen.js", "/host.js", "/admin-card-list.js", "/game-setup.js", "/neon-tower.css", "/neon-tower.js", "/neon-tower-engine.js", "/arena.css", "/arena.js", "/dle.css", "/dle.js", "/favicon.png"].includes(url.pathname)) {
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
    const deckCategory = mediaPath.length > 1 ? content.categoriesById.get(mediaPath[0]) : null;
    const deckDirectory = deckCategory?.deckFile
      ? path.dirname(path.resolve(CONTENT_DIR, deckCategory.deckFile))
      : mediaPath.length > 1 ? path.resolve(CONTENT_DIR, "decks", mediaPath[0]) : null;
    const deckImagePath = deckDirectory && mediaPath.length > 1
      ? path.resolve(deckDirectory, ...mediaPath.slice(1))
      : null;
    serveFile(res, deckImagePath && fs.existsSync(deckImagePath) ? deckImagePath : publicImagePath);
    return;
  }
  if (req.method === "GET" && AUDIO_ROUTE.test(url.pathname)) {
    const [, categoryId, track, extension] = url.pathname.match(AUDIO_ROUTE);
    const category = content.categoriesById.get(categoryId);
    const card = cardsFor(categoryId)[Number(track) - 1];
    const audioPath = category?.deckFile && card?.type === "audio" && card.audioFile
      && path.extname(card.audioFile).toLowerCase() === `.${extension.toLowerCase()}`
      ? path.resolve(path.dirname(path.resolve(CONTENT_DIR, category.deckFile)), card.audioFile)
      : null;
    if (!audioPath || !fs.existsSync(audioPath) || !fs.statSync(audioPath).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No encontrado");
      return;
    }
    serveFile(res, audioPath, req);
    return;
  }
  if (req.method === "GET" && /^\/sounds\/(?:duel_song|correct_answer|wrong_answer|end_round)\.mp3$/i.test(url.pathname)) {
    serveFile(res, path.join(SOUNDS_DIR, path.basename(url.pathname)));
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
