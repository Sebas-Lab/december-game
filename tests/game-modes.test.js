const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { buildStartPayload } = require("../public/game-setup.js");
const { loadContent, resolveVerseCard } = require("../lib/content.js");

const ROOT = path.resolve(__dirname, "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reservePort() {
  const listener = http.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startServer(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "december-game-modes-"));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      PUBLIC_HOST_MODE: "true",
      PERSIST_DECK_USAGE: "false",
      DECK_USAGE_FILE: path.join(directory, "deck-usage.json"),
      COUNTDOWN_STEP_MS: "1",
      COUNTDOWN_LEAD_IN_MS: "0",
      ANSWER_REVEAL_MS: "100",
      HYMNS_REVEAL_MS: "300",
    },
    stdio: "ignore",
  });
  const close = async () => {
    if (child.exitCode === null) child.kill();
    if (child.exitCode === null) await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(1_000)]);
    fs.rmSync(directory, { recursive: true, force: true });
  };
  t.after(close);

  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`El servidor terminó con ${child.exitCode}.`);
    try {
      if ((await fetch(`${baseUrl}/api/state`)).ok) { ready = true; break; }
    } catch {}
    await sleep(50);
  }
  assert.equal(ready, true, "el servidor aislado quedó disponible");

  async function request(route, body) {
    const response = await fetch(`${baseUrl}${route}`, body === undefined ? {} : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    let result;
    try { result = await response.json(); } catch { result = null; }
    return { status: response.status, body: result };
  }

  async function waitForStatus(expected, timeoutMs = 2_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const state = await request("/api/state");
      if (state.body?.status === expected) return state.body;
      await sleep(5);
    }
    throw new Error(`El servidor no alcanzó ${expected}.`);
  }

  async function waitForPhase(expected, timeoutMs = 2_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const state = await request("/api/state");
      if (state.body?.status === "playing" && state.body.phase === expected) return state.body;
      await sleep(5);
    }
    throw new Error(`El servidor no alcanzó la fase ${expected}.`);
  }

  return {
    baseUrl,
    request,
    waitForStatus,
    waitForPhase,
    start: (body) => request("/api/start", body),
    action: (action, actionId) => request("/api/action", { action, ...(actionId ? { actionId } : {}) }),
  };
}

async function endAndReset(server) {
  const ended = await server.action("end-game", `end-${Date.now()}-${Math.random()}`);
  assert.equal(ended.status, 200);
  const reset = await server.request("/api/new-game", {});
  assert.equal(reset.status, 200);
}

test("1v1 pausa el reloj hasta que la imagen se decodifica y permite reintentar o pasar sin contar la carga", { timeout: 12_000 }, async (t) => {
  const server = await startServer(t);
  const started = await server.start({
    gameMode: "duel", category: "pokemon-experto", players: ["Ada", "Rui"], durationSeconds: 30,
  });
  assert.equal(started.status, 200);
  const initial = await server.waitForStatus("playing");
  assert.equal(initial.cardType, "image");
  assert.equal(initial.imageLoadStatus, "pending");
  const sequence = initial.imageSequence;
  await sleep(1_050);
  let state = await server.request("/api/state");
  assert.equal(state.body.players[0].remainingSeconds, 30, "la carga lenta no consume tiempo");

  const failed = await server.request("/api/image-display", {
    gameId: initial.gameId, sequence, clientId: "screen-a", event: "error",
  });
  assert.equal(failed.status, 200);
  assert.equal(failed.body.imageLoadStatus, "error");
  await sleep(250);
  state = await server.request("/api/state");
  assert.equal(state.body.players[0].remainingSeconds, 30, "el error de imagen mantiene el reloj pausado");

  const retried = await server.action("retry-image", "retry-first-image");
  assert.equal(retried.status, 200);
  assert.equal(retried.body.imageLoadStatus, "pending");
  assert.ok(retried.body.imageSequence > sequence);
  const stale = await server.request("/api/image-display", {
    gameId: initial.gameId, sequence, clientId: "screen-a", event: "loaded",
  });
  assert.equal(stale.status, 409, "un evento tardío de la imagen anterior no reanuda el reloj");

  const loaded = await server.request("/api/image-display", {
    gameId: initial.gameId, sequence: retried.body.imageSequence, clientId: "screen-a", event: "loaded",
  });
  assert.equal(loaded.status, 200);
  assert.equal(loaded.body.imageLoadStatus, "ready");
  await sleep(1_050);
  state = await server.request("/api/state");
  assert.equal(state.body.players[0].remainingSeconds, 29, "el reloj comienza después de que la imagen queda lista");

  const current = state.body;
  const passed = await server.action("pass", "pass-image-current");
  assert.equal(passed.body.phase, "revealing");
  assert.equal(passed.body.players[0].remainingSeconds, current.players[0].remainingSeconds);
});

test("1v1 mantiene el countdown, conserva compatibilidad y entrega el turno tras Correcto", { timeout: 10_000 }, async (t) => {
  const server = await startServer(t);
  const started = await server.start({
    gameMode: "duel", category: "personajes-marvel", players: ["Ada", "Rui"],
    durationSeconds: 30, maxAttempts: 0, pointsToWin: 0,
  });
  assert.equal(started.status, 200);
  assert.equal(started.body.gameMode, "duel");
  assert.equal(started.body.mode, "normal", "mode conserva el alias usado por clientes anteriores");
  assert.equal(started.body.status, "countdown");
  assert.equal(started.body.durationSeconds, 30);
  assert.equal(started.body.maxAttempts, null, "los intentos no afectan el modo duelo");
  assert.equal(started.body.pointsToWin, null);
  assert.deepEqual(started.body.players.map((player) => player.name), ["Ada", "Rui"]);

  const first = await server.waitForStatus("playing");
  const correct = await server.action("correct", "duel-correct-once");
  assert.equal(correct.status, 200);
  assert.equal(correct.body.phase, "revealing");
  const duplicate = await server.action("correct", "duel-correct-once");
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.version, correct.body.version, "reintentar el mismo actionId no aplica Correcto otra vez");
  assert.equal(Object.hasOwn(first, "correctAnswer"), false);
  await sleep(900);
  const next = await server.request("/api/state");
  assert.equal(next.body.gameMode, "duel");
  assert.equal(next.body.activePlayerIndex, 1);
  assert.equal(next.body.players[0].remainingSeconds, 30);
  assert.notEqual(next.body.image?.src, first.image?.src);
});

test("Himnos conserva la estrofa visible tres segundos al marcar Correcto o Pasar", { timeout: 10_000 }, async (t) => {
  const source = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
  assert.match(source, /HYMNS_REVEAL_MS = Math\.max\(1, Number\(process\.env\.HYMNS_REVEAL_MS\) \|\| 3_000\)/);
  const server = await startServer(t);
  const started = await server.start({ gameMode: "free-for-all", category: "himnos-coros-estrofa" });
  assert.equal(started.status, 200);
  const initial = await server.waitForPhase("turn");

  const passed = await server.action("pass", "hymn-pass-delay");
  assert.equal(passed.body.phase, "revealing");
  assert.ok(passed.body.revealedAnswer);
  await sleep(120);
  const passStillVisible = await server.request("/api/state");
  assert.equal(passStillVisible.body.phase, "revealing");
  assert.equal(passStillVisible.body.prompt, initial.prompt);
  assert.equal(passStillVisible.body.revealedAnswer, passed.body.revealedAnswer);
  const afterPass = await server.waitForPhase("turn");
  assert.notEqual(afterPass.prompt, initial.prompt);

  const correct = await server.action("correct", "hymn-correct-delay");
  assert.equal(correct.body.phase, "revealing");
  await sleep(120);
  const correctStillVisible = await server.request("/api/state");
  assert.equal(correctStillVisible.body.phase, "revealing");
  assert.equal(correctStillVisible.body.revealedAnswer, correct.body.revealedAnswer);
  const afterCorrect = await server.waitForPhase("turn");
  assert.notEqual(afterCorrect.prompt, afterPass.prompt);
});

test("Todos contra todos revela respuesta y suena fallo al pasar, sin reloj ni puntuación", { timeout: 8_000 }, async (t) => {
  const server = await startServer(t);
  const started = await server.start({
    gameMode: "free-for-all", category: "personajes-marvel", players: ["ignorar"],
    durationSeconds: -20, maxAttempts: 0, pointsToWin: 0,
  });
  assert.equal(started.status, 200);
  assert.equal(started.body.status, "countdown");
  assert.equal(started.body.gameMode, "free-for-all");
  assert.equal(started.body.durationSeconds, 0);
  assert.deepEqual(started.body.players, []);
  assert.equal(started.body.winner, null);
  const active = await server.waitForStatus("playing");
  const originalImage = active.image.src;
  const passWithoutId = await server.action("pass");
  assert.equal(passWithoutId.status, 400, "un avance duplicable exige actionId");

  await sleep(1_050);
  const polled = await server.request("/api/state");
  assert.equal(polled.body.status, "playing", "el modo no tiene límite de tiempo");
  assert.equal(polled.body.image.src, originalImage, "el sondeo no cambia automáticamente la tarjeta");
  assert.equal(polled.body.winner, null);

  const passed = await server.action("pass", "ffa-pass-once");
  assert.equal(passed.status, 200);
  assert.equal(passed.body.phase, "revealing");
  assert.equal(passed.body.revealOutcome, "pass");
  assert.ok(passed.body.revealedAnswer, "Pasar muestra la respuesta en público");
  assert.equal(passed.body.image.src, originalImage, "la tarjeta se conserva mientras se revela la respuesta");
  const duplicatePass = await server.action("pass", "ffa-pass-once");
  assert.equal(duplicatePass.body.version, passed.body.version, "un reintento no avanza dos tarjetas");
  const ended = await server.action("end-game", "ffa-end-once");
  assert.equal(ended.status, 200);
  assert.equal(ended.body.status, "finished");
  assert.equal(ended.body.winner, null, "la aplicación no calcula un ganador en Todos contra todos");
});

test("Todos contra todos termina al consumir todas las tarjetas en vez de reciclarlas", { timeout: 10_000 }, async (t) => {
  const server = await startServer(t);
  const started = await server.start({ gameMode: "free-for-all", category: "sonidos-populares" });
  assert.equal(started.status, 200);
  let state = await server.waitForStatus("playing");
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/sonidos-populares/cards.json"), "utf8"));
  assert.equal(deck.cards.length, 70);
  const visited = [state.audioUrl];
  for (let index = 0; index < deck.cards.length; index++) {
    const passed = await server.action("pass", `sounds-pass-${index}`);
    assert.equal(passed.status, 200);
    assert.equal(passed.body.phase, "revealing");
    assert.ok(passed.body.revealedAnswer, "cada Pasar revela la respuesta antes de seguir");
    state = index < deck.cards.length - 1 ? await server.waitForPhase("turn") : await server.waitForStatus("deck_exhausted");
    if (index < deck.cards.length - 1) visited.push(state.audioUrl);
  }
  assert.equal(state.status, "deck_exhausted");
  assert.equal(visited.length, deck.cards.length);
  assert.equal(new Set(visited).size, deck.cards.length, "ningún sonido se repite y la presentación termina al agotar el mazo");
});

test("Por intentos descuenta fallos, conserva tarjeta, cambia turno sin permitir pasar y termina al alcanzar la meta", { timeout: 15_000 }, async (t) => {
  const server = await startServer(t);
  const started = await server.start({
    gameMode: "attempts", mode: "valor-ignorado", category: "pokemon-experto",
    players: ["Sebas", "Josué"], durationSeconds: "no aplica", maxAttempts: 2, pointsToWin: 2,
  });
  assert.equal(started.status, 200, "los parámetros ajenos al modo se ignoran");
  assert.equal(started.body.gameMode, "attempts");
  assert.equal(started.body.status, "countdown", "Por intentos comparte el countdown de inicio");
  assert.equal(started.body.durationSeconds, 0);
  assert.equal(started.body.maxAttempts, 2);
  assert.equal(started.body.pointsToWin, 2);
  assert.deepEqual(started.body.players.map((player) => [player.score, player.attemptsRemaining]), [[0, 2], [0, 2]]);
  const active = await server.waitForStatus("playing");
  assert.match(started.body.correctAnswer, /^Pokémon mostrado: .+\n(?:Nivel de evolución: \d+|Método de evolución: .+)\nEvoluciona a: .+$/);
  const firstCard = active.image.src;
  const missWithoutId = await server.action("wrong");
  assert.equal(missWithoutId.status, 400, "descontar intentos requiere actionId");
  assert.equal(missWithoutId.body.error.includes("actionId"), true);
  const publicBefore = await server.request("/api/state");
  assert.equal(Object.hasOwn(publicBefore.body, "correctAnswer"), false);
  assert.equal(publicBefore.body.revealedAnswer, null);

  const missOne = await server.action("wrong", "sebas-miss-1");
  assert.equal(missOne.status, 200);
  assert.equal(missOne.body.players[0].attemptsRemaining, 1);
  assert.equal(missOne.body.players[0].score, 0);
  assert.equal(missOne.body.image.src, firstCard, "un fallo con intentos restantes conserva la tarjeta");
  const duplicateMiss = await server.action("wrong", "sebas-miss-1");
  assert.equal(duplicateMiss.body.version, missOne.body.version);
  assert.equal(duplicateMiss.body.players[0].attemptsRemaining, 1, "un reintento no consume otro intento");
  assert.equal((await server.request("/api/state")).body.revealedAnswer, null, "el fallo no revela la respuesta");

  const missTwo = await server.action("incorrect", "sebas-miss-2");
  assert.equal(missTwo.status, 200);
  assert.equal(missTwo.body.players[0].attemptsRemaining, 0);
  assert.equal(missTwo.body.activePlayerIndex, 1);
  assert.equal(missTwo.body.players[1].attemptsRemaining, 2);
  assert.notEqual(missTwo.body.image.src, firstCard);

  const pass = await server.action("pass", "rui-pass-once");
  assert.equal(pass.status, 409, "Por intentos no admite pasar la tarjeta");
  assert.equal(pass.body.activePlayerIndex, undefined);
  assert.equal((await server.request("/api/state")).body.image.src, missTwo.body.image.src, "rechazar pasar conserva la tarjeta activa");

  const ruiCorrect = await server.action("correct", "rui-correct-1");
  assert.equal(ruiCorrect.body.players[1].score, 1);
  assert.equal(ruiCorrect.body.revealedAnswer, ruiCorrect.body.correctAnswer);
  const duplicateCorrect = await server.action("correct", "rui-correct-1");
  assert.equal(duplicateCorrect.body.players[1].score, 1, "Correcto duplicado no otorga dos puntos");
  await sleep(900);
  const sebasTurn = await server.request("/api/state");
  assert.equal(sebasTurn.body.activePlayerIndex, 0);
  assert.equal(sebasTurn.body.players[0].attemptsRemaining, 2);

  await server.action("correct", "sebas-correct-1");
  await sleep(900);
  const ruiTurn = await server.request("/api/state");
  assert.equal(ruiTurn.body.activePlayerIndex, 1);
  await server.action("correct", "rui-correct-2");
  const winningReveal = await server.request("/api/state");
  assert.equal(winningReveal.body.phase, "revealing");
  assert.equal(winningReveal.body.winner, "Josué");
  assert.equal(winningReveal.body.players[1].score, 2);
  await sleep(900);
  const finished = await server.request("/api/state");
  assert.equal(finished.body.status, "finished");
  assert.equal(finished.body.winner, "Josué");
  assert.equal((await server.action("wrong", "after-finish")).status, 409);
});

test("sonidos populares muestra los nombres completos en estilo de oración al revelar", () => {
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/sonidos-populares/cards.json"), "utf8"));
  const expectedNames = [
    "Among us", "Avengers", "Castlevania", "Chapulín colorado", "El chavo del 8", "Crash bandicoot", "Expedientes x", "God of war",
    "Harry potter", "Jurassic park", "Kung fu panda", "Los simpsons", "Estrella de mario", "Mario bros", "Matrix", "Minecraft",
    "Misión imposible", "Pac man", "Parasite eve", "Piratas del caribe", "Plantas vs zombies bolos", "Pokémon", "Rocky", "Gta san andreas",
    "Shrek", "Space invaders", "Toy story", "Undertale", "Volver al futuro", "The legend of zelda", "Moon knight", "20th century fox",
    "Reunión de emergencia de among us", "La pantera rosa", "Playstation 1", "Ben 10", "Bob esponja", "Mega man",
    "Plantas vs zombies: último batallón", "Yu-gi-oh!", "Batman", "Castlevania: sinfonía de la noche", "Counter-strike", "Cuphead",
    "Doctor mario", "El exorcista", "Fiona", "Fall guys", "Game of thrones", "Indiana jones", "Interstellar", "Jimmy neutron",
    "Kung fu panda: hero", "Looney tunes", "Mega man x", "Nintendo wii", "Los padrinos mágicos", "Pueblo lavanda",
    "El señor de los anillos", "Star wars", "Stranger things", "Street fighter", "Superman", "Super smash bros", "Tetris", "Tomba!",
    "Tom y jerry", "Transformers", "Combat arms", "Spiderman",
  ];
  assert.equal(deck.cards.length, expectedNames.length);
  for (const [index, label] of expectedNames.entries()) {
    const card = deck.cards[index];
    const cardId = `sonidos-populares-${String(index + 1).padStart(3, "0")}`;
    assert.equal(card?.id, cardId, `${cardId} conserva su posición/ID estable`);
    assert.equal(card?.title, label, `${cardId} title`);
    assert.equal(card?.answer, label, `${cardId} revela el nombre completo`);
  }
});

test("todas las categorías disponibles aceptan los tres modos sin alterar pista ni respuesta", { timeout: 90_000 }, async (t) => {
  const server = await startServer(t);
  const content = loadContent();
  const summaries = (await server.request("/api/decks")).body.categories;
  const available = summaries.filter((summary) => summary.normalPlayable || summary.freeForAllPlayable);
  assert.ok(available.length > 0);
  for (const summary of available) {
    const category = content.categoriesById.get(summary.id);
    const deck = content.decksById.get(summary.id);
    for (const mode of ["duel", "free-for-all", "attempts"]) {
      const started = await server.start({
        gameMode: mode, category: summary.id,
        players: mode === "free-for-all" ? [] : ["Ada", "Rui"],
        durationSeconds: mode === "duel" ? 30 : 0,
        maxAttempts: mode === "attempts" ? 2 : 0,
        pointsToWin: mode === "attempts" ? 7 : 0,
      });
      assert.equal(started.status, 200, `${summary.id} inicia en ${mode}: ${started.body?.error || ""}`);
      const publicState = await server.waitForStatus("playing");
      const hostState = await server.request("/api/host/state?key=dg-setup-check-2026-06-strong-local-only");
      assert.equal(publicState.gameMode, mode, `${summary.id} conserva el modo seleccionado`);
      assert.ok(hostState.body.correctAnswer, `${summary.id} mantiene respuesta privada en ${mode}`);
      const card = deck.cards.find((candidate, index) => {
        if (candidate.type === "image") return candidate.image === publicState.image?.src;
        if (candidate.type === "audio") return publicState.audioUrl === `/audio/${summary.id}/track-${String(index + 1).padStart(3, "0")}${path.extname(candidate.audioFile).toLowerCase()}`;
        if (candidate.sourceId) {
          const resolved = resolveVerseCard(candidate, content.sourcesById, { answerScope: category.answerScope });
          return resolved?.prompt === publicState.prompt;
        }
        return candidate.prompt === publicState.prompt;
      });
      assert.ok(card, `${summary.id} presenta una tarjeta propia del mazo en ${mode}`);
      if (summary.id === "banderas") {
        assert.equal(publicState.image.alt, "Bandera nacional", "la alt no revela el país");
        assert.match(publicState.image.src, /^\/media\/banderas\/asset-\d{3}\.png$/);
      }
      if (summary.id === "pokemon-experto") {
        assert.equal(publicState.image.alt, "Imagen de un Pokémon", "la alt no revela la especie");
        assert.match(publicState.image.src, /^\/media\/pokemon-experto\/asset-\d{3}\.jpg$/);
      }
      const expectedAnswer = card.sourceId
        ? resolveVerseCard(card, content.sourcesById, { answerScope: category.answerScope })?.answer
        : card.answer;
      assert.equal(hostState.body.correctAnswer, expectedAnswer, `${summary.id} no cambia la respuesta en ${mode}`);
      assert.equal(publicState.cardType, card.type);
      assert.equal((await server.action("end-game", `matrix-${summary.id}-${mode}`)).status, 200);
      assert.equal((await server.request("/api/new-game", {})).status, 200);
    }
  }
});

test("los tres modos admiten categorías de imagen, texto y audio; el audio conserva ruta completa y respuesta privada", { timeout: 12_000 }, async (t) => {
  const server = await startServer(t);
  const catalog = await server.request("/api/decks");
  for (const id of ["personajes-marvel", "himnos-coros-estrofa", "letra-de-canciones", "sonidos-populares"]) {
    const category = catalog.body.categories.find((entry) => entry.id === id);
    assert.deepEqual(category.supportedGameModes, ["duel", "free-for-all", "attempts"], `${id} anuncia los tres modos sin alterar su contenido`);
  }
  const audioDuel = await server.start(buildStartPayload({
    gameMode: "duel", category: "letra-de-canciones", players: ["Ada", "Rui"], durationSeconds: 25,
  }));
  assert.equal(audioDuel.status, 200);
  const playingAudioDuel = await server.waitForStatus("playing");
  assert.equal(playingAudioDuel.gameMode, "duel");
  assert.equal(playingAudioDuel.cardType, "audio");
  assert.match(playingAudioDuel.audioUrl, /^\/audio\/letra-de-canciones\/track-\d{3}\.mp3$/);
  assert.equal(Object.hasOwn(playingAudioDuel, "correctAnswer"), false);
  const audioResponse = await fetch(`${server.baseUrl}${playingAudioDuel.audioUrl}`);
  assert.equal(audioResponse.status, 200);
  assert.equal(audioResponse.headers.get("content-type"), "audio/mpeg");
  assert.ok((await audioResponse.arrayBuffer()).byteLength > 1_000);
  await endAndReset(server);

  const textFfa = await server.start({ gameMode: "free-for-all", category: "himnos-coros-estrofa" });
  assert.equal(textFfa.status, 200);
  assert.equal(textFfa.body.gameMode, "free-for-all");
  const playingTextFfa = await server.waitForStatus("playing");
  assert.equal(playingTextFfa.cardType, "text");
  assert.ok(playingTextFfa.prompt);
  const publicText = await server.request("/api/state");
  assert.equal(Object.hasOwn(publicText.body, "correctAnswer"), false);
  await endAndReset(server);

  const textAttempts = await server.start({
    gameMode: "attempts", category: "himnos-coros-estrofa", players: ["Ada", "Rui"],
  });
  assert.equal(textAttempts.status, 200, JSON.stringify(textAttempts.body));
  assert.equal(textAttempts.body.gameMode, "attempts");
  const playingTextAttempts = await server.waitForStatus("playing");
  assert.equal(playingTextAttempts.cardType, "text");
  assert.equal(playingTextAttempts.maxAttempts, 2);
  await endAndReset(server);

  const textDuel = await server.start({
    gameMode: "duel", category: "himnos-coros-estrofa", players: ["Ada", "Rui"], durationSeconds: 30,
  });
  assert.equal(textDuel.status, 200);
  const playingTextDuel = await server.waitForStatus("playing");
  assert.equal(playingTextDuel.gameMode, "duel");
  assert.equal(playingTextDuel.cardType, "text");
  await endAndReset(server);

  const soundAttempts = await server.start(buildStartPayload({
    gameMode: "attempts", category: "sonidos-populares", players: ["Ada", "Rui"], maxAttempts: 2, pointsToWin: 7,
  }));
  assert.equal(soundAttempts.status, 200);
  assert.equal(soundAttempts.body.gameMode, "attempts");
  const playingSoundAttempts = await server.waitForStatus("playing");
  assert.equal(playingSoundAttempts.cardType, "audio");
  assert.equal(playingSoundAttempts.maxAttempts, 2);
  assert.equal(playingSoundAttempts.pointsToWin, 7);
  assert.match(playingSoundAttempts.audioUrl, /^\/audio\/sonidos-populares\/track-\d{3}\.(?:mp3|m4a)$/);
  assert.equal(Object.hasOwn(playingSoundAttempts, "correctAnswer"), false, "la respuesta no se expone en el estado público");
  assert.equal(Object.hasOwn(soundAttempts.body, "correctAnswer"), true, "la respuesta queda disponible únicamente en el estado privado del host");
  const publicSound = await server.request("/api/state");
  assert.equal(Object.hasOwn(publicSound.body, "correctAnswer"), false);
  assert.equal(Object.hasOwn(publicSound.body, "audioTitle"), false);
  const repeat = await server.action("repeat-audio", "attempts-audio-repeat");
  assert.equal(repeat.status, 200);
  assert.equal(repeat.body.audioUrl, playingSoundAttempts.audioUrl);
  assert.equal(repeat.body.audioPlaySequence, playingSoundAttempts.audioPlaySequence + 1);
  assert.deepEqual(repeat.body.players.map((player) => [player.score, player.attemptsRemaining]), [[0, 2], [0, 2]]);
});

test("la API rechaza modos y parámetros inválidos sin dejar una partida iniciada", { timeout: 10_000 }, async (t) => {
  const server = await startServer(t);
  const invalidStarts = [
    { gameMode: "unknown", category: "animales", players: ["A", "B"], durationSeconds: 30 },
    { gameMode: "duel", category: "animales", players: ["A", "B"], durationSeconds: 0 },
    { gameMode: "duel", category: "animales", players: ["A", "B"], durationSeconds: 601 },
    { gameMode: "duel", category: "animales", players: ["A", ""], durationSeconds: 30 },
    { gameMode: "attempts", category: "animales", players: ["A", "B"], maxAttempts: 0, pointsToWin: 7 },
    { gameMode: "attempts", category: "animales", players: ["A", "B"], maxAttempts: 1.5, pointsToWin: 7 },
    { gameMode: "attempts", category: "animales", players: ["A", "B"], maxAttempts: true, pointsToWin: 7 },
    { gameMode: "attempts", category: "animales", players: ["A", "B"], maxAttempts: 2, pointsToWin: 0 },
    { gameMode: "attempts", category: "animales", players: ["A", "B"], maxAttempts: 2, pointsToWin: 1.5 },
    { gameMode: "attempts", category: "animales", players: ["A"], maxAttempts: 2, pointsToWin: 7 },
    { gameMode: "attempts", category: "no-existe", players: ["A", "B"], maxAttempts: 2, pointsToWin: 7 },
  ];
  for (const payload of invalidStarts) {
    const result = await server.start(payload);
    assert.ok([400, 409].includes(result.status), `${JSON.stringify(payload)} se debe rechazar`);
    assert.equal((await server.request("/api/state")).body.status, "waiting");
  }
});
