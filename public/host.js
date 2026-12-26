const setupView = document.querySelector("#setup-view");
const controlView = document.querySelector("#control-view");
const deckAdminView = document.querySelector("#deck-admin-view");
const setupForm = document.querySelector("#setup-form");
setupForm.noValidate = true;
const startButton = document.querySelector("#start-button");
const formError = document.querySelector("#form-error");
const hostConnection = document.querySelector("#host-connection");
const controlMessage = document.querySelector("#control-message");
const hostCardCounter = document.querySelector("#host-card-counter");
const hostCardProgress = document.querySelector("#host-card-progress");
const controlButtons = document.querySelector("#control-buttons");
const correctButton = document.querySelector("#correct-button");
const wrongButton = document.querySelector("#wrong-button");
const passButton = document.querySelector("#pass-button");
const repeatAudioButton = document.querySelector("#repeat-audio-button");
const retryImageButton = document.querySelector("#retry-image-button");
const endGameButton = document.querySelector("#end-game-button");
const rematchButton = document.querySelector("#rematch-button");
const hostScoreboard = document.querySelector(".host-scoreboard");
const attemptsScoreboard = document.querySelector("#attempts-scoreboard");
const attemptsPointsTarget = document.querySelector("#attempts-points-target");
const attemptsPointsUnit = document.querySelector("#attempts-points-unit");
const attemptsResult = document.querySelector("#attempts-result");
const attemptsResultWinner = document.querySelector("#attempts-result-winner");
const attemptsResultPlayerOne = document.querySelector("#attempts-result-player-one");
const attemptsResultPlayerTwo = document.querySelector("#attempts-result-player-two");
const attemptsResultScoreOne = document.querySelector("#attempts-result-score-one");
const attemptsResultScoreTwo = document.querySelector("#attempts-result-score-two");
const playerGrid = document.querySelector(".players-grid");
const timeRow = document.querySelector(".time-row");
const gameModeInput = document.querySelector("#game-mode");
const modePicker = document.querySelector(".mode-picker");
const modePickerTrigger = document.querySelector("#mode-picker-trigger");
const modePickerListbox = document.querySelector("#mode-picker-listbox");
const modePickerValue = document.querySelector("#mode-picker-value");
const modePickerOptions = [...document.querySelectorAll(".mode-picker-option")];
let modePickerActiveValue = null;
const setupTitle = document.querySelector("#setup-title");
const attemptsSettings = document.querySelector("#attempts-settings");
const maxAttemptsInput = document.querySelector("#max-attempts");
const pointsToWinInput = document.querySelector("#points-to-win");
const durationMinusButton = document.querySelector("#duration-minus");
const durationPlusButton = document.querySelector("#duration-plus");
const newGameActions = document.querySelector("#new-game-actions");
const newGameButton = document.querySelector("#new-game-button");
const durationInput = document.querySelector("#duration");
const durationRange = document.querySelector("#duration-range");
const categoryInput = document.querySelector("#category");
const categoryPickerOpen = document.querySelector("#category-picker-open");
const categoryPickerName = document.querySelector("#category-picker-name");
const categoryPickerDetail = document.querySelector("#category-picker-detail");
const categoryPickerDialog = document.querySelector("#category-picker-dialog");
const categoryPickerSubtitle = document.querySelector("#category-picker-subtitle");
const categoryPickerList = document.querySelector("#category-picker-list");
const categorySearch = document.querySelector("#category-search");
const closeCategoryPickerButton = document.querySelector("#close-category-picker");
const cancelCategoryPickerButton = document.querySelector("#cancel-category-picker");
const viewDecksButton = document.querySelector("#view-decks-button");
const backFromDecksButton = document.querySelector("#back-from-decks");
const adminCategorySearch = document.querySelector("#admin-category-search");
const adminCategoryList = document.querySelector("#admin-category-list");
const adminDeckName = document.querySelector("#admin-deck-name");
const adminDeckStatus = document.querySelector("#admin-deck-status");
const adminDeckCounts = document.querySelector("#admin-deck-counts");
const adminDeckTarget = document.querySelector("#admin-deck-target");
const adminResetButton = document.querySelector("#admin-reset-button");
const backToDeckListButton = document.querySelector("#back-to-deck-list");
const adminResetNote = document.querySelector("#admin-reset-note");
const adminCardList = document.querySelector("#admin-card-list");
const adminDeckEmptyVisual = document.querySelector("#admin-deck-empty-visual");
const adminDeckVisual = document.querySelector("#admin-deck-visual");
const adminVisualProgress = document.querySelector("#admin-visual-progress");
const adminVisualCount = document.querySelector("#admin-visual-count");
const adminVisualAvailability = document.querySelector("#admin-visual-availability");
const adminVisualReset = document.querySelector("#admin-visual-reset");
const resetDeckDialog = document.querySelector("#reset-deck-dialog");
const resetDeckName = document.querySelector("#reset-deck-name");
const resetDeckCounts = document.querySelector("#reset-deck-counts");
const cancelResetButton = document.querySelector("#cancel-reset-button");
const confirmResetButton = document.querySelector("#confirm-reset-button");
const hostAnswerPanel = document.querySelector("#host-answer-panel");
const hostCountdown = document.querySelector("#host-countdown");
const hostCurrentAnswer = document.querySelector("#host-current-answer");
const hostHymnDetails = document.querySelector("#host-hymn-details");
const hostHymnStanza = document.querySelector("#host-hymn-stanza");
const hostHymnTitle = document.querySelector("#host-hymn-title");
const hostAnswerReference = document.querySelector("#host-answer-reference");
const hostReferenceText = document.querySelector("#host-reference-text");
const hostAcceptedAnswers = document.querySelector("#host-accepted-answers");
const hostToken = new URLSearchParams(window.location.search).get("key") || "";
const { reconcileKeyedElements, formatCardDetails, parsePokemonExpertAnswer, compactTextPreview } = window.DecemberAdminCardList;
const { buildStartPayload, GAME_MODES, getModePresentation, updateModeControls, validateSetup } = window.DecemberGameSetup;
const decksById = new Map();
const adminCardElementsById = new Map();
const adminCardElementRefs = new WeakMap();
let decks = [];
let actionPending = false;
let startPending = false;
let pendingReset = null;
let currentState = null;
let setupModeSavePending = false;
let setupModeSaveRevision = 0;
let setupPreviewSaveTimer = null;
let currentAdminCategoryId = null;
let adminListScrollTop = 0;
let returnView = "setup";
let lastAdminRefreshAt = 0;
let adminCardRequestId = 0;
let adminCategoryListSignature = null;
let attemptsScoreboardSignature = null;

function selectedGameMode() {
  return gameModeInput.value;
}

function canStartDeck(deck, gameMode = selectedGameMode()) {
  if (!deck || !GAME_MODES.includes(gameMode)) return false;
  if (Array.isArray(deck.supportedGameModes)) return deck.supportedGameModes.includes(gameMode);
  if (typeof deck.availableForGameModes === "boolean") return deck.availableForGameModes;
  return Boolean(deck.normalPlayable || deck.testPlayable || deck.freeForAllPlayable);
}

function syncModePicker() {
  const selectedOption = modePickerOptions.find((option) => option.dataset.value === selectedGameMode());
  const activeOption = selectedOption || modePickerOptions.find((option) => option.dataset.value === modePickerActiveValue) || modePickerOptions[0];
  modePickerValue.textContent = selectedOption?.textContent.trim() || getModePresentation(selectedGameMode()).label;
  if (activeOption) {
    modePickerActiveValue = activeOption.dataset.value;
    modePickerTrigger.setAttribute("aria-activedescendant", activeOption.id);
  }
  for (const option of modePickerOptions) {
    const selected = option.dataset.value === selectedGameMode();
    option.setAttribute("aria-selected", String(selected));
    option.classList.toggle("is-selected", selected);
    option.classList.toggle("is-active", option.dataset.value === modePickerActiveValue && !modePickerListbox.hidden);
  }
}

function closeModePicker({ restoreFocus = false } = {}) {
  modePickerListbox.hidden = true;
  modePickerActiveValue = selectedGameMode() || modePickerOptions[0]?.dataset.value || null;
  modePickerTrigger.setAttribute("aria-expanded", "false");
  modePicker.classList.remove("is-open");
  syncModePicker();
  if (restoreFocus) modePickerTrigger.focus();
}

function openModePicker() {
  modePickerActiveValue = selectedGameMode() || modePickerOptions[0]?.dataset.value || null;
  modePickerListbox.hidden = false;
  modePickerTrigger.setAttribute("aria-expanded", "true");
  modePicker.classList.add("is-open");
  syncModePicker();
}

function chooseMode(value) {
  if (!modePickerOptions.some((option) => option.dataset.value === value)) return;
  gameModeInput.value = value;
  gameModeInput.dispatchEvent(new Event("change", { bubbles: true }));
  syncModePicker();
  closeModePicker({ restoreFocus: true });
}

function updateSetupMode() {
  const presentation = updateModeControls(selectedGameMode(), {
    playerGrid,
    playerInputs: [document.querySelector("#player-one"), document.querySelector("#player-two")],
    timeRow,
    timeControls: [durationInput, durationRange, durationMinusButton, durationPlusButton],
    durationInput,
    attemptSettings: attemptsSettings,
    attemptsInputs: [maxAttemptsInput, pointsToWinInput],
    setupOptions: document.querySelector(".setup-options"),
    categoryGroup: document.querySelector(".category-group"),
    gameModeRow: document.querySelector(".game-mode-row"),
  });
  setupTitle.textContent = presentation.title;
  syncModePicker();
  const startLabel = startButton.querySelector("span");
  if (startLabel) startLabel.textContent = presentation.start;
  startButton.disabled = startPending || !GAME_MODES.includes(selectedGameMode()) || !canStartDeck(decksById.get(categoryInput.value));
}

function selectCompatibleDeck(gameMode) {
  if (!GAME_MODES.includes(gameMode)) {
    categoryInput.value = "";
    updateSelectedCategory();
    return;
  }
  if (!canStartDeck(decksById.get(categoryInput.value), gameMode)) {
    categoryInput.value = decks.find((deck) => canStartDeck(deck, gameMode))?.id || "";
  }
  updateSelectedCategory();
}

async function saveSelectedGameMode(gameMode) {
  const revision = ++setupModeSaveRevision;
  setupModeSavePending = true;
  try {
    const response = await fetch("/api/setup-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Token": hostToken },
      body: JSON.stringify({
        gameMode,
        setupPreview: {
          players: [document.querySelector("#player-one").value, document.querySelector("#player-two").value],
          maxAttempts: maxAttemptsInput.value,
          pointsToWin: pointsToWinInput.value,
        },
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo actualizar el modo de juego.");
    if (revision === setupModeSaveRevision) renderState(result);
    return result;
  } catch (error) {
    if (revision === setupModeSaveRevision) {
      formError.textContent = error.message || "No se pudo guardar el modo de juego.";
      formError.hidden = false;
    }
    return null;
  } finally {
    if (revision === setupModeSaveRevision) setupModeSavePending = false;
  }
}

function arenaSetupPath() {
  const arenaUrl = new URL(window.location.href);
  arenaUrl.pathname = "/arena";
  arenaUrl.search = "";
  arenaUrl.searchParams.set("arena", "1");
  arenaUrl.searchParams.set("back", `${window.location.pathname}${window.location.search}`);
  return `${arenaUrl.pathname}${arenaUrl.search}`;
}

async function openArenaSetup() {
  const saved = await saveSelectedGameMode("arena");
  if (saved) window.location.assign(arenaSetupPath());
}

function dleSetupPath() {
  const dleUrl = new URL(window.location.href);
  dleUrl.pathname = "/dle";
  dleUrl.search = "";
  dleUrl.searchParams.set("host", "1");
  dleUrl.searchParams.set("back", `${window.location.pathname}${window.location.search}`);
  if (hostToken) dleUrl.searchParams.set("key", hostToken);
  return `${dleUrl.pathname}${dleUrl.search}`;
}

async function openDleSetup() {
  const saved = await saveSelectedGameMode("dle");
  if (saved) window.location.assign(dleSetupPath());
}

function scheduleSetupPreviewSave() {
  if (!selectedGameMode()) return;
  window.clearTimeout(setupPreviewSaveTimer);
  setupPreviewSaveTimer = window.setTimeout(() => {
    void saveSelectedGameMode(selectedGameMode());
  }, 180);
}

function isGameActive() {
  return ["playing", "countdown"].includes(currentState?.status);
}

function setConnection(online) {
  const dot = hostConnection?.querySelector(".status-dot");
  if (dot) dot.classList.toggle("offline", !online);
  const text = hostConnection?.querySelector(".connection-text");
  if (text) text.textContent = online ? "Conectado" : "Sin conexión";
}

function restoreStartButton() {
  const presentation = getModePresentation(selectedGameMode());
  startButton.innerHTML = `<span>${presentation.start}</span><span class="start-arrow" aria-hidden="true">⟶</span>`;
}

function normalizeSearch(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").trim();
}

const categoryIcons = {
  hero: '<svg viewBox="0 0 64 64"><path d="M32 6 39 23 58 24 43 36 48 55 32 44 16 55 21 36 6 24 25 23Z"/></svg>',
  fruit: '<svg viewBox="0 0 64 64"><path d="M32 20c-5-7-2-13 5-15M33 21c-3-7 3-12 11-11M32 22c-11-8-24 0-23 15 1 13 9 23 18 23 3 0 4-2 7-2s4 2 7 2c9 0 17-10 18-23 1-15-12-23-23-15Z"/><path d="M32 23v31"/></svg>',
  gamepad: '<svg viewBox="0 0 64 64"><path d="M19 23h26c8 0 12 6 14 17 2 9-5 13-11 8l-7-6H23l-7 6c-6 5-13 1-11-8 2-11 6-17 14-17Z"/><path d="M20 30v12M14 36h12M44 33h.1M50 39h.1"/></svg>',
  paw: '<svg viewBox="0 0 64 64"><path d="M32 34c-7-9-18-5-22 5-4 9 1 14 9 12 5-1 8-4 13-4s8 3 13 4c8 2 13-3 9-12-4-10-15-14-22-5Z"/><ellipse cx="13" cy="24" rx="5" ry="8" transform="rotate(-22 13 24)"/><ellipse cx="27" cy="17" rx="5" ry="8"/><ellipse cx="41" cy="17" rx="5" ry="8"/><ellipse cx="53" cy="24" rx="5" ry="8" transform="rotate(22 53 24)"/></svg>',
  book: '<svg viewBox="0 0 64 64"><path d="M9 12h20c5 0 8 3 8 8v34c0-5-3-8-8-8H9ZM55 12H39v42c0-5 3-8 8-8h8Z"/><path d="M24 24v14M18 31h12"/></svg>',
  car: '<svg viewBox="0 0 64 64"><path d="m10 38 5-15c1-4 4-6 8-6h19c4 0 7 2 9 6l5 15v12H8V38Z"/><path d="m17 34 4-11h23l4 11ZM17 46h.1M47 46h.1M8 38h48"/></svg>',
  clapper: '<svg viewBox="0 0 64 64"><path d="M9 24h46v33H9zM8 11l43-8 5 15-43 8Z"/><path d="m20 9 9 14M36 6l9 14M18 34v12l11-6ZM38 34v12l11-6Z"/></svg>',
  tv: '<svg viewBox="0 0 64 64"><rect x="7" y="17" width="50" height="36" rx="5"/><path d="m22 8 10 8L42 8M23 27l14 8-14 8Z"/></svg>',
  hat: '<svg viewBox="0 0 64 64"><path d="M22 44 31 8c1-4 7-4 8 0l8 36 8 7c3 3 1 7-3 7H10c-4 0-6-4-3-7ZM17 44h31"/><path d="m31 24 3-5 3 5-5 2ZM42 33l2-4 3 4-4 2Z"/></svg>',
  castle: '<svg viewBox="0 0 64 64"><path d="M8 55V27l8 6V21l9 7 7-13 7 13 9-7v12l8-6v28Z"/><path d="M26 55V40h12v15M30 7h4v8M17 40h.1M47 40h.1"/></svg>',
  planet: '<svg viewBox="0 0 64 64"><circle cx="31" cy="31" r="17"/><path d="M6 38c10-9 37-18 50-13 9 3 1 13-12 19-14 7-31 10-39 6-5-3-4-7 1-12Z"/><path d="M24 16c3-2 6-3 9-3M40 43c-3 3-7 5-11 5"/></svg>',
  ball: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="25"/><path d="m32 20 9 7-3 11H26l-3-11ZM32 20l-3-12M41 27l12-3M38 38l7 11M26 38l-7 11M23 27l-12-3"/></svg>',
  person: '<svg viewBox="0 0 64 64"><circle cx="32" cy="21" r="12"/><path d="M10 57c2-13 10-20 22-20s20 7 22 20"/></svg>',
  spark: '<svg viewBox="0 0 64 64"><path d="M32 5 38 25 58 32 38 39 32 59 25 39 6 32 25 25Z"/><path d="m50 7 2 7 7 2-7 2-2 7-2-7-7-2 7-2ZM12 44l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/></svg>',
};

function adminListIcon(deck) {
  const shapes = {
    'personajes-dc': '<path d="m36 4-25 31h19l-4 25 27-36H34Z"/>',
    'personajes-harry-potter': '<circle cx="17" cy="32" r="12"/><circle cx="47" cy="32" r="12"/><path d="M29 32q3-8 6 0M1 32h4M59 32h4"/>',
    'operaciones-matematicas': '<rect x="10" y="4" width="44" height="56" rx="8"/><path d="M18 13h28v10H18Z"/><circle cx="20" cy="35" r="2"/><circle cx="32" cy="35" r="2"/><circle cx="44" cy="35" r="2"/><circle cx="20" cy="47" r="2"/><circle cx="32" cy="47" r="2"/><circle cx="44" cy="47" r="2"/>',
  };
  if (deck.id.includes('star-wars')) return categoryIcons.planet;
  if (deck.id.includes('anime')) return '<svg viewBox="0 0 64 64"><rect x="7" y="10" width="50" height="44" rx="2"/><path d="M17 10v44M47 10v44M7 21h10M7 33h10M7 44h10M47 21h10M47 33h10M47 44h10"/></svg>';
  return shapes[deck.id] ? `<svg viewBox="0 0 64 64">${shapes[deck.id]}</svg>` : categoryIcon(deck);
}

function categoryIcon(deck) {
  const id = deck.id;
  if (id === "personajes-marvel") return categoryIcons.hero;
  if (id.includes("frut") || id.includes("bebidas") || id.includes("comidas") || id.includes("verduras")) return categoryIcons.fruit;
  if (id.includes("videojuego") || id.includes("consolas") || id.includes("juegos")) return categoryIcons.gamepad;
  if (id.includes("animal")) return categoryIcons.paw;
  if (id.includes("versiculos")) return categoryIcons.book;
  if (id.includes("carro")) return categoryIcons.car;
  if (id.includes("pelicula")) return categoryIcons.clapper;
  if (id.includes("serie")) return categoryIcons.tv;
  if (id.includes("harry-potter")) return categoryIcons.hat;
  if (id.includes("star-wars")) return categoryIcons.hero;
  if (id.includes("disney")) return categoryIcons.castle;
  if (id.includes("espacio")) return categoryIcons.planet;
  if (id.includes("deportes") || id.includes("futbol")) return categoryIcons.ball;
  if (id.includes("personajes") || id.includes("actores") || id.includes("personas")) return categoryIcons.person;
  return categoryIcons.spark;
}

async function fetchDeckCatalog() {
  const response = await fetch("/api/decks", { cache: "no-store" });
  const result = await response.json();
  if (!response.ok || !Array.isArray(result.categories)) throw new Error(result.error || "No se pudo leer el catálogo.");
  decks = result.categories;
  decksById.clear();
  for (const deck of decks) decksById.set(deck.id, deck);
}

function isDeckInPreparation(deck) {
  return Boolean(deck.activationPending) || deck.totalCards < deck.targetCards;
}

function categoryCount(deck) {
  return isDeckInPreparation(deck)
    ? `${deck.availableCards} disponibles · ${deck.totalCards}/${deck.targetCards} tarjetas`
    : `${deck.availableCards} disponibles`;
}

function updateSelectedCategory() {
  const deck = decksById.get(categoryInput.value);
  const gameMode = selectedGameMode();
  categoryPickerName.textContent = deck?.name || "Elige una categoría";
  categoryPickerDetail.textContent = !GAME_MODES.includes(gameMode)
    ? "Selecciona un modo de juego primero"
    : deck
      ? `${deck.availableCards} disponibles${isDeckInPreparation(deck) ? ` · ${deck.totalCards}/${deck.targetCards} tarjetas` : ""}`
      : "Encuentra un mazo para jugar";
  startButton.disabled = startPending || !GAME_MODES.includes(gameMode) || !canStartDeck(deck, gameMode);
  renderCategoryPickerList();
}

function renderCategoryPickerList() {
  const query = normalizeSearch(categorySearch.value);
  document.querySelector('#category-minimum-note').hidden = true;
  categoryPickerList.replaceChildren();
  if (!GAME_MODES.includes(selectedGameMode())) {
    const hint = document.createElement("p");
    hint.className = "admin-empty-state";
    hint.textContent = "Selecciona un modo de juego para ver las categorías compatibles.";
    categoryPickerList.append(hint);
    return;
  }
  const matches = decks.filter((deck) => normalizeSearch(deck.name).includes(query));
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "admin-empty-state";
    empty.textContent = "No hay categorías con ese nombre.";
    categoryPickerList.append(empty);
    return;
  }

  const sections = [...new Set(decks.map((deck) => deck.section).filter(Boolean))];
  for (const section of sections) {
    const sectionDecks = matches.filter((deck) => deck.section === section);
    if (!sectionDecks.length) continue;
    const shortDecks = sectionDecks.filter((deck) => deck.name.length <= 22);
    const sectionOrphanId = shortDecks.length % 2 ? shortDecks.at(-1).id : null;
    const heading = document.createElement("h3");
    heading.className = "category-section-heading";
    heading.textContent = section;
    heading.setAttribute("aria-hidden", "true");
    categoryPickerList.append(heading);

    for (const deck of sectionDecks) {
    const option = document.createElement("button");
    const allowed = canStartDeck(deck, selectedGameMode());
    const belowMinimum = !allowed && deck.availableCards < deck.minimumNormalCards;
    option.type = "button";
    option.className = `category-choice${deck.name.length > 22 ? " has-long-name" : ""}${deck.id === sectionOrphanId ? " is-section-orphan" : ""}${categoryInput.value === deck.id ? " is-selected" : ""}${belowMinimum ? " is-under-minimum" : ""}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", String(categoryInput.value === deck.id));
    option.disabled = !allowed;

    const icon = document.createElement("span");
    icon.className = "category-choice-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = categoryIcon(deck);
    const copy = document.createElement("span");
    copy.className = "category-choice-copy";
    const name = document.createElement("strong");
    name.className = "category-choice-name";
    name.textContent = deck.name;
    const counts = document.createElement("small");
    counts.className = "category-choice-counts";
    counts.textContent = categoryCount(deck);
    counts.classList.toggle('is-available', allowed);
    copy.append(name, counts);

    const status = document.createElement("span");
    status.className = "category-choice-state";
    status.textContent = allowed ? "Disponible" : isDeckInPreparation(deck) ? "En preparación" : deck.readiness === "exhausted" ? "Agotado" : "No disponible";
    status.classList.toggle('is-blocked', !allowed);
    option.append(icon, copy, status);
    if (allowed) {
      option.addEventListener("click", () => {
        categoryInput.value = deck.id;
        updateSelectedCategory();
        if (categoryPickerDialog.open) categoryPickerDialog.close();
      });
    }
    categoryPickerList.append(option);
    }
  }
}

async function loadDecks(preferredId = categoryInput.value) {
  startButton.disabled = true;
  categoryPickerDetail.textContent = "Cargando mazos…";
  try {
    await fetchDeckCatalog();
    const preferred = decksById.get(preferredId);
    const selected = canStartDeck(preferred)
      ? preferred
      : decks.find((deck) => canStartDeck(deck, selectedGameMode()));
    categoryInput.value = selected?.id || "";
    updateSelectedCategory();
    if (!deckAdminView.hidden) renderAdminCategoryList();
  } catch (error) {
    decks = [];
    decksById.clear();
    categoryInput.value = "";
    categoryPickerName.textContent = "Elige una categoría";
    categoryPickerDetail.textContent = "Encuentra un mazo para jugar";
    startButton.disabled = true;
    categoryPickerList.replaceChildren();
    console.error("No se pudo cargar el catálogo de categorías:", error);
  }
}

function openCategoryPicker() {
  categoryPickerSubtitle.textContent = "Encuentra un mazo para jugar.";
  categorySearch.value = "";
  renderCategoryPickerList();
  categoryPickerDialog.showModal();
  categorySearch.focus();
}

function showPanel(view) {
  setupView.hidden = view !== "setup";
  controlView.hidden = view !== "control";
  deckAdminView.hidden = view !== "admin";
  viewDecksButton.hidden = view !== "setup";
  viewDecksButton.disabled = view === "admin";
  document.body.classList.toggle("is-controlling", view === "control" || (view === "admin" && currentState?.status !== "waiting"));
}

let adminDeckFilter = 'all';
document.querySelectorAll('[data-deck-filter]').forEach(button => {
  button.addEventListener('click', () => {
    adminDeckFilter = button.dataset.deckFilter;
    document.querySelectorAll('[data-deck-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    renderAdminCategoryList();
  });
});

function renderAdminCategoryList() {
  const query = normalizeSearch(adminCategorySearch.value);
  const matches = decks.filter((deck) => normalizeSearch(deck.name).includes(query) && (
    adminDeckFilter === 'all' ||
    (adminDeckFilter === 'available' && canStartDeck(deck)) ||
    (adminDeckFilter === 'planned' && isDeckInPreparation(deck)) ||
    (adminDeckFilter === 'exhausted' && deck.totalCards > 0 && deck.availableCards === 0)
  ));
  const signature = JSON.stringify({
    query,
    filter: adminDeckFilter,
    selectedId: currentAdminCategoryId,
    rows: matches.map((deck) => [deck.id, deck.section, deck.name, deck.availableCards, deck.usedCards, deck.totalCards, deck.readiness]),
  });
  if (signature === adminCategoryListSignature) return;

  const scrollTop = adminCategoryList.scrollTop;
  const parentScrollTop = deckAdminView.scrollTop;
  const windowScrollY = window.scrollY;
  const focusedCategoryId = document.activeElement?.closest?.(".admin-category-item")?.dataset.categoryId || null;
  const rows = [];
  if (!matches.length) {
    const empty = document.createElement("p");
    empty.className = "admin-empty-state";
    empty.textContent = "No hay categorías con ese nombre.";
    rows.push(empty);
  } else {
    const sections = [...new Set(decks.map((deck) => deck.section).filter(Boolean))];
    for (const section of sections) {
      const sectionMatches = matches.filter((deck) => deck.section === section);
      if (!sectionMatches.length) continue;
      const sectionHeading = document.createElement("h3");
      sectionHeading.className = "admin-category-section-heading";
      sectionHeading.textContent = section;
      sectionHeading.setAttribute("aria-hidden", "true");
      rows.push(sectionHeading);

      for (const deck of sectionMatches) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `admin-category-item${deck.id === currentAdminCategoryId ? " is-selected" : ""}`;
      button.dataset.categoryId = deck.id;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(deck.id === currentAdminCategoryId));
      const copy = document.createElement("span");
      copy.className = "admin-category-item-copy";
      const name = document.createElement("strong");
      name.textContent = deck.name;
      const counts = document.createElement("small");
      counts.textContent = isDeckInPreparation(deck)
        ? `En preparación · ${deck.totalCards}/${deck.targetCards} cargadas · ${deck.availableCards} disponibles`
        : deck.availableCards === 0 ? `Agotado · ${deck.usedCards} usadas de ${deck.totalCards}`
          : `${deck.availableCards} disponibles${deck.freeForAllPlayable ? ' · Batalla por equipos' : deck.testPlayable && !deck.normalPlayable ? ' · Solo prueba' : ''}`;
      counts.classList.toggle('is-exhausted', !isDeckInPreparation(deck) && deck.totalCards > 0 && deck.availableCards === 0);
      counts.classList.toggle('is-planned', isDeckInPreparation(deck));
      counts.classList.toggle('is-available', deck.availableForGameModes);
      copy.append(name, counts);
      const status = document.createElement("span");
      status.className = `admin-category-item-status is-${deck.readiness}`;
      status.textContent = isDeckInPreparation(deck) ? "En preparación" : deck.readiness === "ready" ? "Lista" : deck.readiness === "partial" ? "Parcial" : deck.readiness === "pilot" ? "Piloto" : deck.readiness === "exhausted" ? "Agotado" : deck.readiness === "invalid" ? "Error" : "En preparación";
      const icon = document.createElement('span');
      icon.className = 'admin-list-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = adminListIcon(deck);
      const arrow = document.createElement('span');
      arrow.className = 'admin-list-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '›';
      status.hidden = true;
      button.append(icon, copy, status, arrow);
      button.addEventListener("click", () => loadAdminCategory(deck.id));
      rows.push(button);
      }
    }
  }

  adminCategoryList.replaceChildren(...rows);
  adminCategoryList.scrollTop = scrollTop;
  deckAdminView.scrollTop = parentScrollTop;
  if (window.scrollY !== windowScrollY) window.scrollTo({ top: windowScrollY, behavior: "instant" });
  if (focusedCategoryId && !deckAdminView.classList.contains("is-detail")) {
    adminCategoryList.querySelector(`[data-category-id="${CSS.escape(focusedCategoryId)}"]`)?.focus({ preventScroll: true });
  }
  adminCategoryListSignature = signature;
}

function renderAdminDeckSummary(deck) {
  adminDeckName.textContent = deck.name;
  adminDeckCounts.textContent = `${deck.availableCards} disponibles · ${deck.usedCards} usadas · ${deck.totalCards} en total`;
  adminDeckTarget.textContent = deck.gameMode === "free-for-all"
    ? `Batalla por equipos · ${deck.totalCards} de ${deck.targetCards} tarjetas`
    : `${deck.totalCards} de ${deck.targetCards} cargadas`;
  document.querySelector('#admin-deck-icon').innerHTML = adminListIcon(deck);
  adminDeckEmptyVisual.hidden = deck.totalCards !== 0;
  adminDeckVisual.hidden = deck.totalCards === 0;
  adminCardList.hidden = deck.totalCards === 0;
  document.querySelector('#admin-carousel-nav').hidden = deck.totalCards === 0;
  adminVisualAvailability.textContent = `${deck.availableCards} disponibles · ${deck.usedCards} usadas`;
  adminVisualReset.hidden = false;
  adminVisualReset.disabled = deck.usedCards === 0 || currentState?.status === 'playing';
  const labels = { ready: "Listo", partial: "Parcial", pilot: "Solo prueba", exhausted: "Agotado", planned: "En preparación", "below-minimum": "Mínimo 40", invalid: "Error" };
  const inPreparation = isDeckInPreparation(deck);
  adminDeckStatus.textContent = inPreparation ? "En preparación" : labels[deck.readiness] || "En preparación";
  adminDeckStatus.className = `deck-state-badge is-${inPreparation ? "planned" : deck.readiness}`;
}

let deckResetInFlight = false;

function updateAdminResetControl(deck) {
  const used = deck?.usedCards || 0;
  adminResetButton.hidden = !deck || used === 0;
  adminResetButton.textContent = "Reiniciar mazo";
  const active = isGameActive();
  adminResetButton.disabled = active || used === 0 || deckResetInFlight;
  adminVisualReset.disabled = active || used === 0 || deckResetInFlight;
  confirmResetButton.disabled = active || deckResetInFlight;
  adminResetNote.className = `admin-reset-note ${active ? "is-blocked" : "is-info"}`;
  adminResetNote.textContent = active
    ? "El reinicio queda bloqueado mientras el duelo está activo."
    : used > 0
      ? "Se pedirá confirmación antes de restablecer las tarjetas usadas."
      : "No hay tarjetas usadas que reiniciar en esta categoría.";
}

function setTextIfChanged(element, value) {
  const text = String(value ?? "");
  if (element.textContent !== text) element.textContent = text;
}

function syncAdminCardDetails(container, rows) {
  const existing = new Map([...container.children].map((row) => [row.dataset.detailKey, row]));
  const wanted = new Set();
  let index = 0;
  for (const [label, value] of rows) {
    wanted.add(label);
    let row = existing.get(label);
    if (!row) {
      row = document.createElement("span");
      row.className = "admin-card-detail-row";
      row.dataset.detailKey = label;
      const caption = document.createElement("strong");
      const text = document.createElement("span");
      row.append(caption, text);
      existing.set(label, row);
    }
    setTextIfChanged(row.children[0], label);
    setTextIfChanged(row.children[1], value);
    const currentAtIndex = container.children[index] || null;
    if (currentAtIndex !== row) container.insertBefore(row, currentAtIndex);
    index++;
  }
  for (const row of [...container.children]) {
    if (!wanted.has(row.dataset.detailKey)) row.remove();
  }
}

let selectedAdminCardId = null;
let carouselCards = [];
const thumbnailNodes = new Map();
const carouselNav = document.querySelector('#admin-carousel-nav');
const carouselThumbnails = document.querySelector('#admin-card-thumbnails');

function updateCarouselPosition() {
  const index = Math.max(0, carouselCards.findIndex(card => card.id === selectedAdminCardId));
  document.querySelector('#admin-card-position').textContent = `${index + 1} de ${carouselCards.length}`;
  document.querySelector('#admin-card-prev').disabled = index === 0;
  document.querySelector('#admin-card-next').disabled = index >= carouselCards.length - 1;
  for (const [id, node] of thumbnailNodes) node.setAttribute('aria-current', String(id === selectedAdminCardId));
}

function selectAdminCard(index) {
  const card = carouselCards[Math.max(0, Math.min(index, carouselCards.length - 1))];
  if (!card) return;
  selectedAdminCardId = card.id;
  const node = adminCardElementsById.get(card.id);
  if (node) adminCardList.scrollTo({ left: node.offsetLeft - adminCardList.firstElementChild.offsetLeft, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  updateCarouselPosition();
  thumbnailNodes.get(card.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}

function syncCardMedia(container, card, miniature = false) {
  const normalVerse = currentAdminCategoryId === 'versiculos-biblicos' && card.type === 'text';
  container.classList.toggle('is-verse-preview', normalVerse && miniature);
  container.classList.toggle('is-verse-full', normalVerse && !miniature);
  if (card.type === 'image' && card.image) {
    let image = container.querySelector('img');
    if (!image) { image = document.createElement('img'); container.replaceChildren(image); }
    if (image.getAttribute('src') !== card.image) image.src = card.image;
    image.alt = miniature ? '' : (card.alt || card.answer || 'Tarjeta');
    image.loading = 'lazy';
  } else {
    const prompt = card.prompt || card.answer || 'Tarjeta de texto';
    setTextIfChanged(container, normalVerse && miniature ? compactTextPreview(prompt, 42) : prompt);
  }
}

function createAdminCardElement(card) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'admin-card flip-card';
  item.dataset.cardId = card.id;
  item.setAttribute('aria-pressed', 'false');
  item.innerHTML = '<span class="flip-inner"><span class="card-face card-front"><span class="card-image"></span><span class="card-front-footer"><span><strong class="card-name"></strong><span class="card-state"></span></span><span class="card-flip-label">⟳ Ver reverso</span></span></span><span class="card-face card-back" aria-hidden="true"><strong class="card-name"></strong><span class="card-state"></span><span class="card-info"></span><span class="card-flip-label">⟳ Ver imagen</span></span></span>';
  item.addEventListener('click', () => {
    const flipped = item.classList.toggle('is-flipped');
    item.setAttribute('aria-pressed', String(flipped));
    item.querySelector('.card-front').setAttribute('aria-hidden', String(flipped));
    item.querySelector('.card-back').setAttribute('aria-hidden', String(!flipped));
  });
  adminCardElementRefs.set(item, { media: item.querySelector('.card-image'), detail: item.querySelector('.card-info') });
  return item;
}

function updateAdminCardElement(item, card) {
  const refs = adminCardElementRefs.get(item);
  const normalVerse = currentAdminCategoryId === 'versiculos-biblicos' && card.type === 'text';
  item.classList.toggle('is-verse-compact', normalVerse);
  item.classList.toggle('is-verse-normal', normalVerse);
  const name = card.type === 'text' ? (card.prompt || 'Tarjeta de texto') : card.answer;
  item.setAttribute('aria-label', `${normalVerse ? (card.answer || 'Versículo') : name}. Girar tarjeta para ver u ocultar sus datos`);
  setTextIfChanged(item.querySelector('.card-front .card-name'), normalVerse ? '' : name);
  setTextIfChanged(item.querySelector('.card-back .card-name'), normalVerse ? (card.answer || '') : name);
  for (const state of item.querySelectorAll('.card-state')) setTextIfChanged(state, card.status === 'used' ? 'Usada' : 'Disponible');
  syncCardMedia(refs.media, card);
  syncAdminCardDetails(refs.detail, formatCardDetails(card).filter(([label]) => card.type === 'text' ? label !== 'Enunciado' : label !== 'Respuesta'));
  setTextIfChanged(item.querySelector('.card-back .card-flip-label'), card.type === 'text' ? '⟳ Ver enunciado' : '⟳ Ver imagen');
}

function setAdminCardMessage(message) {
  adminCardElementsById.clear();
  const current = adminCardList.firstElementChild;
  if (adminCardList.children.length === 1 && current?.classList.contains("admin-empty-state") && current.textContent === message) return;
  const empty = document.createElement("p");
  empty.className = "admin-empty-state";
  empty.textContent = message;
  adminCardList.replaceChildren(empty);
  carouselCards = [];
  carouselNav.hidden = true;
  thumbnailNodes.clear();
  carouselThumbnails.replaceChildren();
}

function renderAdminCards(cards) {
  carouselCards = cards;
  carouselNav.hidden = !cards.length;
  if (!cards.length) { setAdminCardMessage('Este mazo todavía no tiene tarjetas.'); return; }
  if (!cards.some(card => card.id === selectedAdminCardId)) selectedAdminCardId = cards[0].id;
  for (const empty of adminCardList.querySelectorAll(':scope > .admin-empty-state')) empty.remove();
  reconcileKeyedElements(adminCardList, cards, {
    nodesByKey: adminCardElementsById, keyOf: card => card.id,
    keyFromNode: node => node.dataset.cardId ?? null,
    createNode: createAdminCardElement, updateNode: updateAdminCardElement,
  });
  reconcileKeyedElements(carouselThumbnails, cards, {
    nodesByKey: thumbnailNodes, keyOf: card => card.id,
    keyFromNode: node => node.dataset.cardId ?? null,
    createNode: card => {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.cardId = card.id;
      button.addEventListener('click', () => selectAdminCard(carouselCards.findIndex(c => c.id === card.id)));
      return button;
    },
    updateNode: (node, card) => {
      const compactVerse = currentAdminCategoryId === 'versiculos-biblicos' && card.type === 'text';
      node.classList.toggle('is-verse-compact', compactVerse);
      node.setAttribute('aria-label', `Ver tarjeta: ${card.answer || card.prompt}`);
      syncCardMedia(node, card, true);
    },
  });
  updateCarouselPosition();
}

adminCardList.addEventListener('scroll', () => {
  if (!carouselCards.length || !adminCardList.clientWidth) return;
  const nodes = [...adminCardList.children];
  const left = adminCardList.scrollLeft + nodes[0].offsetLeft;
  const nearest = nodes.reduce((best, node) => Math.abs(node.offsetLeft - left) < Math.abs(best.offsetLeft - left) ? node : best);
  selectedAdminCardId = nearest.dataset.cardId;
  updateCarouselPosition();
}, { passive: true });
for (const [id, direction] of [['admin-card-prev', -1], ['admin-card-next', 1]]) {
  document.getElementById(id).addEventListener('click', () => selectAdminCard(carouselCards.findIndex(c => c.id === selectedAdminCardId) + direction));
}
adminCardList.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
  event.preventDefault();
  selectAdminCard(carouselCards.findIndex(c => c.id === selectedAdminCardId) + (event.key === 'ArrowRight' ? 1 : -1));
});

async function loadAdminCategory(categoryId, { navigate = true } = {}) {
  const deck = decksById.get(categoryId);
  if (!deck) return;
  if (navigate && !deckAdminView.classList.contains("is-detail")) {
    adminListScrollTop = deckAdminView.scrollTop;
    deckAdminView.classList.add("is-detail");
    backToDeckListButton.hidden = false;
    deckAdminView.scrollTop = 0;
  }
  const categoryChanged = currentAdminCategoryId !== categoryId;
  if (categoryChanged) {
    selectedAdminCardId = null;
    adminCardList.scrollLeft = 0;
  }
  currentAdminCategoryId = categoryId;
  renderAdminDeckSummary(deck);
  updateAdminResetControl(deck);
  renderAdminCategoryList();

  if (deck.totalCards === 0) {
    adminDeckEmptyVisual.hidden = false;
    adminDeckVisual.hidden = true;
    adminCardList.hidden = true;
    adminDeckName.textContent = deck.name;
    adminDeckCounts.textContent = `0 de ${deck.targetCards} tarjetas`;
    adminDeckStatus.textContent = "En preparación";
    adminDeckStatus.className = "deck-state-badge is-planned";
    adminResetButton.hidden = true;
    adminResetNote.textContent = "";
    adminCardRequestId++;
    setAdminCardMessage("Este mazo está en preparación; todavía no hay tarjetas para mostrar.");
    return;
  }
  adminDeckEmptyVisual.hidden = true;
  adminDeckVisual.hidden = false;
  adminCardList.hidden = false;
  if (categoryChanged) setAdminCardMessage("Cargando tarjetas…");

  const requestId = ++adminCardRequestId;
  try {
    const response = await fetch(`/api/host/decks/${encodeURIComponent(categoryId)}/cards`, {
      headers: { "X-Host-Token": hostToken },
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo cargar el mazo.");
    if (requestId !== adminCardRequestId || categoryId !== currentAdminCategoryId) return;
    decksById.set(categoryId, result.category);
    renderAdminDeckSummary(result.category);
    updateAdminResetControl(result.category);
    renderAdminCategoryList();
    adminDeckVisual.hidden = result.cards.length === 0;
    adminCardList.hidden = result.cards.length === 0;
    adminDeckEmptyVisual.hidden = result.cards.length !== 0;
    if (result.cards.length) {
      const total = result.category.totalCards;
      const target = result.category.targetCards;
      const used = result.category.usedCards;
      const progress = Math.min(100, target ? total / target * 100 : 0);
      adminVisualProgress.style.width = `${progress}%`;
      adminVisualCount.textContent = `${total} de ${target} tarjetas`;
      adminVisualAvailability.textContent = `${result.category.availableCards} disponibles · ${used} usadas`;
      adminVisualReset.hidden = false;
      adminVisualReset.disabled = used === 0 || isGameActive();

    }
    renderAdminCards(result.cards);
  } catch (error) {
    if (categoryChanged || adminCardElementsById.size === 0) {
      setAdminCardMessage(error.message || "No se pudo cargar el mazo.");
    }
  }
}

async function refreshAdminData(preferredId = currentAdminCategoryId) {
  const timestamp = Date.now();
  lastAdminRefreshAt = timestamp;
  try {
    await fetchDeckCatalog();
    renderAdminCategoryList();
    const selected = decksById.has(preferredId)
      ? preferredId
      : decks.find((deck) => deck.totalCards > 0)?.id || decks[0]?.id;
    if (selected) await loadAdminCategory(selected, { navigate: false });
  } catch (error) {
    adminCardList.textContent = error.message || "No se pudieron cargar los mazos.";
  }
}

function openDeckAdmin() {
  if (!deckAdminView.hidden) return;
  returnView = currentState?.status === "waiting" ? "setup" : "control";
  deckAdminView.classList.remove("is-detail");
  backToDeckListButton.hidden = true;
  adminListScrollTop = 0;
  showPanel("admin");
  adminCategorySearch.value = "";
  refreshAdminData(currentState?.categoryId || categoryInput.value || currentAdminCategoryId);
}

function backToDeckList() {
  deckAdminView.classList.remove("is-detail");
  backToDeckListButton.hidden = true;
  renderAdminCategoryList();
  requestAnimationFrame(() => { deckAdminView.scrollTop = adminListScrollTop; });
}

function backFromDeckAdmin() {
  const view = currentState?.status === "waiting" ? "setup" : "control";
  showPanel(view);
  if (view === "setup") loadDecks(categoryInput.value);
}

function openResetConfirmation() {
  if (deckAdminView.hidden || isGameActive()) return;
  const deck = decksById.get(currentAdminCategoryId);
  if (!deck || deck.usedCards === 0) return;
  pendingReset = {
    categoryId: deck.id,
    categoryName: deck.name,
    usedCards: deck.usedCards,
    availableCards: deck.availableCards,
    totalCards: deck.totalCards,
  };
  document.querySelector('#reset-deck-error').hidden = true;
  resetDeckName.textContent = deck.name;
  resetDeckCounts.textContent = `Las ${deck.usedCards} tarjetas usadas volverán a estar disponibles.`;
  document.querySelector('#reset-deck-availability').textContent = `${deck.availableCards} → ${deck.totalCards}`;
  resetDeckDialog.showModal();
  cancelResetButton.focus();
}

async function confirmDeckReset() {
  if (!pendingReset || deckAdminView.hidden || isGameActive()) return;
  if (deckResetInFlight) return;
  deckResetInFlight = true;
  const request = { ...pendingReset };
  confirmResetButton.disabled = true;
  cancelResetButton.disabled = true;
  adminResetButton.disabled = true;
  try {
    const response = await fetch(`/api/decks/${encodeURIComponent(request.categoryId)}/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Token": hostToken },
      body: JSON.stringify({ confirmed: true, ...request }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo reiniciar este mazo.");
    if (resetDeckDialog.open) resetDeckDialog.close();
    pendingReset = null;
    await refreshAdminData(request.categoryId);
  } catch (error) {
    const message = document.querySelector('#reset-deck-error');
    message.textContent = error.message || 'No se pudo reiniciar este mazo.';
    message.hidden = false;
  } finally {
    deckResetInFlight = false;
    cancelResetButton.disabled = false;
    updateAdminResetControl(decksById.get(currentAdminCategoryId));
  }
}

function renderAttemptsScoreboard(state) {
  const signature = `${state.gameId}:${state.version}:${state.status}:${state.activePlayerIndex}:${(state.players || []).map((player) => `${player.name}:${player.score}:${player.attemptsRemaining}`).join("|")}`;
  if (signature === attemptsScoreboardSignature) return;
  attemptsScoreboardSignature = signature;
  attemptsPointsTarget.textContent = String(state.pointsToWin ?? "");
  attemptsPointsUnit.textContent = state.pointsToWin === 1 ? " punto" : " puntos";
  for (let index = 0; index < 2; index++) {
    const player = state.players?.[index] || {};
    const suffix = index === 0 ? "one" : "two";
    const card = document.querySelector(`#attempt-player-${suffix}-card`);
    const name = document.querySelector(`#attempt-player-${suffix}-name`);
    const score = document.querySelector(`#attempt-player-${suffix}-score`);
    const activeBadge = document.querySelector(`#attempt-player-${suffix}-active`);
    const lives = document.querySelector(`#attempt-player-${suffix}-lives`);
    const isActive = state.status === "playing" && state.activePlayerIndex === index;
    const maxAttempts = Number.isSafeInteger(state.maxAttempts) && state.maxAttempts > 0 ? state.maxAttempts : 0;
    const remaining = Math.max(0, Math.min(maxAttempts, Number(player.attemptsRemaining) || 0));

    card.classList.toggle("is-active", isActive);
    name.textContent = player.name || "Jugador";
    score.textContent = String(Number(player.score) || 0);
    activeBadge.hidden = !isActive;
    lives.replaceChildren();
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const marker = document.createElement("span");
      const available = attempt < remaining;
      marker.className = `attempt-life${available ? " is-available" : " is-consumed"}`;
      marker.textContent = available ? "●" : "○";
      marker.setAttribute("aria-hidden", "true");
      lives.append(marker);
    }
    lives.setAttribute("aria-label", `${remaining} de ${maxAttempts} intentos disponibles`);
  }
}

function renderAttemptsResult(state) {
  const hasWinner = state.gameMode === "attempts" && state.status === "finished" && Boolean(state.winner);
  attemptsResult.hidden = !hasWinner;
  if (!hasWinner) return;
  attemptsResultWinner.textContent = state.winner;
  attemptsResultPlayerOne.textContent = state.players?.[0]?.name || "Jugador 1";
  attemptsResultPlayerTwo.textContent = state.players?.[1]?.name || "Jugador 2";
  attemptsResultScoreOne.textContent = String(Number(state.players?.[0]?.score) || 0);
  attemptsResultScoreTwo.textContent = String(Number(state.players?.[1]?.score) || 0);
}

function renderState(state) {
  currentState = state;
  const adminIsOpen = !deckAdminView.hidden;
  if (adminIsOpen) returnView = state.status === "waiting" ? "setup" : "control";

  if (state.status === "waiting") {
    if (!setupModeSavePending && gameModeInput.value !== (state.selectedGameMode || "")) {
      gameModeInput.value = state.selectedGameMode || "";
      updateSetupMode();
      selectCompatibleDeck(selectedGameMode());
    }
    hostCardCounter.hidden = true;
    hostCountdown.hidden = true;
    if (!adminIsOpen && !controlView.hidden) {
      showPanel("setup");
      controlMessage.textContent = "";
      controlMessage.classList.remove("is-visible");
      loadDecks(categoryInput.value);
    }
    if (adminIsOpen) updateAdminResetControl(decksById.get(currentAdminCategoryId));
    return;
  }

  document.body.classList.add("is-controlling");
  if (!adminIsOpen) showPanel("control");
  document.querySelector("#summary-category").textContent = state.category || "";
  const starting = state.status === "countdown";
  hostCountdown.hidden = !starting;
  hostCountdown.querySelector("strong").textContent = state.countdownValue || (starting ? "3" : "");
  hostCountdown.classList.toggle("is-go", state.countdownValue === "¡YA!");

  const gameMode = state.gameMode || (state.mode === "free-for-all" ? "free-for-all" : "duel");
  const isDuel = gameMode === "duel";
  const freeForAll = gameMode === "free-for-all";
  const isAttempts = gameMode === "attempts";
  const finished = state.status === "finished";
  const exhausted = state.status === "deck_exhausted";
  const storageError = state.status === "storage_error";
  const stopped = finished || exhausted || storageError;
  const revealing = state.phase === "revealing";
  const hasAudio = state.cardType === "audio" && Boolean(state.audioUrl);
  const audioPlaybackError = hasAudio && state.audioPlaybackStatus === "error";
  const waitingForDuelAudio = isDuel && hasAudio && state.phase === "listening";
  const isMusicAudioCategory = ["letra-de-canciones", "sonidos-populares"].includes(state.categoryId);

  hostCardCounter.hidden = !state.totalCards;
  const cardsRemaining = Math.max(0, (state.totalCards || 0) - (state.cardsUsed || 0));
  hostCardProgress.textContent = `${cardsRemaining}/${state.totalCards || 0}`;
  hostScoreboard.hidden = !isDuel;
  attemptsScoreboard.hidden = !isAttempts || (finished && Boolean(state.winner));
  attemptsResult.hidden = !(isAttempts && finished && state.winner);
  if (isAttempts) renderAttemptsScoreboard(state);
  renderAttemptsResult(state);
  repeatAudioButton.hidden = !hasAudio;
  retryImageButton.hidden = state.cardType !== "image" || state.imageLoadStatus !== "error";
  wrongButton.hidden = !isAttempts;
  endGameButton.hidden = !(freeForAll || isAttempts) || stopped || starting;
  passButton.hidden = isAttempts;
  controlButtons.classList.toggle("is-duel-audio-mode", isDuel && hasAudio && isMusicAudioCategory);
  controlButtons.classList.toggle("is-audio-mode", hasAudio);
  controlButtons.classList.toggle("is-mode-panel", !isDuel);
  controlButtons.classList.toggle("is-attempts-mode", isAttempts);

  let controlTitle;
  if (starting) controlTitle = `${getModePresentation(gameMode).label} comienza…`;
  else if (exhausted) controlTitle = "Mazo agotado";
  else if (storageError) controlTitle = "Partida pausada";
  else if (finished) controlTitle = freeForAll ? "Presentación finalizada" : "Partida finalizada";
  else controlTitle = getModePresentation(gameMode).label;
  document.querySelector("#control-title").textContent = controlTitle;

  if (isDuel) state.players.forEach((player, index) => {
    const row = document.querySelector(`#host-player-${index === 0 ? "one" : "two"}-card`);
    row.querySelector(".host-player-name").textContent = player.name;
    row.querySelector(".host-player-time strong").textContent = player.remainingSeconds;
    row.classList.toggle("is-active", state.status === "playing" && !stopped && state.activePlayerIndex === index);
    const meter = row.querySelector(".time-meter");
    const fill = meter.querySelector("span");
    const percent = Math.max(0, Math.min(100, (player.remainingSeconds / state.durationSeconds) * 100));
    fill.style.width = `${percent}%`;
    meter.setAttribute("aria-valuemax", String(state.durationSeconds));
    meter.setAttribute("aria-valuenow", String(player.remainingSeconds));
  });

  const isHymn = state.categoryId === "himnos-coros-estrofa" && Boolean(state.hymnContinuation);
  hostAnswerPanel.hidden = !state.correctAnswer;
  hostAnswerPanel.classList.toggle("has-long-answer", (state.correctAnswer || "").length > 80);
  hostAnswerPanel.classList.toggle("is-hymn-answer", isHymn);
  if (state.categoryId === "pokemon-experto" && state.correctAnswer) {
    hostCurrentAnswer.replaceChildren();
    for (const item of parsePokemonExpertAnswer(state.correctAnswer)) {
      const line = document.createElement("span");
      line.className = `host-pokemon-answer-line host-pokemon-answer-line--${item.kind}`;
      if (item.label) {
        const label = document.createElement("span");
        label.className = "host-pokemon-answer-label";
        label.textContent = `${item.label}: `;
        line.append(label);
      }
      const value = document.createElement("span");
      value.className = "host-pokemon-answer-value";
      value.textContent = item.value;
      line.append(value);
      hostCurrentAnswer.append(line);
    }
  } else {
    hostCurrentAnswer.textContent = state.correctAnswer || "";
  }
  hostHymnDetails.hidden = !isHymn;
  if (isHymn) {
    hostHymnStanza.textContent = state.hymnContinuation || "";
    hostHymnTitle.textContent = state.hymnTitle || "";
  } else {
    hostHymnStanza.textContent = "";
    hostHymnTitle.textContent = "";
  }
  hostAnswerReference.hidden = !state.answerReference;
  hostReferenceText.textContent = state.answerReference || "";
  const alternatives = (state.acceptedAnswers || []).filter(answer => answer.trim().toLocaleLowerCase('es') !== (state.correctAnswer || '').trim().toLocaleLowerCase('es'));
  hostAcceptedAnswers.textContent = alternatives.join(' · ');
  hostAcceptedAnswers.parentElement.hidden = alternatives.length === 0;

  if (exhausted) {
    controlMessage.textContent = "No quedan tarjetas disponibles. Configura otra partida.";
  } else if (storageError) {
    controlMessage.textContent = "Se detuvo la partida para proteger el historial de tarjetas usadas. Revisa el almacenamiento antes de continuar.";
  } else if (audioPlaybackError) {
    controlMessage.textContent = isAttempts || (freeForAll && isMusicAudioCategory)
      ? "No se pudo reproducir el audio en la pantalla pública. Habilita el sonido, repite el clip o finaliza la partida."
      : "No se pudo reproducir el audio en la pantalla pública. Habilita el sonido, repite el clip o pasa la tarjeta.";
  } else if (waitingForDuelAudio) {
    controlMessage.textContent = state.audioPlaybackStatus === "pending"
      ? "Preparando el audio; el reloj permanece pausado."
      : "Escucha el clip; el reloj permanece pausado.";
  } else if (state.cardType === "image" && state.imageLoadStatus === "pending" && isDuel) {
    controlMessage.textContent = "Preparando la imagen; el reloj permanece pausado.";
  } else if (state.cardType === "image" && state.imageLoadStatus === "error") {
    controlMessage.textContent = "No se pudo cargar la imagen. Puedes reintentarla o pasar; el reloj está pausado.";
  } else if (finished && freeForAll) {
    controlMessage.textContent = "Presentación finalizada por el anfitrión. No hay ganador.";
  } else if (finished && isAttempts && state.winner) {
    const pointWord = state.pointsToWin === 1 ? "punto" : "puntos";
    controlMessage.textContent = `${state.winner} alcanzó la meta de ${state.pointsToWin} ${pointWord}.`;
  } else if (finished && isAttempts) {
    controlMessage.textContent = "Partida finalizada sin ganador.";
  } else if (finished) {
    controlMessage.textContent = "El tiempo terminó.";
  } else {
    controlMessage.textContent = "";
  }
  controlMessage.classList.toggle("is-visible", Boolean(controlMessage.textContent));

  controlButtons.hidden = stopped || starting;
  const roundActionDisabled = actionPending || stopped || revealing;
  correctButton.disabled = roundActionDisabled;
  wrongButton.disabled = roundActionDisabled;
  passButton.disabled = roundActionDisabled;
  repeatAudioButton.disabled = roundActionDisabled;
  retryImageButton.disabled = actionPending || stopped || starting || revealing;
  endGameButton.disabled = actionPending || stopped || starting || revealing;
  newGameActions.hidden = !stopped;
  rematchButton.hidden = !(isAttempts && finished && state.winner);
  rematchButton.disabled = startPending;
  newGameButton.disabled = startPending;
  if (adminIsOpen) updateAdminResetControl(decksById.get(currentAdminCategoryId));
}

async function syncHost() {
  try {
    const response = await fetch("/api/host/state", { headers: { "X-Host-Token": hostToken }, cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo leer el estado privado del anfitrión");
    setConnection(true);
    renderState(await response.json());
    if (Date.now() - lastAdminRefreshAt > 1_000 && !deckAdminView.hidden) refreshAdminData();
  } catch {
    setConnection(false);
  }
}

async function sendAction(action) {
  if (actionPending) return;
  actionPending = true;
  correctButton.disabled = true;
  wrongButton.disabled = true;
  passButton.disabled = true;
  repeatAudioButton.disabled = true;
  retryImageButton.disabled = true;
  endGameButton.disabled = true;
  try {
    const response = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Token": hostToken },
      body: JSON.stringify({ action, actionId: window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}` }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo procesar la acción.");
    renderState(result);
  } catch (error) {
    controlMessage.textContent = error.message || "No se pudo conectar con el servidor.";
    controlMessage.classList.add("is-visible");
  } finally {
    actionPending = false;
    await syncHost();
  }
}

function durationToSlider(value) {
  const duration = Math.max(5, Math.min(600, Number(value) || 45));
  if (duration <= 45) return Math.round(500 * Math.log(duration / 5) / Math.log(45 / 5)) / 10;
  return Math.round((500 + 500 * Math.log(duration / 45) / Math.log(600 / 45))) / 10;
}

function sliderToDuration(position) {
  const slider = Math.max(0, Math.min(100, Number(position) || 0));
  const duration = slider <= 50
    ? 5 * Math.pow(45 / 5, slider / 50)
    : 45 * Math.pow(600 / 45, (slider - 50) / 50);
  return Math.max(5, Math.min(600, Math.round(duration / 5) * 5));
}

function setDuration(value) {
  const next = Math.max(5, Math.min(600, Number(value) || 45));
  durationInput.value = String(next);
  durationRange.value = String(durationToSlider(next));
}

function adjustDuration(amount) {
  setDuration((Number(durationInput.value) || 45) + amount);
}

durationMinusButton.addEventListener("click", () => adjustDuration(-5));
durationPlusButton.addEventListener("click", () => adjustDuration(5));
durationRange.addEventListener("input", () => setDuration(sliderToDuration(durationRange.value)));
durationInput.addEventListener("input", () => {
  const value = Number(durationInput.value);
  if (Number.isFinite(value)) durationRange.value = String(durationToSlider(value));
});

categoryPickerOpen.addEventListener("click", openCategoryPicker);
categorySearch.addEventListener("input", renderCategoryPickerList);
closeCategoryPickerButton.addEventListener("click", () => categoryPickerDialog.close());
cancelCategoryPickerButton.addEventListener("click", () => categoryPickerDialog.close());
categoryPickerDialog.addEventListener("click", (event) => {
  if (event.target === categoryPickerDialog) categoryPickerDialog.close();
});
viewDecksButton.addEventListener("click", openDeckAdmin);
backFromDecksButton.addEventListener("click", backFromDeckAdmin);
backToDeckListButton.addEventListener("click", backToDeckList);
adminCategorySearch.addEventListener("input", renderAdminCategoryList);
adminResetButton.addEventListener("click", openResetConfirmation);
adminVisualReset.addEventListener("click", openResetConfirmation);
confirmResetButton.addEventListener("click", confirmDeckReset);
cancelResetButton.addEventListener("click", () => resetDeckDialog.close());
resetDeckDialog.addEventListener("cancel", () => { pendingReset = null; });
resetDeckDialog.addEventListener("close", () => {
  pendingReset = null;
  confirmResetButton.disabled = false;
  cancelResetButton.disabled = false;
  adminResetButton.disabled = isGameActive();
});
resetDeckDialog.addEventListener("click", (event) => {
  if (event.target === resetDeckDialog) resetDeckDialog.close();
});

modePickerTrigger.addEventListener("click", () => {
  if (modePickerListbox.hidden) openModePicker();
  else closeModePicker();
});
modePickerOptions.forEach((option) => {
  option.addEventListener("click", () => chooseMode(option.dataset.value));
});
modePickerTrigger.addEventListener("keydown", (event) => {
  const activeValue = modePickerListbox.hidden
    ? selectedGameMode()
    : modePickerActiveValue || modePickerOptions.find((option) => option.id === modePickerTrigger.getAttribute("aria-activedescendant"))?.dataset.value || selectedGameMode();
  const currentIndex = modePickerOptions.findIndex((option) => option.dataset.value === activeValue);
  let nextIndex = currentIndex;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % modePickerOptions.length;
  else if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = currentIndex < 0 ? modePickerOptions.length - 1 : (currentIndex - 1 + modePickerOptions.length) % modePickerOptions.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = modePickerOptions.length - 1;
  else if (event.key === "Escape") { closeModePicker(); return; }
  else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    if (modePickerListbox.hidden) openModePicker();
    else chooseMode(modePickerActiveValue || selectedGameMode());
    return;
  } else if (event.key === "Tab") { closeModePicker(); return; }
  else return;
  event.preventDefault();
  if (!modePickerListbox.hidden) {
    const option = modePickerOptions[nextIndex];
    modePickerActiveValue = option.dataset.value;
    modePickerTrigger.setAttribute("aria-activedescendant", option.id);
    modePickerOptions.forEach((item, index) => item.classList.toggle("is-active", index === nextIndex));
  } else {
    chooseMode(modePickerOptions[nextIndex].dataset.value);
  }
});
document.addEventListener("pointerdown", (event) => {
  if (!modePicker.contains(event.target)) closeModePicker();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !modePickerListbox.hidden) closeModePicker({ restoreFocus: true });
});

gameModeInput.addEventListener("change", () => {
  const gameMode = selectedGameMode();
  updateSetupMode();
  formError.hidden = true;
  if (gameMode === "arena") {
    void openArenaSetup();
    return;
  }
  if (gameMode === "dle") {
    void openDleSetup();
    return;
  }
  selectCompatibleDeck(gameMode);
  void saveSelectedGameMode(gameMode || null);
});

for (const previewInput of [document.querySelector("#player-one"), document.querySelector("#player-two"), maxAttemptsInput, pointsToWinInput]) {
  previewInput.addEventListener("input", scheduleSetupPreviewSave);
  previewInput.addEventListener("change", scheduleSetupPreviewSave);
}

setupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (startPending) return;
  formError.hidden = true;
  const gameMode = selectedGameMode();
  if (!GAME_MODES.includes(gameMode)) {
    formError.textContent = "Selecciona un modo de juego antes de iniciar.";
    formError.hidden = false;
    return;
  }
  const selectedDeck = decksById.get(categoryInput.value);
  if (!canStartDeck(selectedDeck, gameMode)) {
    formError.textContent = "Selecciona una categoría disponible para este modo de juego.";
    formError.hidden = false;
    updateSelectedCategory();
    return;
  }

  const players = [document.querySelector("#player-one").value, document.querySelector("#player-two").value];
  const setupError = validateSetup({
    gameMode,
    category: categoryInput.value,
    players,
    durationSeconds: durationInput.value,
    maxAttempts: maxAttemptsInput.value,
    pointsToWin: pointsToWinInput.value,
  });
  if (setupError) {
    formError.textContent = setupError;
    formError.hidden = false;
    return;
  }
  const payload = buildStartPayload({
    gameMode,
    category: categoryInput.value,
    players,
    durationSeconds: durationInput.value,
    maxAttempts: maxAttemptsInput.value,
    pointsToWin: pointsToWinInput.value,
  });

  startPending = true;
  updateSelectedCategory();
  startButton.textContent = "Iniciando…";
  try {
    const response = await fetch("/api/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Token": hostToken },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo iniciar la partida.");
    setConnection(true);
    renderState(result);
  } catch (error) {
    formError.textContent = error.message || "No se pudo conectar con el servidor.";
    formError.hidden = false;
    restoreStartButton();
  } finally {
    startPending = false;
    updateSelectedCategory();
  }
});

correctButton.addEventListener("click", () => sendAction("correct"));
wrongButton.addEventListener("click", () => sendAction("wrong"));
passButton.addEventListener("click", () => sendAction("pass"));
repeatAudioButton.addEventListener("click", () => sendAction("repeat-audio"));
retryImageButton.addEventListener("click", () => sendAction("retry-image"));
endGameButton.addEventListener("click", () => sendAction("end-game"));

async function replayAttemptsMatch() {
  if (startPending || actionPending || !currentState || currentState.gameMode !== "attempts" || !currentState.winner) return;
  const previous = currentState;
  const payload = buildStartPayload({
    gameMode: previous.gameMode,
    category: previous.categoryId,
    players: (previous.players || []).map((player) => player.name),
    maxAttempts: previous.maxAttempts,
    pointsToWin: previous.pointsToWin,
  });
  const invalid = validateSetup(payload);
  if (invalid) {
    controlMessage.textContent = invalid;
    controlMessage.classList.add("is-visible");
    return;
  }

  startPending = true;
  rematchButton.disabled = true;
  newGameButton.disabled = true;
  try {
    const resetResponse = await fetch("/api/new-game", {
      method: "POST",
      headers: { "X-Host-Token": hostToken },
    });
    const resetState = await resetResponse.json();
    if (!resetResponse.ok) throw new Error(resetState.error || "No se pudo preparar la revancha.");
    const response = await fetch("/api/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Token": hostToken },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo iniciar otra partida.");
    renderState(result);
  } catch (error) {
    controlMessage.textContent = error.message || "No se pudo iniciar otra partida.";
    controlMessage.classList.add("is-visible");
    await syncHost();
  } finally {
    startPending = false;
    rematchButton.disabled = false;
    newGameButton.disabled = false;
    await syncHost();
  }
}

rematchButton.addEventListener("click", replayAttemptsMatch);

newGameButton.addEventListener("click", async () => {
  if (startPending) return;
  newGameButton.disabled = true;
  try {
    const response = await fetch("/api/new-game", {
      method: "POST",
      headers: { "X-Host-Token": hostToken },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "No se pudo preparar una nueva partida.");

    setupForm.reset();
    durationInput.value = "45";
    maxAttemptsInput.value = String(window.DecemberGameSetup.DEFAULT_MAX_ATTEMPTS);
    pointsToWinInput.value = String(window.DecemberGameSetup.DEFAULT_POINTS_TO_WIN);
    categoryInput.value = "";
    formError.hidden = true;
    startPending = false;
    restoreStartButton();
    controlMessage.textContent = "";
    controlMessage.classList.remove("is-visible");
    setConnection(true);
    showPanel("setup");
    updateSetupMode();
    await loadDecks("");
  } catch (error) {
    controlMessage.textContent = error.message || "No se pudo conectar con el servidor.";
    controlMessage.classList.add("is-visible");
  } finally {
    newGameButton.disabled = false;
  }
});

updateSetupMode();
loadDecks("");
syncHost();
window.setInterval(syncHost, 250);
