const params = new URLSearchParams(window.location.search);
const hostToken = params.get("key") || "";
const backLink = document.querySelector("#dle-back-link");
const setupPanel = document.querySelector("#dle-setup-panel");
const readyPanel = document.querySelector("#dle-ready-panel");
const roundPanel = document.querySelector("#dle-round-panel");
const gameSelect = document.querySelector("#dle-game-select");
const gameSummary = document.querySelector("#dle-game-summary");
const prepareButton = document.querySelector("#dle-prepare-button");
const readyTitle = document.querySelector("#dle-ready-title");
const readyDescription = document.querySelector("#dle-ready-description");
const startButton = document.querySelector("#dle-start-button");
const changeGameButton = document.querySelector("#dle-change-game-button");
const roundTitle = document.querySelector("#dle-round-title");
const attemptCount = document.querySelector("#dle-attempt-count");
const clueList = document.querySelector("#dle-clue-list");
const guessForm = document.querySelector("#dle-guess-form");
const guessInput = document.querySelector("#dle-guess-input");
const guessSubmit = document.querySelector("#dle-guess-submit");
const roundMessage = document.querySelector("#dle-round-message");
const guessHistory = document.querySelector("#dle-guess-history");
const solutionPanel = document.querySelector("#dle-solution-panel");
const solutionAnswer = document.querySelector("#dle-solution-answer");
const revealButton = document.querySelector("#dle-reveal-button");
const nextButton = document.querySelector("#dle-next-button");
const changeGameActiveButton = document.querySelector("#dle-change-game-active-button");
const errorBox = document.querySelector("#dle-error");
const gamesById = new Map();
let games = [];
let renderedVersion = -1;
let activeRequest = false;
let currentDle = null;
let choosingGame = false;

try {
  const candidate = new URL(params.get("back") || "/host", window.location.origin);
  backLink.href = candidate.origin === window.location.origin && candidate.pathname === "/host"
    ? `${candidate.pathname}${candidate.search}`
    : "/host";
} catch { backLink.href = "/host"; }

function showError(message = "") {
  errorBox.textContent = message;
  errorBox.hidden = !message;
}

async function requestJson(path, body = null) {
  const response = await fetch(path, {
    method: body === null ? "GET" : "POST",
    cache: "no-store",
    headers: { ...(body === null ? {} : { "Content-Type": "application/json" }), "X-Host-Token": hostToken },
    ...(body === null ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "No se pudo completar la acción del DLE.");
  return result;
}

function selectedGame() {
  return gamesById.get(gameSelect.value) || null;
}

function renderGameSummary(game) {
  if (!game) {
    gameSummary.innerHTML = "<strong>Selecciona un juego</strong><span>Se mostrará su base de prueba y su estructura de pistas.</span>";
    prepareButton.disabled = true;
    return;
  }
  gameSummary.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = `${game.sampleCount} registros de prueba · base prevista ${game.targetCount}${game.maximumCount > game.targetCount ? `–${game.maximumCount}` : ""}`;
  const detail = document.createElement("span");
  detail.textContent = game.feedbackMode === "compare"
    ? `Comparaciones reutilizables: ${game.fields.map((field) => field.label.toLocaleLowerCase("es")).join(" · ")}.`
    : "Pistas propias, reveladas progresivamente con cada intento incorrecto.";
  gameSummary.append(title, detail);
  prepareButton.disabled = false;
}

function loadCatalog(catalog) {
  games = Array.isArray(catalog.games) ? catalog.games : [];
  gamesById.clear();
  gameSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Elige LoLdle, PokémonDle o BibliaDle";
  gameSelect.append(placeholder);
  for (const game of games) {
    gamesById.set(game.id, game);
    const option = document.createElement("option");
    option.value = game.id;
    option.textContent = game.name;
    gameSelect.append(option);
  }
  renderGameSummary(selectedGame());
}

gameSelect.addEventListener("change", () => renderGameSummary(selectedGame()));

async function prepareGame() {
  if (activeRequest || !selectedGame()) return;
  activeRequest = true;
  prepareButton.disabled = true;
  showError();
  try {
    await requestJson("/api/dle/select", { gameId: gameSelect.value });
    choosingGame = false;
    await syncState(true);
  } catch (error) { showError(error.message); }
  finally { activeRequest = false; prepareButton.disabled = !selectedGame(); }
}
prepareButton.addEventListener("click", prepareGame);

async function startChallenge() {
  if (activeRequest) return;
  activeRequest = true;
  startButton.disabled = true;
  nextButton.disabled = true;
  showError();
  try {
    await requestJson("/api/dle/start", {});
    await syncState(true);
  } catch (error) { showError(error.message); }
  finally { activeRequest = false; startButton.disabled = false; nextButton.disabled = false; }
}
startButton.addEventListener("click", startChallenge);
nextButton.addEventListener("click", startChallenge);

async function submitGuess(event) {
  event.preventDefault();
  if (activeRequest || !guessInput.value.trim()) return;
  activeRequest = true;
  guessSubmit.disabled = true;
  roundMessage.textContent = "Registrando intento…";
  roundMessage.className = "dle-round-message";
  showError();
  try {
    const result = await requestJson("/api/dle/guess", { guess: guessInput.value.trim() });
    guessInput.value = "";
    roundMessage.textContent = result.status === "finished" ? "¡Respuesta correcta! El reto terminó." : "Intento registrado; revisa las pistas.";
    roundMessage.classList.toggle("is-correct", result.status === "finished");
    renderDle(result, true);
    guessInput.focus();
  } catch (error) {
    roundMessage.textContent = "";
    showError(error.message);
  } finally {
    activeRequest = false;
    guessSubmit.disabled = false;
  }
}
guessForm.addEventListener("submit", submitGuess);

async function revealSolution() {
  if (activeRequest) return;
  activeRequest = true;
  revealButton.disabled = true;
  try {
    const result = await requestJson("/api/dle/reveal", {});
    renderDle(result, true);
  } catch (error) { showError(error.message); }
  finally { activeRequest = false; revealButton.disabled = false; }
}
revealButton.addEventListener("click", revealSolution);

async function changeGame() {
  if (activeRequest) return;
  activeRequest = true;
  changeGameButton.disabled = true;
  changeGameActiveButton.disabled = true;
  showError();
  try {
    await requestJson("/api/dle/reset", {});
    currentDle = null;
    choosingGame = true;
    renderedVersion = -1;
    setupPanel.hidden = false;
    readyPanel.hidden = true;
    roundPanel.hidden = true;
    gameSelect.value = "";
    renderGameSummary(null);
  } catch (error) { showError(error.message); }
  finally { activeRequest = false; changeGameButton.disabled = false; changeGameActiveButton.disabled = false; }
}
changeGameButton.addEventListener("click", changeGame);
changeGameActiveButton.addEventListener("click", changeGame);

function renderClues(state) {
  const clues = Array.isArray(state.revealedClues) ? state.revealedClues : [];
  clueList.hidden = state.feedbackMode !== "clues" || clues.length === 0;
  clueList.replaceChildren();
  clues.forEach((clue, index) => {
    const item = document.createElement("div");
    item.className = "dle-clue-item";
    const label = document.createElement("span");
    label.textContent = `PISTA ${index + 1}`;
    const text = document.createElement("strong");
    text.textContent = typeof clue === "string" ? clue : clue.text || "";
    item.append(label, text);
    clueList.append(item);
  });
}

function makeHistoryCell(field, value) {
  const cell = document.createElement("div");
  cell.className = `dle-history-cell is-${field.result || "wrong"}`;
  const label = document.createElement("small");
  label.textContent = field.label || "PISTA";
  const result = document.createElement("strong");
  result.textContent = field.mark || (field.result === "correct" ? "✓" : "×");
  cell.append(label, result);
  if (field.value) {
    const guessedValue = document.createElement("small");
    guessedValue.textContent = field.value;
    cell.append(guessedValue);
  }
  return cell;
}

function renderHistory(state) {
  guessHistory.replaceChildren();
  const guesses = Array.isArray(state.guesses) ? state.guesses : [];
  if (!guesses.length) {
    const empty = document.createElement("div");
    empty.className = "dle-history-empty";
    empty.textContent = state.feedbackMode === "clues" ? "Las pistas aparecerán en la pantalla pública." : "Los intentos y sus comparaciones aparecerán aquí.";
    guessHistory.append(empty);
    return;
  }
  for (const guess of guesses) {
    const row = document.createElement("article");
    const feedback = Array.isArray(guess.feedback) ? guess.feedback : [];
    row.className = "dle-history-row";
    row.style.setProperty("--feedback-count", String(Math.max(1, feedback.length + (state.feedbackMode === "clues" ? 1 : 0))));
    const name = document.createElement("strong");
    name.className = "dle-history-name";
    name.textContent = guess.name;
    row.append(name);
    if (state.feedbackMode === "compare") feedback.forEach((field) => row.append(makeHistoryCell(field)));
    else row.append(makeHistoryCell({ label: "RESULTADO", result: guess.correct ? "correct" : "wrong", mark: guess.correct ? "✓" : "INTENTO" }));
    guessHistory.append(row);
  }
}

function renderDle(state, force = false) {
  if (!state || (!force && state.version === renderedVersion)) return;
  currentDle = state;
  renderedVersion = state.version;
  setupPanel.hidden = true;
  readyPanel.hidden = state.status !== "ready";
  roundPanel.hidden = !["playing", "finished"].includes(state.status);
  if (state.status === "ready") {
    readyTitle.textContent = `${state.gameName} preparado`;
    readyDescription.textContent = state.feedbackMode === "compare"
      ? "Un reto aleatorio está listo. Los intentos se comparan atributo por atributo en la pantalla pública."
      : "Un personaje está listo. Cada intento incorrecto descubre una pista nueva en la pantalla pública.";
  }
  if (!["playing", "finished"].includes(state.status)) return;
  roundTitle.textContent = state.gameName;
  attemptCount.textContent = `${state.guessCount || 0} ${state.guessCount === 1 ? "intento" : "intentos"}`;
  renderClues(state);
  renderHistory(state);
  const finished = state.status === "finished";
  solutionPanel.hidden = !finished;
  solutionAnswer.textContent = finished ? state.answer || "" : "";
  guessForm.hidden = finished;
  revealButton.hidden = finished;
  nextButton.hidden = !finished;
  changeGameActiveButton.hidden = !finished;
  if (finished) {
    roundMessage.textContent = "Respuesta correcta revelada. El host anuncia quién acertó.";
    roundMessage.classList.add("is-correct");
  } else if (roundMessage.classList.contains("is-correct")) {
    roundMessage.textContent = "";
    roundMessage.classList.remove("is-correct");
  }
}

function renderState(state) {
  const dle = state.dle;
  if (state.status !== "waiting") {
    setupPanel.hidden = true;
    readyPanel.hidden = true;
    roundPanel.hidden = true;
    showError("Hay otra partida activa. Finalízala desde su panel antes de usar DLE.");
    return;
  }
  if (dle) {
    if (choosingGame) {
      setupPanel.hidden = false;
      readyPanel.hidden = true;
      roundPanel.hidden = true;
      return;
    }
    renderDle(dle);
    return;
  }
  currentDle = null;
  renderedVersion = -1;
  setupPanel.hidden = false;
  readyPanel.hidden = true;
  roundPanel.hidden = true;
}

async function syncState(force = false) {
  try {
    const state = await requestJson("/api/state");
    renderState(state);
  } catch (error) { showError(error.message || "No se pudo sincronizar con la pantalla pública."); }
}

async function init() {
  try {
    const catalog = await requestJson("/api/dle/catalog");
    loadCatalog(catalog);
    await syncState(true);
  } catch (error) { showError(error.message); }
  window.setInterval(() => syncState(), 650);
}
init();
