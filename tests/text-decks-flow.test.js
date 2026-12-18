const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const HOST_TOKEN = "text-decks-isolated-test-token";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reservePort() {
  const listener = http.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startIsolatedServer() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "december-text-decks-test-"));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST_TOKEN, COUNTDOWN_STEP_MS: "1", HYMNS_REVEAL_MS: "100", DECK_USAGE_FILE: path.join(directory, "usage.json") },
    stdio: "ignore",
  });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Isolated server exited: ${child.exitCode}`);
    try { if ((await fetch(`${baseUrl}/api/decks`)).ok) { ready = true; break; } } catch {}
    await sleep(50);
  }
  if (!ready) throw new Error("Isolated server did not start");
  async function close() {
    if (child.exitCode === null) child.kill();
    if (child.exitCode === null) await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(1_000)]);
    fs.rmSync(directory, { recursive: true, force: true });
  }
  async function get(route) {
    const response = await fetch(`${baseUrl}${route}`);
    let body = null;
    try { body = await response.json(); } catch {}
    return { status: response.status, body };
  }
  async function post(route, body) {
    const response = await fetch(`${baseUrl}${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Host-Token": HOST_TOKEN },
      body: JSON.stringify(body),
    });
    let result = null;
    try { result = await response.json(); } catch {}
    return { status: response.status, body: result };
  }
  return { baseUrl, close, get, post };
}

async function waitForStatus(server, expected, timeoutMs = 8_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await server.get("/api/state");
    if (state.body?.status === expected) return state.body;
    await sleep(100);
  }
  throw new Error(`State did not reach ${expected}`);
}

function expectedCards(categoryId) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  const category = catalog.categories.find((item) => item.id === categoryId);
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
  if (categoryId.startsWith("versiculos-biblicos")) {
    const source = JSON.parse(fs.readFileSync(path.join(ROOT, "content/sources/versiculos-rvr1960.json"), "utf8"));
    const verses = new Map(source.verses.map(verse => [verse.id, verse]));
    return deck.cards.map(card => {
      const verse = verses.get(card.sourceId);
      return card.direction === "text-to-reference"
        ? { prompt: verse.text, answer: verse.reference.replace(/\s+\d+.*$/, "") }
        : { prompt: verse.reference, answer: verse.text };
    });
  }
  return deck.cards.map(card => ({ prompt: card.prompt, answer: card.answer }));
}

test("Hazañas bíblicas conserva la referencia solo en el panel privado del anfitrión", { timeout: 15_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/hazanas-biblicas/cards.json"), "utf8"));
  const started = await server.post("/api/start", {
    players: ["Ada", "Rui"], category: "hazanas-biblicas", mode: "normal", durationSeconds: 20,
  });
  assert.equal(started.status, 200);
  await waitForStatus(server, "playing");
  const publicState = await server.get("/api/state");
  const privateState = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
  const currentCard = deck.cards.find((card) => card.prompt === publicState.body.prompt);
  assert.ok(currentCard, "la pista pública corresponde a una tarjeta del mazo");
  assert.equal(privateState.body.correctAnswer, currentCard.answer);
  assert.equal(privateState.body.answerReference, currentCard.reference);
  for (const secret of ["correctAnswer", "answerReference", "reference", "acceptedAnswers"]) {
    assert.equal(Object.hasOwn(publicState.body, secret), false, `la pantalla pública omite ${secret}`);
  }
  const hostCards = await server.get(`/api/host/decks/hazanas-biblicas/cards?key=${HOST_TOKEN}`);
  assert.equal(hostCards.status, 200);
  assert.equal(hostCards.body.cards.find((card) => card.id === currentCard.id).reference, currentCard.reference);
});

test("los siete mazos de texto completan pista privada, Pasar y Correcto sin filtrar respuestas", { timeout: 90_000 }, async (t) => {
  const server = await startIsolatedServer();
  t.after(() => server.close());
  const categories = [
    "versiculos-biblicos",
    "palabras-incompletas",
    "operaciones-matematicas",
    "numeros-romanos",
    "frases-peliculas",
    "refranes-dichos-incompletos",
    "himnos-coros-estrofa",
  ];
  const htmlResponse = await fetch(`${server.baseUrl}/`);
  const html = await htmlResponse.text();
  const screenScript = await (await fetch(`${server.baseUrl}/screen.js`)).text();
  const publicCatalog = await server.get("/api/decks");
  const catalogData = JSON.stringify(publicCatalog.body);
  assert.equal(publicCatalog.status, 200);

  for (const categoryId of categories) {
    const choices = expectedCards(categoryId);
    const expectedByPrompt = new Map(choices.map(card => [card.prompt, card.answer]));
    const summary = publicCatalog.body.categories.find(category => category.id === categoryId);
    const expectedTotal = categoryId === "frases-peliculas" ? 70 : ["operaciones-matematicas", "numeros-romanos", "refranes-dichos-incompletos"].includes(categoryId) ? 60 : 40;
    assert.equal(summary.totalCards, expectedTotal, `${categoryId} total`);
    assert.equal(summary.normalPlayable, true, `${categoryId} normal availability in isolated history`);
    assert.equal(Object.hasOwn(summary, "cards"), false, "public catalog contains summaries only");
    const unauthorizedCards = await server.get(`/api/host/decks/${categoryId}/cards`);
    assert.equal(unauthorizedCards.status, 403);

    const start = await server.post("/api/start", {
      players: ["Ada", "Rui"], category: categoryId, mode: "normal", durationSeconds: 5,
    });
    assert.equal(start.status, 200, `${categoryId} starts in Normal`);
    await waitForStatus(server, "playing");
    const publicBefore = await server.get("/api/state");
    const hostBefore = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
    assert.equal(publicBefore.body.cardType, "text");
    assert.ok(expectedByPrompt.has(publicBefore.body.prompt), `${categoryId} prompt matches source data`);
    if (publicBefore.body.prompt.length >= 6) {
      assert.equal(html.includes(publicBefore.body.prompt), false, `${categoryId} prompt is absent from initial HTML`);
      assert.equal(screenScript.includes(publicBefore.body.prompt), false, `${categoryId} prompt is absent from public JS`);
      assert.equal(catalogData.includes(JSON.stringify(publicBefore.body.prompt)), false, `${categoryId} prompt is absent from public catalog`);
    }
    assert.equal(hostBefore.body.correctAnswer, expectedByPrompt.get(publicBefore.body.prompt));
    if (categoryId === "himnos-coros-estrofa") {
      const hymn = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/himnos-coros-estrofa/cards.json"), "utf8")).cards.find(card => card.prompt === publicBefore.body.prompt);
      assert.equal(hostBefore.body.hymnContinuation, hymn.answer);
      assert.equal(hostBefore.body.correctAnswer, hymn.answer, "el panel del host recibe solo la estrofa esperada");
      assert.equal(Object.hasOwn(hostBefore.body, "hymnTitle"), false, "el panel no recibe texto extra del himno");
      assert.equal(Object.hasOwn(hostBefore.body, "hymnPublicText"), false, "el panel no recibe la pista pública como parte de la respuesta");
    }
    assert.equal(publicBefore.body.revealedAnswer, null);
    for (const secretKey of ["correctAnswer", "answer", "acceptedAnswers", "sourceId", "direction", "hymnTitle", "hymnContinuation", "hymnPublicText"]) {
      assert.equal(Object.hasOwn(publicBefore.body, secretKey), false, `${categoryId} public state omits ${secretKey}`);
    }
    if (hostBefore.body.correctAnswer.length >= 6) {
      assert.equal(catalogData.includes(JSON.stringify(hostBefore.body.correctAnswer)), false, `${categoryId} answers are absent from the public catalog`);
      assert.equal(html.includes(hostBefore.body.correctAnswer), false, `${categoryId} answer is absent from initial HTML`);
      assert.equal(screenScript.includes(hostBefore.body.correctAnswer), false, `${categoryId} answer is absent from public JS`);
    }

    const oldPrompt = publicBefore.body.prompt;
    const oldTurn = publicBefore.body.activePlayerIndex;
    const passed = await server.post("/api/action", { action: "pass" });
    assert.equal(passed.status, 200);
    const publicAfterPass = await server.get("/api/state");
    assert.equal(publicAfterPass.body.phase, "revealing", `${categoryId} Pasar enters the failure reveal`);
    assert.equal(publicAfterPass.body.revealOutcome, "pass", `${categoryId} outcome is marked as a failure`);
    assert.equal(publicAfterPass.body.prompt, oldPrompt, `${categoryId} keeps the failed prompt during the reveal`);
    assert.equal(publicAfterPass.body.revealedAnswer, expectedByPrompt.get(oldPrompt), `${categoryId} reveals the passed answer`);
    assert.equal(publicAfterPass.body.activePlayerIndex, oldTurn, `${categoryId} Pass preserves the turn`);
    assert.equal(Object.hasOwn(publicAfterPass.body, "correctAnswer"), false);
    await sleep(1_600);
    const nextAfterPass = await server.get("/api/state");
    assert.notEqual(nextAfterPass.body.prompt, oldPrompt, `${categoryId} Pass draws another clue after revealing`);
    assert.equal(nextAfterPass.body.activePlayerIndex, oldTurn, `${categoryId} Pass keeps the same player after advancing`);
    assert.equal(nextAfterPass.body.revealedAnswer, null);
    const usedAfterPass = (await server.get("/api/decks")).body.categories.find(category => category.id === categoryId);
    assert.equal(usedAfterPass.usedCards, 2, `${categoryId} start and Pasar persist separate card use`);
    const hostAfterPass = await server.get(`/api/host/state?key=${HOST_TOKEN}`);
    assert.equal(hostAfterPass.body.correctAnswer, expectedByPrompt.get(nextAfterPass.body.prompt));

    const correct = await server.post("/api/action", { action: "correct" });
    assert.equal(correct.status, 200);
    const publicRevealed = await server.get("/api/state");
    assert.equal(publicRevealed.body.phase, "revealing");
    assert.equal(publicRevealed.body.revealedAnswer, hostAfterPass.body.correctAnswer, `${categoryId} Correct reveals the answer`);
    assert.equal(Object.hasOwn(publicRevealed.body, "acceptedAnswers"), false);
    await sleep(900);
    const nextTurn = await server.get("/api/state");
    assert.equal(nextTurn.body.activePlayerIndex, 1, `${categoryId} Correct hands over the turn`);

    await waitForStatus(server, "finished");
    if (categoryId !== categories.at(-1)) assert.equal((await server.post("/api/new-game", {})).status, 200);
  }
});
