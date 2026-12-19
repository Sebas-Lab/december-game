const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_POINTS_TO_WIN,
  buildStartPayload,
  getModePresentation,
  updateModeControls,
  validateSetup,
} = require("../public/game-setup.js");

const ROOT = path.resolve(__dirname, "..");

function fakeControl(value = "") {
  const classes = new Set();
  return {
    value,
    hidden: false,
    disabled: false,
    required: false,
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      contains(name) { return classes.has(name); },
    },
  };
}

function makeControls() {
  return {
    playerGrid: fakeControl(),
    playerInputs: [fakeControl("Sebas"), fakeControl("Josué")],
    timeRow: fakeControl(),
    durationInput: fakeControl("45"),
    timeControls: [fakeControl("45"), fakeControl("50"), fakeControl(), fakeControl()],
    attemptSettings: fakeControl(),
    attemptsInputs: [fakeControl(String(DEFAULT_MAX_ATTEMPTS)), fakeControl(String(DEFAULT_POINTS_TO_WIN))],
    categoryGroup: fakeControl(),
    gameModeRow: fakeControl(),
    setupOptions: { order: [], append(...sections) { this.order.push(...sections); } },
  };
}

test("la configuración inicial y la presentación ofrecen los tres gameMode con 1v1 predeterminado", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/host.html"), "utf8");
  const hostScript = fs.readFileSync(path.join(ROOT, "public/host.js"), "utf8");
  assert.match(html, /<select id="game-mode"[^>]*>[\s\S]*?<option value="duel" selected>1 vs 1<\/option>/);
  assert.match(html, /<script src="\/game-setup\.js" defer><\/script>[\s\S]*?<script src="\/host\.js" defer><\/script>/);
  assert.match(hostScript, /setupForm\.noValidate = true/);
  assert.match(hostScript, /const payload = buildStartPayload\(/);
  assert.match(hostScript, /if \(startPending\) return;/);
  assert.deepEqual(getModePresentation("duel"), { label: "1 vs 1", title: "Duelo con tiempo", start: "Empezar partida" });
  assert.deepEqual(getModePresentation("free-for-all"), { label: "Todos contra todos", title: "Todos contra todos", start: "Empezar partida" });
  assert.deepEqual(getModePresentation("attempts"), { label: "Por intentos", title: "Duelo con intentos", start: "Empezar partida" });
  assert.equal(DEFAULT_MAX_ATTEMPTS, 2);
  assert.equal(DEFAULT_POINTS_TO_WIN, 7);
});

test("el selector de modo es accesible por teclado y ofrece listbox personalizado", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/host.html"), "utf8");
  const hostScript = fs.readFileSync(path.join(ROOT, "public/host.js"), "utf8");
  assert.match(html, /role="combobox" aria-haspopup="listbox" aria-expanded="false"/);
  assert.match(html, /id="mode-picker-listbox"[^>]*role="listbox"/);
  assert.equal((html.match(/class="mode-picker-option" role="option"/g) || []).length, 3);
  assert.match(hostScript, /event\.key === "ArrowDown"/);
  assert.match(hostScript, /event\.key === "Escape"/);
  assert.match(hostScript, /document\.addEventListener\("pointerdown"/);
});

test("cambiar de modo actualiza visibilidad, requeridos y controles disabled sin borrar valores", () => {
  const controls = makeControls();
  const preserved = [
    ...controls.playerInputs.map((input) => input.value),
    controls.durationInput.value,
    ...controls.attemptsInputs.map((input) => input.value),
  ];

  updateModeControls("duel", controls);
  assert.equal(controls.playerGrid.hidden, false);
  assert.ok(controls.playerInputs.every((input) => input.required));
  assert.equal(controls.timeRow.classList.contains("is-disabled"), false);
  assert.ok(controls.timeControls.every((control) => !control.disabled));
  assert.equal(controls.attemptSettings.hidden, true);
  assert.ok(controls.attemptsInputs.every((input) => input.disabled && !input.required));

  updateModeControls("free-for-all", controls);
  assert.equal(controls.playerGrid.hidden, true);
  assert.ok(controls.playerInputs.every((input) => !input.required));
  assert.equal(controls.timeRow.hidden, true);
  assert.ok(controls.timeControls.every((control) => control.disabled));
  assert.equal(controls.durationInput.required, false);
  assert.equal(controls.attemptSettings.hidden, true);

  updateModeControls("attempts", controls);
  assert.equal(controls.playerGrid.hidden, false);
  assert.ok(controls.playerInputs.every((input) => input.required));
  assert.equal(controls.timeRow.hidden, true);
  assert.ok(controls.timeControls.every((control) => control.disabled));
  assert.equal(controls.durationInput.required, false);
  assert.equal(controls.attemptSettings.hidden, false);
  assert.ok(controls.attemptsInputs.every((input) => !input.disabled && input.required));
  const sectionName = new Map([
    [controls.timeRow, "time"], [controls.categoryGroup, "category"], [controls.gameModeRow, "mode"],
    [controls.attemptSettings, "attempts"],
  ]);
  assert.deepEqual(controls.setupOptions.order.map((section) => sectionName.get(section)), [
    "time", "category", "mode", "attempts",
    "category", "mode", "time", "attempts",
    "category", "mode", "attempts", "time",
  ]);
  assert.deepEqual([
    ...controls.playerInputs.map((input) => input.value),
    controls.durationInput.value,
    ...controls.attemptsInputs.map((input) => input.value),
  ], preserved);
});

test("la validación cliente aplica nombres, tiempo e intentos positivos solo al modo correspondiente", () => {
  const base = { category: "personajes-marvel", players: ["Ada", "Rui"] };
  assert.equal(validateSetup({ ...base, gameMode: "duel", durationSeconds: 5 }), null);
  assert.equal(validateSetup({ ...base, gameMode: "duel", durationSeconds: 4 }), "El tiempo debe ser un número entero entre 5 y 600 segundos.");
  assert.equal(validateSetup({ ...base, gameMode: "duel", durationSeconds: 601 }), "El tiempo debe ser un número entero entre 5 y 600 segundos.");
  assert.equal(validateSetup({ ...base, gameMode: "duel", players: ["Ada", ""], durationSeconds: 45 }), "Escribe los nombres de los dos jugadores (máximo 40 caracteres).");
  assert.equal(validateSetup({ ...base, gameMode: "attempts", maxAttempts: 2, pointsToWin: 7 }), null);
  assert.equal(validateSetup({ ...base, gameMode: "attempts", maxAttempts: 1.5, pointsToWin: 7 }), "Los intentos por turno deben ser un entero positivo.");
  assert.equal(validateSetup({ ...base, gameMode: "attempts", maxAttempts: 2, pointsToWin: 0 }), "Los puntos para ganar deben ser un entero positivo.");
  assert.equal(validateSetup({ ...base, gameMode: "free-for-all", players: [], durationSeconds: "inválido" }), null);
});

test("el host conecta botones, marcador por intentos y resultado con el estado del servidor", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/host.html"), "utf8");
  const hostScript = fs.readFileSync(path.join(ROOT, "public/host.js"), "utf8");
  for (const id of ["wrong-button", "retry-image-button", "end-game-button", "attempts-scoreboard", "attempts-result", "rematch-button", "host-card-counter"]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} existe en el panel del host`);
  }
  assert.match(hostScript, /const gameMode = state\.gameMode/);
  assert.match(hostScript, /player\.attemptsRemaining/);
  assert.match(hostScript, /player\.score/);
  assert.match(hostScript, /wrongButton\.addEventListener\("click", \(\) => sendAction\("wrong"\)\)/);
  assert.match(hostScript, /endGameButton\.addEventListener\("click", \(\) => sendAction\("end-game"\)\)/);
  assert.match(hostScript, /passButton\.hidden = isAttempts \|\| \(isMusicAudioCategory && !isDuel\)/);
  assert.match(hostScript, /const cardsRemaining = Math\.max\(0, \(state\.totalCards \|\| 0\) - \(state\.cardsUsed \|\| 0\)\)/);
  assert.match(hostScript, /hostCardProgress\.textContent = `\$\{cardsRemaining\}\/\$\{state\.totalCards \|\| 0\}`/);
  assert.match(hostScript, /is-duel-audio-mode/);
  assert.match(hostScript, /const roundActionDisabled = actionPending \|\| stopped \|\| starting \|\| revealing \|\| audioClipPlaying/);
  assert.match(hostScript, /correctButton\.disabled = roundActionDisabled/);
  assert.match(hostScript, /passButton\.disabled = roundActionDisabled/);
  assert.match(hostScript, /repeatAudioButton\.disabled = roundActionDisabled/);
  assert.match(hostScript, /retryImageButton\.hidden = state\.cardType !== "image" \|\| state\.imageLoadStatus !== "error"/);
  assert.match(hostScript, /retryImageButton\.addEventListener\("click", \(\) => sendAction\("retry-image"\)\)/);
  assert.match(hostScript, /endGameButton\.disabled = actionPending \|\| stopped \|\| starting \|\| revealing/);
  assert.match(hostScript, /endGameButton\.hidden = !\(freeForAll \|\| isAttempts\)/);
  assert.match(hostScript, /repeatAudioButton\.hidden = !hasAudio/);
  assert.match(hostScript, /audioClipPlaying = hasAudio && \["pending", "playing"\]\.includes\(state\.audioPlaybackStatus\)/);
  assert.match(hostScript, /state\.winner/);
  assert.match(hostScript, /hostHymnStanza\.textContent = state\.hymnContinuation \|\| ""/);
  assert.match(hostScript, /hostHymnTitle\.textContent = state\.hymnTitle \|\| ""/);
  assert.doesNotMatch(hostScript, /hostHymnNumber|hymnNumber/);
  assert.match(html, /Estrofa que deben adivinar/);
  assert.match(html, /id="host-hymn-title"/);
  assert.doesNotMatch(html, /host-hymn-number|Himno n\.º/);
  const screenHtml = fs.readFileSync(path.join(ROOT, "public/screen.html"), "utf8");
  assert.doesNotMatch(screenHtml, /host-hymn-number|host-hymn-title/);
});

test("los estilos mantienen el selector, los intentos y el estado disabled en móvil", () => {
  const styles = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");
  assert.match(styles, /\.game-mode-select \{[^}]*min-height:\s*60px;/);
  assert.match(styles, /\.time-row\.is-disabled \{[^}]*opacity:\s*\.46;/);
  assert.match(styles, /\.attempt-setting input:disabled \{[^}]*opacity:\s*\.48;/);
  assert.match(styles, /@media \(max-width: 999px\)[\s\S]*?#setup-view \.game-mode-select \{[^}]*min-height:\s*52px;/);
  assert.match(styles, /@media \(max-width: 999px\)[\s\S]*?#setup-view \.attempt-setting input \{[^}]*min-height:\s*48px;/);
  assert.match(styles, /host-card-counter/);
  assert.match(styles, /is-mode-panel\.is-duel-audio-mode \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
});

test("el payload solo contiene parámetros del modo elegido", () => {
  assert.deepEqual(buildStartPayload({
    gameMode: "duel", category: "marvel", players: [" Ada ", "Rui"], durationSeconds: "45", maxAttempts: "0", pointsToWin: "0",
  }), { gameMode: "duel", category: "marvel", players: ["Ada", "Rui"], durationSeconds: 45 });
  assert.deepEqual(buildStartPayload({
    gameMode: "free-for-all", category: "canciones", players: ["no se envía"], durationSeconds: "45", maxAttempts: "0", pointsToWin: "0",
  }), { gameMode: "free-for-all", category: "canciones" });
  assert.deepEqual(buildStartPayload({
    gameMode: "attempts", category: "himnos", players: ["Ada", "Rui"], durationSeconds: "0", maxAttempts: "3", pointsToWin: "8",
  }), { gameMode: "attempts", category: "himnos", players: ["Ada", "Rui"], maxAttempts: 3, pointsToWin: 8 });
});
