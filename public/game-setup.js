(function exposeGameSetup(root) {
  const GAME_MODES = Object.freeze(["duel", "free-for-all", "attempts"]);
  const DEFAULT_MAX_ATTEMPTS = 2;
  const DEFAULT_POINTS_TO_WIN = 7;
  const MIN_DUEL_SECONDS = 5;
  const MAX_DUEL_SECONDS = 600;

  const MODE_PRESENTATION = Object.freeze({
    none: Object.freeze({ label: "Selecciona un modo de juego", title: "Selecciona un modo de juego", start: "Empezar partida" }),
    duel: Object.freeze({ label: "1 vs 1", title: "1 vs 1", start: "Empezar partida" }),
    "free-for-all": Object.freeze({ label: "Batalla por equipos", title: "Batalla por equipos", start: "Empezar partida" }),
    attempts: Object.freeze({ label: "Por intentos", title: "Por intentos", start: "Empezar partida" }),
    arena: Object.freeze({ label: "Arena", title: "Arena", start: "Abrir Arena" }),
    dle: Object.freeze({ label: "DLE", title: "DLE", start: "Abrir DLE" }),
  });

  function getModePresentation(gameMode) {
    return MODE_PRESENTATION[gameMode] || MODE_PRESENTATION.none;
  }

  function updateModeControls(gameMode, elements) {
    const isDuel = gameMode === "duel";
    const isFreeForAll = gameMode === "free-for-all";
    const isAttempts = gameMode === "attempts";
    const hasPlayerSettings = isDuel || isAttempts;

    elements.playerGrid.hidden = !hasPlayerSettings;
    for (const playerInput of elements.playerInputs) playerInput.required = hasPlayerSettings;

    elements.timeRow.hidden = !isDuel;
    elements.timeRow.classList.toggle("is-disabled", false);
    for (const timeControl of elements.timeControls) timeControl.disabled = !isDuel;
    elements.durationInput.required = isDuel;

    elements.attemptSettings.hidden = !isAttempts;
    for (const attemptsInput of elements.attemptsInputs) {
      attemptsInput.disabled = !isAttempts;
      attemptsInput.required = isAttempts;
    }
    const orderedSections = isDuel
      ? [elements.timeRow, elements.categoryGroup, elements.gameModeRow, elements.attemptSettings]
      : isAttempts
        ? [elements.categoryGroup, elements.gameModeRow, elements.attemptSettings, elements.timeRow]
        : [elements.categoryGroup, elements.gameModeRow, elements.timeRow, elements.attemptSettings];
    for (const section of orderedSections) elements.setupOptions.append(section);

    return getModePresentation(gameMode);
  }

  function validateSetup({ gameMode, category, players = [], durationSeconds, maxAttempts, pointsToWin }) {
    if (!GAME_MODES.includes(gameMode)) return "Selecciona un modo de juego válido.";
    if (!category) return "Selecciona una categoría disponible.";

    if (gameMode !== "free-for-all"
      && (players.length !== 2 || players.some((name) => !String(name || "").trim() || String(name).trim().length > 40))) {
      return "Escribe los nombres de los dos jugadores (máximo 40 caracteres).";
    }
    if (gameMode === "duel") {
      const duration = Number(durationSeconds);
      if (!Number.isInteger(duration) || duration < MIN_DUEL_SECONDS || duration > MAX_DUEL_SECONDS) {
        return `El tiempo debe ser un número entero entre ${MIN_DUEL_SECONDS} y ${MAX_DUEL_SECONDS} segundos.`;
      }
    }
    if (gameMode === "attempts") {
      const attempts = Number(maxAttempts);
      if (!Number.isInteger(attempts) || attempts < 1) return "Los intentos por turno deben ser un entero positivo.";
      const target = Number(pointsToWin);
      if (!Number.isInteger(target) || target < 1) return "Los puntos para ganar deben ser un entero positivo.";
    }
    return null;
  }

  function buildStartPayload({ gameMode, category, players = [], durationSeconds, maxAttempts, pointsToWin }) {
    const payload = { gameMode, category };
    if (gameMode !== "free-for-all") payload.players = players.map((name) => String(name || "").trim());
    if (gameMode === "duel") payload.durationSeconds = Number(durationSeconds);
    if (gameMode === "attempts") {
      payload.maxAttempts = Number(maxAttempts);
      payload.pointsToWin = Number(pointsToWin);
    }
    return payload;
  }

  const api = Object.freeze({
    DEFAULT_MAX_ATTEMPTS,
    DEFAULT_POINTS_TO_WIN,
    GAME_MODES,
    MAX_DUEL_SECONDS,
    MIN_DUEL_SECONDS,
    buildStartPayload,
    getModePresentation,
    updateModeControls,
    validateSetup,
  });

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DecemberGameSetup = api;
})(typeof window !== "undefined" ? window : globalThis);
