const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reservePort() {
  const listener = http.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startRenderModeServer(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "december-render-test-"));
  const usagePath = path.join(directory, "deck-usage.json");
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      COUNTDOWN_STEP_MS: "1",
      COUNTDOWN_LEAD_IN_MS: "0",
      PUBLIC_HOST_MODE: "true",
      PERSIST_DECK_USAGE: "false",
      DECK_USAGE_FILE: usagePath,
      NETLIFY_STATIC_MEDIA: "false",
    },
    stdio: "ignore",
  });

  t.after(async () => {
    if (child.exitCode === null) child.kill();
    if (child.exitCode === null) {
      await Promise.race([
        new Promise((resolve) => child.once("exit", resolve)),
        sleep(1_000),
      ]);
    }
    fs.rmSync(directory, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`El servidor Render terminó (código ${child.exitCode}).`);
    try {
      if ((await fetch(`${baseUrl}/api/state`)).ok) { ready = true; break; }
    } catch {}
    await sleep(50);
  }
  assert.equal(ready, true, "el servidor arranca en el puerto dinámico asignado y acepta conexiones externas");
  return { baseUrl, usagePath };
}

async function consumeStream(response) {
  const reader = response.body.getReader();
  let bytes = 0;
  let prefix = Buffer.alloc(0);
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (prefix.length < 8) prefix = Buffer.concat([prefix, Buffer.from(value).subarray(0, 8 - prefix.length)]);
  }
  return { bytes, prefix };
}

test("Render: Blueprint configura Node, build reproducible, arranque normal y una sola instancia", () => {
  const blueprint = fs.readFileSync(path.join(ROOT, "render.yaml"), "utf8");
  assert.match(blueprint, /^\s*- type: web\s*$/m);
  assert.match(blueprint, /^\s*runtime: node\s*$/m);
  assert.match(blueprint, /^\s*buildCommand: "npm run validate-content && npm test"\s*$/m);
  assert.match(blueprint, /^\s*startCommand: "npm start"\s*$/m);
  assert.match(blueprint, /^\s*healthCheckPath: \/api\/state\s*$/m);
  assert.match(blueprint, /^\s*numInstances: 1\s*$/m);
  assert.match(blueprint, /key: NODE_VERSION\s*\n\s*value: "24"/);
  assert.match(blueprint, /key: PUBLIC_HOST_MODE\s*\n\s*value: "true"/);
  assert.match(blueprint, /key: PERSIST_DECK_USAGE\s*\n\s*value: "false"/);
  assert.doesNotMatch(blueprint, /prepare-netlify-deploy/);
  assert.match(fs.readFileSync(path.join(ROOT, ".nvmrc"), "utf8").trim(), /^24(?:\.\d+\.\d+)?$/);
});

test("Render: las rutas, APIs, mazos, medios y audio funcionan con host público y estado en memoria", { timeout: 30_000 }, async (t) => {
  const { baseUrl, usagePath } = await startRenderModeServer(t);

  for (const route of ["/", "/screen", "/principalscreen"]) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200, `${route} conserva el alias de pantalla`);
    assert.match(await response.text(), /<title>Juego diciembre<\/title>/);
  }

  const hostPage = await fetch(`${baseUrl}/host`);
  assert.equal(hostPage.status, 200, "el host es público en esta configuración");
  assert.match(await hostPage.text(), /<title>Juego diciembre<\/title>/);

  const arcadePage = await fetch(`${baseUrl}/arcade?back=%2Fhost`);
  assert.equal(arcadePage.status, 200);
  assert.match(await arcadePage.text(), /<title>Neon Tower · Arcade<\/title>/);
  for (const route of ["/styles.css", "/screen.js", "/host.js", "/admin-card-list.js", "/game-setup.js", "/neon-tower.css", "/neon-tower.js", "/neon-tower-engine.js", "/favicon.png"]) {
    assert.equal((await fetch(`${baseUrl}${route}`)).status, 200, `${route} se sirve`);
  }

  const decksResponse = await fetch(`${baseUrl}/api/decks`);
  assert.equal(decksResponse.status, 200);
  const decks = await decksResponse.json();
  assert.equal(decks.categories.length, 55);
  const yugioh = decks.categories.find(category => category.id === "universo-yu-gi-oh");
  assert.equal(yugioh?.name, "Universo Yu-Gi-Oh");
  assert.equal(yugioh?.targetCards, 65);
  assert.equal(yugioh?.totalCards, 65);
  assert.equal(yugioh?.availableCards, 65);
  assert.equal(yugioh?.readiness, "ready");
  assert.equal(yugioh?.activationPending, false);
  assert.equal(yugioh?.normalPlayable, true);
  assert.equal(yugioh?.testPlayable, false);
  assert.equal(yugioh?.shuffleFixed, true);
  assert.equal((await fetch(`${baseUrl}/api/host/decks/universo-yu-gi-oh/cards`).then(response => response.json())).cards.length, 65);
  const firstGeneration = decks.categories.find(category => category.id === "pokemon-1ra-generacion");
  assert.equal(firstGeneration?.name, "Pokémon 1.ª generación");
  const fourthGeneration = decks.categories.find(category => category.id === "pokemon-4ta-generacion");
  assert.equal(fourthGeneration?.name, "Pokémon 4.ª generación");
  assert.equal(fourthGeneration?.readiness, "ready");
  assert.equal(fourthGeneration?.targetCards, 80);
  assert.equal(fourthGeneration?.totalCards, 80);
  assert.equal(fourthGeneration?.availableCards, 80);
  assert.equal(fourthGeneration?.normalPlayable, true);
  assert.equal(fourthGeneration?.testPlayable, false);
  const marvelCategory = decks.categories.find(item => item.id === "personajes-marvel");
  assert.equal(marvelCategory?.targetCards, 80);
  assert.equal(marvelCategory?.totalCards, 80);
  assert.equal(marvelCategory?.readiness, "ready");
  assert.equal(marvelCategory?.normalPlayable, true);
  assert.equal(marvelCategory?.testPlayable, false);
  const seriesCategory = decks.categories.find(item => item.id === "series");
  assert.equal(seriesCategory?.targetCards, 80);
  assert.equal(seriesCategory?.totalCards, 80);
  assert.equal(seriesCategory?.readiness, "ready");
  assert.equal(seriesCategory?.normalPlayable, true);
  assert.equal((await fetch(`${baseUrl}/api/host/decks/series/cards`).then(response => response.json())).cards.length, 80);
  const expertCategory = decks.categories.find(item => item.id === "pokemon-experto");
  assert.equal(expertCategory?.targetCards, 100);
  assert.equal(expertCategory?.totalCards, 100);
  assert.equal(expertCategory?.availableCards, 100);
  assert.equal(expertCategory?.readiness, "ready");
  assert.equal(expertCategory?.normalPlayable, true);
  assert.equal(expertCategory?.difficultyMode, "fixed");
  assert.equal(expertCategory?.shuffleFixed, true);
  assert.equal((await fetch(`${baseUrl}/api/host/decks/pokemon-experto/cards`).then(response => response.json())).cards.length, 100);
  const actorsCategory = decks.categories.find(item => item.id === "actores-actrices");
  assert.equal(actorsCategory?.targetCards, 40);
  assert.equal(actorsCategory?.totalCards, 40);
  assert.equal(actorsCategory?.normalPlayable, true);
  assert.equal(actorsCategory?.difficultyMode, "fixed");
  assert.equal((await fetch(`${baseUrl}/api/host/decks/actores-actrices/cards`).then(response => response.json())).cards.length, 40);
  const residentCategory = decks.categories.find(item => item.id === "universo-resident");
  assert.equal(residentCategory?.name, "Universo Resident Evil");
  assert.equal(residentCategory?.readiness, "ready");
  assert.equal(residentCategory?.totalCards, 40);
  assert.equal(residentCategory?.normalPlayable, true);
  const residentResponse = await fetch(`${baseUrl}/api/host/decks/universo-resident/cards`);
  assert.equal(residentResponse.status, 200);
  assert.equal((await residentResponse.json()).cards.length, 40);

  const soundsCategory = decks.categories.find(item => item.id === "sonidos-populares");
  assert.equal(soundsCategory?.name, "Sonidos Populares");
  assert.equal(soundsCategory?.section, "Música");
  assert.equal(soundsCategory?.readiness, "ready");
  assert.equal(soundsCategory?.activationPending, false);
  assert.equal(soundsCategory?.gameMode, "free-for-all");
  assert.equal(soundsCategory?.normalPlayable, false);
  assert.equal(soundsCategory?.testPlayable, false);
  assert.equal(soundsCategory?.freeForAllPlayable, true);
  assert.equal(soundsCategory?.totalCards, 70);
  const soundsResponse = await fetch(`${baseUrl}/api/host/decks/sonidos-populares/cards`);
  assert.equal(soundsResponse.status, 200);
  const soundCards = (await soundsResponse.json()).cards;
  assert.equal(soundCards.length, 70);
  assert.ok(soundCards.every(card => card.type === "audio" && card.audioFile && card.answer));

  const marioCategory = decks.categories.find(item => item.id === "mario-bros");
  assert.equal(marioCategory?.name, "Universo Mario Bros");
  assert.equal(marioCategory?.section, "Universos");
  assert.equal(marioCategory?.readiness, "ready");
  assert.equal(marioCategory?.normalPlayable, true);
  assert.equal(marioCategory?.totalCards, 60);
  const marioResponse = await fetch(`${baseUrl}/api/host/decks/mario-bros/cards`);
  assert.equal(marioResponse.status, 200);
  assert.equal((await marioResponse.json()).cards.length, 60);
  const fourthGenerationDeck = await fetch(`${baseUrl}/api/host/decks/pokemon-4ta-generacion/cards`).then(response => response.json());
  assert.equal(fourthGenerationDeck.cards.length, 80);
  assert.equal((await fetch(`${baseUrl}/api/host/state`)).status, 200);
  const deckCardsResponse = await fetch(`${baseUrl}/api/host/decks/animales/cards`);
  assert.equal(deckCardsResponse.status, 200);
  const deckCards = await deckCardsResponse.json();

  const wrongModeStart = await fetch(`${baseUrl}/api/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ players: ["Ada", "Rui"], category: "sonidos-populares", mode: "normal", durationSeconds: 40 }),
  });
  assert.equal(wrongModeStart.status, 409, "el modo Normal no puede iniciar un mazo reservado para audio");
  assert.match((await wrongModeStart.json()).error, /Batalla por equipos/i);

  const start = await fetch(`${baseUrl}/api/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ players: ["Ada", "Rui"], category: "animales", mode: "normal", durationSeconds: 40 }),
  });
  assert.equal(start.status, 200, await start.text());
  await sleep(20);
  const publicState = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
  const hostState = await fetch(`${baseUrl}/api/host/state`).then((response) => response.json());
  assert.equal(publicState.status, "playing");
  assert.equal(publicState.revealedAnswer, null, "la respuesta continúa privada antes de revelarla");
  assert.ok(hostState.correctAnswer);
  assert.ok(publicState.image.src.startsWith("/media/animales/"));
  const currentCard = deckCards.cards.find((card) => card.image === publicState.image.src);
  assert.equal(currentCard?.difficulty, "easy", "una partida nueva debe empezar con una tarjeta fácil");

  const deckImage = await fetch(`${baseUrl}${publicState.image.src}`);
  assert.equal(deckImage.status, 200);
  assert.equal(deckImage.headers.get("content-type"), "image/png");
  const deckImageStream = await consumeStream(deckImage);
  const deckImageFile = path.join(ROOT, "content", "decks", "animales", path.posix.basename(publicState.image.src));
  assert.equal(deckImageStream.bytes, fs.statSync(deckImageFile).size);
  assert.deepEqual(deckImageStream.prefix, Buffer.from("89504e470d0a1a0a", "hex"));

  const sharedImage = await fetch(`${baseUrl}/media/shared-asset-001.png`);
  assert.equal(sharedImage.status, 200);
  assert.equal(sharedImage.headers.get("content-type"), "image/png");
  assert.equal((await consumeStream(sharedImage)).bytes, fs.statSync(path.join(ROOT, "public", "media", "shared-asset-001.png")).size);

  const sound = await fetch(`${baseUrl}/sounds/wrong_answer.mp3`);
  assert.equal(sound.status, 200);
  assert.equal(sound.headers.get("content-type"), "audio/mpeg");
  assert.ok((await consumeStream(sound)).bytes > 44);
  assert.equal(fs.existsSync(usagePath), false, "el estado de uso no se escribe en disco");
});
