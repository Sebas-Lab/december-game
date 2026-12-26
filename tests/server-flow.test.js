const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const HOST_TOKEN = "test-host-token-not-for-production";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reservePort() {
  const listener = http.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startIsolatedServer(countdownStepMs = 1, countdownLeadInMs = 0) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "december-test-"));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST_TOKEN,
      COUNTDOWN_STEP_MS: String(countdownStepMs),
      COUNTDOWN_LEAD_IN_MS: String(countdownLeadInMs),
      DECK_USAGE_FILE: path.join(directory, "deck-usage.json"),
    },
    stdio: "ignore",
  });

  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`El servidor de prueba terminó antes de iniciar (código ${child.exitCode}).`);
    try {
      const response = await fetch(`${baseUrl}/api/decks`);
      if (response.ok) { ready = true; break; }
    } catch {}
    await sleep(50);
  }
  if (!ready) {
    child.kill();
    fs.rmSync(directory, { recursive: true, force: true });
    throw new Error("El servidor de prueba no quedó listo.");
  }

  async function close() {
    if (child.exitCode === null) child.kill();
    if (child.exitCode === null) {
      await Promise.race([
        new Promise((resolve) => child.once("exit", resolve)),
        sleep(1_000),
      ]);
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }

  async function get(route, options = {}) {
    const response = await fetch(`${baseUrl}${route}`, options);
    let body;
    try { body = await response.json(); } catch { body = null; }
    return { status: response.status, body };
  }

  async function post(route, body = {}, authenticated = true) {
    const url = `${baseUrl}${route}${route.includes("?") ? "&" : "?"}${authenticated ? `key=${HOST_TOKEN}` : "key=wrong-token"}`;
    return get(url.slice(baseUrl.length), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  return { baseUrl, child, close, get, post };
}

async function reportCurrentImageReady(server, state) {
  if (state?.cardType !== "image" || state.imageLoadStatus !== "pending") return state;
  const response = await server.post("/api/image-display", {
    gameId: state.gameId, sequence: state.imageSequence, clientId: "server-flow-screen", event: "loaded",
  });
  assert.equal(response.status, 200, `la imagen ${state.image?.src} se marca lista antes de avanzar el reloj`);
  return (await server.get("/api/state")).body;
}

async function waitForStatus(server, expected, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await server.get("/api/state");
    if (state.body?.status === expected) return state.body;
    await sleep(5);
  }
  throw new Error(`El servidor no alcanzó el estado ${expected}.`);
}

test("el modo elegido se publica antes de iniciar y conserva los identificadores internos", async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const initial = await server.get("/api/state");
  assert.equal(initial.body.status, "waiting");
  assert.equal(initial.body.selectedGameMode, null);
  const denied = await server.post("/api/setup-mode", { gameMode: "duel" }, false);
  assert.equal(denied.status, 403);

  for (const gameMode of ["duel", "free-for-all", "attempts", "arena", "dle"]) {
    const selected = await server.post("/api/setup-mode", {
      gameMode,
      setupPreview: { players: ["Ada", "Rui"], maxAttempts: 3, pointsToWin: 9 },
    });
    assert.equal(selected.status, 200, selected.body?.error);
    assert.equal(selected.body.status, "waiting");
    assert.equal(selected.body.selectedGameMode, gameMode);
    assert.equal(selected.body.gameMode, null, "elegir un modo no inicia ni altera el estado interno de partida");
    assert.deepEqual(selected.body.setupPreview, gameMode === "dle"
      ? null
      : { players: ["Ada", "Rui"], maxAttempts: 3, pointsToWin: 9 });
  }
  const cleared = await server.post("/api/setup-mode", { gameMode: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.selectedGameMode, null);
});

test("el countdown sincroniza 3, 2, 1 y ¡YA!, mantiene el reloj detenido y revela la pista al arrancar", { timeout: 12_000 }, async (t) => {
  const server = await startIsolatedServer(1_000, 300);
  t.after(() => server.close());
  const start = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "personajes-marvel", mode: "normal", durationSeconds: 45,
  });
  assert.equal(start.status, 200);
  assert.equal(start.body.status, "countdown");
  assert.equal(start.body.countdownValue, null, "el conteo espera un breve margen para que ambas pantallas entren en estado de inicio");

  let publicState = await server.get("/api/state");
  let hostState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.body.countdownValue, null);
  assert.equal(publicState.body.cardType, null, "la primera pista todavía no se expone durante el conteo");
  assert.equal(publicState.body.players[0].remainingSeconds, 45, "el reloj sigue detenido");
  assert.ok(hostState.body.correctAnswer, "la respuesta queda privada en el estado del anfitrión");

  await sleep(Math.max(0, start.body.countdownStartedAt - Date.now()) + 30);
  publicState = await server.get("/api/state");
  assert.equal(publicState.body.countdownValue, "3", "el tres aparece tras la pausa de sincronización");
  await sleep(1_030);
  publicState = await server.get("/api/state");
  assert.equal(publicState.body.status, "countdown");
  assert.equal(publicState.body.countdownValue, "2");
  assert.equal(publicState.body.players[0].remainingSeconds, 45);
  await sleep(1_000);
  publicState = await server.get("/api/state");
  assert.equal(publicState.body.countdownValue, "1");
  assert.equal(publicState.body.players[0].remainingSeconds, 45);

  await sleep(1_030);
  publicState = await server.get("/api/state");
  hostState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.body.status, "playing");
  assert.equal(publicState.body.countdownValue, "¡YA!");
  assert.equal(publicState.body.cardType, "image", "la primera tarjeta aparece junto al cue de salida");
  assert.equal(publicState.body.activePlayerIndex, 0);
  assert.equal(publicState.body.players[0].remainingSeconds, 45, "el reloj empieza con ¡YA!");
  assert.equal(hostState.body.countdownValue, "¡YA!", "el panel anfitrión refleja el mismo cue");
  assert.ok(publicState.body.image?.src);
  await sleep(900);
  assert.equal((await server.get("/api/state")).body.countdownValue, null, "¡YA! es una señal breve, no se repite en sondeos");
});

test("Series, personajes DC y televisión/animación inician en Normal y mantienen privadas las respuestas", { timeout: 20_000 }, async (t) => {
  for (const categoryId of ["series", "personajes-dc", "personajes-television-animacion"]) {
    const server = await startIsolatedServer(1, 0);
    try {
      const decks = await server.get("/api/decks");
      const category = decks.body.categories.find((item) => item.id === categoryId);
      assert.equal(category.totalCards, 80);
      assert.equal(category.normalPlayable, true);
      const started = await server.post("/api/start", {
        players: ["Ada", "Rui"], category: categoryId, mode: "normal", durationSeconds: 45,
      });
      assert.equal(started.status, 200);
      const publicState = await waitForStatus(server, "playing");
      const hostState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
      assert.equal(publicState.cardType, "image");
      assert.ok(publicState.image?.src);
      assert.ok(hostState.body.correctAnswer);
      assert.equal(JSON.stringify(publicState).includes(hostState.body.correctAnswer), false, `${categoryId} no publica la respuesta`);
      const image = await fetch(`${server.baseUrl}${publicState.image.src}`);
      assert.equal(image.status, 200);
      assert.match(image.headers.get("content-type"), /^image\/(?:png|jpeg)$/);
    } finally {
      await server.close();
    }
  }
});

test("Pokémon Experto muestra solo la imagen, mantiene su respuesta privada y Pasar la revela completa", { timeout: 20_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const decks = await server.get("/api/decks");
  const category = decks.body.categories.find((item) => item.id === "pokemon-experto");
  assert.equal(category.totalCards, 100);
  assert.equal(category.availableCards, 100);
  assert.equal(category.normalPlayable, true);
  const started = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "pokemon-experto", mode: "normal", durationSeconds: 45,
  });
  assert.equal(started.status, 200);
  const publicState = await waitForStatus(server, "playing");
  const hostState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.categoryId, "pokemon-experto");
  assert.equal(publicState.cardType, "image");
  assert.equal(publicState.prompt, null, "el público ve únicamente la imagen");
  assert.equal(Object.hasOwn(publicState, "correctAnswer"), false);
  assert.ok(hostState.body.correctAnswer);
  assert.match(hostState.body.correctAnswer, /^Pokémon mostrado: .+\n(?:Nivel de evolución: \d+|Método de evolución: .+)\nEvoluciona a: .+$/);
  assert.equal(hostState.body.correctAnswer.split("\n").length, 3);
  assert.equal(JSON.stringify(publicState).includes(hostState.body.correctAnswer), false);
  assert.match(publicState.image.src, /^\/media\/pokemon-experto\/asset-\d{3}\.jpg$/);
  const image = await fetch(`${server.baseUrl}${publicState.image.src}`);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  const imageBytes = Buffer.from(await image.arrayBuffer());
  assert.deepEqual([imageBytes[0], imageBytes[1]], [0xff, 0xd8]);
  assert.equal(imageBytes.toString("latin1").includes(hostState.body.correctAnswer), false);
  const passed = await server.post("/api/action", { action: "pass" });
  assert.equal(passed.status, 200);
  const revealed = await server.get("/api/state");
  assert.equal(revealed.body.revealOutcome, "pass");
  assert.equal(revealed.body.revealedAnswer, hostState.body.correctAnswer, "Pasar conserva la revelación habitual tras la decisión del anfitrión");
});

test("Actores/Actrices está disponible con 40 imágenes y mantiene la identidad privada hasta revelarla", { timeout: 15_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const decks = await server.get("/api/decks");
  const category = decks.body.categories.find((item) => item.id === "actores-actrices");
  assert.equal(category.totalCards, 40);
  assert.equal(category.normalPlayable, true);
  const started = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "actores-actrices", mode: "normal", durationSeconds: 45,
  });
  assert.equal(started.status, 200);
  const publicState = await waitForStatus(server, "playing");
  const hostState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.prompt, null);
  assert.match(publicState.image.src, /^\/media\/actores-actrices\/asset-\d{3}\.(?:png|jpg)$/);
  assert.ok(hostState.body.correctAnswer);
  assert.equal(JSON.stringify(publicState).includes(hostState.body.correctAnswer), false);
  const image = await fetch(`${server.baseUrl}${publicState.image.src}`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type"), /^image\/(?:png|jpeg)$/);
});

test("la excepción de Normal solo habilita instrumentos y Pasar revela la respuesta con su audio",  { timeout: 15_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const decks = await server.get("/api/decks");
  const instruments = decks.body.categories.find(category => category.id === "instrumentos-musicales");
  assert.equal(instruments.totalCards, 30);
  assert.equal(instruments.targetCards, 30);
  assert.equal(instruments.minimumNormalCards, 30);
  assert.equal(instruments.normalPlayable, true);
  const transport = decks.body.categories.find(category => category.id === "medios-transporte");
  assert.equal(transport.minimumNormalCards, 40, "otras categorías conservan el mínimo global");

  const started = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "instrumentos-musicales", mode: "normal", durationSeconds: 45,
  });
  assert.equal(started.status, 200, "30 instrumentos bastan por la excepción de esa categoría");
  const beforePass = await server.get("/api/state");
  const privateBefore = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(beforePass.body.revealedAnswer, null);
  assert.ok(privateBefore.body.correctAnswer);
  const pass = await server.post("/api/action", { action: "pass" });
  assert.equal(pass.status, 200);
  const failed = await server.get("/api/state");
  assert.equal(failed.body.revealOutcome, "pass");
  assert.equal(failed.body.revealedAnswer, privateBefore.body.correctAnswer);

  const sound = await fetch(`${server.baseUrl}/sounds/wrong_answer.mp3`);
  assert.equal(sound.status, 200);
  assert.equal(sound.headers.get("content-type"), "audio/mpeg");
  assert.equal((await sound.arrayBuffer()).byteLength > 44, true);
});

async function waitForStatus(server, expected, timeoutMs = 8_000) {
  const until = Date.now() + timeoutMs;
  let state;
  while (Date.now() < until) {
    state = await server.get("/api/state");
    if (state.body?.status === expected) return state.body;
    await sleep(100);
  }
  throw new Error(`La partida no llegó a ${expected}; último estado: ${JSON.stringify(state?.body)}`);
}

test("los mazos fixed sin mezcla comienzan por la primera tarjeta y mantienen privada la respuesta", { timeout: 15_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/universo-resident/cards.json"), "utf8"));
  const started = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "universo-resident", mode: "normal", durationSeconds: 45,
  });
  assert.equal(started.status, 200);
  await waitForStatus(server, "playing");
  const publicState = await server.get("/api/state");
  const privateState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.body.image?.src, deck.cards[0].image, "la primera imagen respeta el orden fijo" );
  assert.equal(privateState.body.correctAnswer, deck.cards[0].answer);
  assert.equal(Object.hasOwn(publicState.body, "correctAnswer"), false, "la respuesta no se expone en la pantalla pública");
});

test("las imágenes anidadas con nombres codificados se sirven y se rechaza traversal", { timeout: 45_000 }, async (t) => {
  const folder = `test-media-${process.pid}`;
  const mediaDir = path.join(ROOT, "public", "media", folder);
  fs.mkdirSync(mediaDir, { recursive: true });
  const filename = path.join(mediaDir, "fixture.png");
  fs.writeFileSync(filename, Buffer.from("nested-image-fixture"));
  const server = await startIsolatedServer();
  t.after(() => { void server.close(); fs.rmSync(mediaDir, { recursive: true, force: true }); });
  const nested = await fetch(`${server.baseUrl}/media/${folder}/fixture.png`);
  assert.equal(nested.status, 200);
  assert.equal(nested.headers.get("content-type"), "image/png");
  assert.equal(await nested.text(), "nested-image-fixture");
  for (const categoryId of ["series", "personajes-television-animacion", "personajes-marvel", "personajes-dc"]) {
    const comicDeck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/decks/${categoryId}/cards.json`), "utf8"));
    assert.equal(comicDeck.cards.length, 80);
    for (const card of comicDeck.cards) {
      const deckImage = await fetch(`${server.baseUrl}${card.image}`);
      assert.equal(deckImage.status, 200, `${card.id} se sirve desde su carpeta del mazo`);
      const isPng = card.image.toLowerCase().endsWith(".png");
      assert.equal(deckImage.headers.get("content-type"), isPng ? "image/png" : "image/jpeg");
      const bytes = Buffer.from(await deckImage.arrayBuffer());
      if (isPng) assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a", `${card.id} served PNG signature`);
      else assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xd8], `${card.id} served JPEG signature`);
    }
  }
  const pokemonDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-1ra-generacion/cards.json"), "utf8"));
  for (const card of pokemonDeck.cards) {
    const image = await fetch(`${server.baseUrl}${card.image}`);
    assert.equal(image.status, 200, `${card.id} se sirve desde la carpeta Pokémon 1.ª generación`);
    const isPng = card.image.toLowerCase().endsWith(".png");
    assert.equal(image.headers.get("content-type"), isPng ? "image/png" : "image/jpeg");
    const bytes = Buffer.from(await image.arrayBuffer());
    if (isPng) {
      assert.equal(bytes.readUInt32BE(16), 1920, `${card.id} image width`);
      assert.equal(bytes.readUInt32BE(20), 1080, `${card.id} image height`);
    } else {
      assert.ok(bytes.byteLength > 1_000, `${card.id} JPEG content`);
    }
  }
  const pokemonFourthGeneration = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/pokemon-4ta-generacion/cards.json"), "utf8"));
  assert.equal(pokemonFourthGeneration.cards.length, 80);
  for (const card of pokemonFourthGeneration.cards) {
    const image = await fetch(`${server.baseUrl}${card.image}`);
    assert.equal(image.status, 200, `${card.id} se sirve desde Pokémon 4.ª generación`);
    assert.equal(image.headers.get("content-type"), "image/jpeg");
    assert.ok((await image.arrayBuffer()).byteLength > 1_000, `${card.id} tiene contenido`);
  }
  for (const categoryId of ["personajes-videojuegos", "banderas"]) {
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, `content/decks/${categoryId}/cards.json`), "utf8"));
    for (const card of deck.cards) {
      const image = await fetch(`${server.baseUrl}${card.image}`);
      assert.equal(image.status, 200, `${card.id} se sirve desde ${categoryId}`);
      assert.equal(image.headers.get("content-type"), card.image.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg");
      assert.ok((await image.arrayBuffer()).byteLength > 0, `${card.id} tiene contenido`);
    }
  }
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  for (const categoryId of ["juguetes", "herramientas-reparaciones", "monumentos-lugares-emblematicos", "espacio", "mitologia"]) {
    const category = catalog.categories.find((item) => item.id === categoryId);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    const image = await fetch(`${server.baseUrl}${deck.cards[0].image}`);
    assert.equal(image.status, 200, `${category.name} sirve el asset desde su carpeta de mazo`);
    const isPng = deck.cards[0].image.toLowerCase().endsWith(".png");
    assert.equal(image.headers.get("content-type"), isPng ? "image/png" : "image/jpeg");
    assert.ok((await image.arrayBuffer()).byteLength > 1_000, `${category.name} tiene contenido`);
  }
  const traversal = await fetch(`${server.baseUrl}/media/${folder}/%2e%2e/fixture.png`);
  assert.equal(traversal.status, 404);
});

test("flujo API aislado: modos, privacidad, acciones, reloj y reinicio individual", { timeout: 25_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());

  const noAuth = await server.get("/api/host/state");
  assert.equal(noAuth.status, 403, "el estado privado requiere autenticación");

  const started = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "personajes-marvel", mode: "normal", durationSeconds: 5,
  });
  assert.equal(started.status, 200, "las 40 tarjetas oficiales habilitan Normal con historial aislado");
  assert.ok(["countdown", "playing"].includes(started.body.status));
  await waitForStatus(server, "playing");
  let publicState = await server.get("/api/state");
  publicState.body = await reportCurrentImageReady(server, publicState.body);
  let privateState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.body.status, "playing");
  assert.equal(publicState.body.mode, "normal");
  assert.equal(publicState.body.activePlayerIndex, 0);
  assert.equal(publicState.body.revealedAnswer, null);
  assert.equal(Object.hasOwn(publicState.body, "correctAnswer"), false);
  assert.equal(Object.hasOwn(publicState.body, "acceptedAnswers"), false);
  assert.ok(privateState.body.correctAnswer);
  assert.ok(Array.isArray(privateState.body.acceptedAnswers));
  const visited = [publicState.body.image?.src || publicState.body.prompt];

  const passedAnswer = privateState.body.correctAnswer;
  const passedImage = publicState.body.image?.src || publicState.body.prompt;
  const passed = await server.post("/api/action", { action: "pass" });
  assert.equal(passed.status, 200);
  publicState = await server.get("/api/state");
  assert.equal(publicState.body.phase, "revealing", "Pasar muestra una fase breve de fallo");
  assert.equal(publicState.body.revealOutcome, "pass");
  assert.equal(publicState.body.revealedAnswer, passedAnswer, "la respuesta fallada se revela a todos");
  assert.equal(publicState.body.image?.src || publicState.body.prompt, passedImage, "la tarjeta se mantiene mientras se muestra la respuesta");
  assert.equal(publicState.body.activePlayerIndex, 0, "Pasar conserva el turno");
  const secondsDuringFailedReveal = publicState.body.players[0].remainingSeconds;
  await sleep(1_600);
  publicState = await server.get("/api/state");
  publicState.body = await reportCurrentImageReady(server, publicState.body);
  assert.ok(publicState.body.players[0].remainingSeconds < secondsDuringFailedReveal, "el reloj sigue corriendo mientras se muestra la respuesta fallada y la nueva imagen está lista");
  privateState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  assert.equal(publicState.body.phase, "turn");
  assert.equal(publicState.body.activePlayerIndex, 0, "Pasar mantiene al jugador actual");
  visited.push(publicState.body.image?.src || publicState.body.prompt);
  assert.notEqual(visited[1], visited[0], "Pasar avanza a otra tarjeta tras mostrar la respuesta");

  const correct = await server.post("/api/action", { action: "correct" });
  assert.equal(correct.status, 200);
  publicState = await server.get("/api/state");
  assert.equal(publicState.body.phase, "revealing");
  assert.equal(publicState.body.revealedAnswer, privateState.body.correctAnswer);
  assert.equal(Object.hasOwn(publicState.body, "acceptedAnswers"), false);
  assert.equal(publicState.body.activePlayerIndex, 0, "el turno cambia después de la revelación breve");

  const deckBeforeActiveReset = (await server.get("/api/decks")).body.categories.find((deck) => deck.id === "personajes-marvel");
  const activeReset = await server.post("/api/decks/personajes-marvel/reset", {
    confirmed: true,
    categoryId: deckBeforeActiveReset.id,
    categoryName: deckBeforeActiveReset.name,
    usedCards: deckBeforeActiveReset.usedCards,
    availableCards: deckBeforeActiveReset.availableCards,
    totalCards: deckBeforeActiveReset.totalCards,
  });
  assert.equal(activeReset.status, 409, "el servidor bloquea el reinicio durante una partida");

  await sleep(900);
  publicState = await server.get("/api/state");
  assert.equal(publicState.body.phase, "turn");
  assert.equal(publicState.body.activePlayerIndex, 1, "Correcto cambia el turno tras revelar la respuesta");
  publicState.body = await reportCurrentImageReady(server, publicState.body);
  visited.push(publicState.body.image?.src || publicState.body.prompt);
  assert.equal(new Set(visited).size, visited.length, "no se repite ninguna tarjeta seleccionada en el duelo");

  const finished = await waitForStatus(server, "finished", 8_000);
  assert.equal(finished.players[1].remainingSeconds, 0, "el reloj activo termina la partida");
  assert.equal(finished.winner, "Ada", "el rival del jugador que agotó el reloj queda registrado como ganador");
  const finishVersion = finished.version;
  await sleep(250);
  const repeatedFinishedState = await server.get("/api/state");
  assert.equal(repeatedFinishedState.body.status, "finished");
  assert.equal(repeatedFinishedState.body.version, finishVersion, "el final no se vuelve a emitir en cada sondeo");

  const prepared = await server.post("/api/new-game");
  assert.equal(prepared.status, 200);
  const mathStart = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "operaciones-matematicas", mode: "normal", durationSeconds: 5,
  });
  assert.equal(mathStart.status, 200, "el mazo matemático completo admite Normal");
  const mathState = await waitForStatus(server, "playing");
  assert.equal(mathState.cardType, "text");
  assert.equal((await server.post("/api/action", { action: "end-game" })).status, 200, "se puede finalizar el flujo de prueba del mazo matemático");

  const beforeReset = (await server.get("/api/decks")).body.categories;
  const marvel = beforeReset.find((deck) => deck.id === "personajes-marvel");
  const math = beforeReset.find((deck) => deck.id === "operaciones-matematicas");
  assert.ok(marvel.usedCards > 0);
  assert.ok(math.usedCards > 0);
  const reset = await server.post("/api/decks/personajes-marvel/reset", {
    confirmed: true,
    categoryId: marvel.id,
    categoryName: marvel.name,
    usedCards: marvel.usedCards,
    availableCards: marvel.availableCards,
    totalCards: marvel.totalCards,
  });
  assert.equal(reset.status, 200);
  const afterReset = (await server.get("/api/decks")).body.categories;
  assert.equal(afterReset.find((deck) => deck.id === "personajes-marvel").usedCards, 0);
  assert.equal(afterReset.find((deck) => deck.id === "operaciones-matematicas").usedCards, math.usedCards, "reiniciar un mazo no cambia el historial de otro");
});
