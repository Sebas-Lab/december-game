const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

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
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "december-audio-"));
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      PUBLIC_HOST_MODE: "true",
      PERSIST_DECK_USAGE: "false",
      DECK_USAGE_FILE: path.join(tempDir, "deck-usage.json"),
      COUNTDOWN_STEP_MS: "1",
      COUNTDOWN_LEAD_IN_MS: "0",
    },
    stdio: "ignore",
  });
  const stop = async () => {
    if (child.exitCode === null) child.kill();
    if (child.exitCode === null) await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(1_000)]);
    fs.rmSync(tempDir, { recursive: true, force: true });
  };
  t.after(stop);
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`El servidor de audio terminó con ${child.exitCode}.`);
    try {
      if ((await fetch(`${baseUrl}/api/state`)).ok) { ready = true; break; }
    } catch {}
    await sleep(50);
  }
  assert.equal(ready, true, "el servidor local quedó disponible");
  return { baseUrl, stop };
}

const AUDIO_DECKS = [
  { id: "letra-de-canciones", file: "canciones", count: 80 },
  { id: "sonidos-populares", file: "sonidos-populares", count: 70 },
];

test("Canciones y Sonidos Populares enlazan 150 MP3/M4A existentes con títulos y respuestas coherentes", () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "content/catalog.json"), "utf8"));
  let total = 0;
  for (const expected of AUDIO_DECKS) {
    const category = catalog.categories.find((item) => item.id === expected.id);
    assert.equal(category?.gameMode, "free-for-all");
    assert.equal(category?.activationPending, undefined);
    assert.equal(category?.targetCards, expected.count);
    const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content", category.deckFile), "utf8"));
    assert.equal(deck.cards.length, expected.count);
    const ids = new Set();
    const files = new Set();
    for (const card of deck.cards) {
      assert.equal(card.type, "audio");
      assert.ok(card.id && !ids.has(card.id), `${card.id} debe ser único`);
      assert.ok(card.audioFile && !files.has(card.audioFile), `${card.audioFile} debe ser único`);
      ids.add(card.id);
      files.add(card.audioFile);
      const audioPath = path.join(ROOT, "content", "decks", expected.file, card.audioFile);
      assert.ok(fs.existsSync(audioPath) && fs.statSync(audioPath).isFile(), `${card.id}: existe ${card.audioFile}`);
      assert.ok(fs.statSync(audioPath).size > 1_000, `${card.id}: el clip no está vacío`);
      assert.ok(card.title && card.answer, `${card.id}: debe tener título y respuesta`);
      assert.ok(path.basename(card.audioFile, path.extname(card.audioFile)), `${card.id}: tiene nombre de archivo de audio`);
      if (expected.id === "letra-de-canciones") {
        assert.ok(card.artist, `${card.id}: falta artista`);
        assert.equal(card.answer, `${card.title} — ${card.artist}`, `${card.id}: la respuesta combina título y artista`);
      } else {
        assert.equal(card.answer, card.title, `${card.id}: la respuesta coincide con el nombre completo del sonido`);
        const [initial, ...rest] = Array.from(card.title);
        assert.equal(card.title, initial.toLocaleUpperCase("es") + rest.join("").toLocaleLowerCase("es"), `${card.id}: usa mayúscula inicial y minúsculas después`);
      }
    }
    if (expected.id === "sonidos-populares") {
      const audioFiles = fs.readdirSync(path.join(ROOT, "content", "decks", expected.file)).filter((name) => [".mp3", ".m4a"].includes(path.extname(name).toLowerCase())).sort();
      assert.deepEqual([...files].sort(), audioFiles, "cada archivo nuevo o existente aparece exactamente una vez en el mazo");
    }
    total += deck.cards.length;
  }
  assert.equal(total, 150);
});

test("los M4A de Sonidos Populares se sirven con MIME correcto en rutas neutrales", { timeout: 20_000 }, async (t) => {
  const { baseUrl } = await startServer(t);
  const deck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks/sonidos-populares/cards.json"), "utf8"));
  const m4aCards = deck.cards.map((card, index) => ({ card, index })).filter(({ card }) => card.audioFile.endsWith(".m4a"));
  assert.ok(m4aCards.length >= 1);
  for (const { card, index } of m4aCards) {
    const number = String(index + 1).padStart(3, "0");
    const response = await fetch(`${baseUrl}/audio/sonidos-populares/track-${number}.m4a`);
    assert.equal(response.status, 200, card.id);
    assert.equal(response.headers.get("content-type"), "audio/mp4", card.id);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(bytes, fs.readFileSync(path.join(ROOT, "content/decks/sonidos-populares", card.audioFile)), card.id);
    assert.equal((await fetch(`${baseUrl}/audio/sonidos-populares/track-${number}.mp3`)).status, 404, `${card.id} no se sirve con extensión incorrecta`);
    const ranged = await fetch(`${baseUrl}/audio/sonidos-populares/track-${number}.m4a`, { headers: { Range: "bytes=0-1023" } });
    assert.equal(ranged.status, 206, `${card.id}: el reproductor puede solicitar fragmentos`);
    assert.equal(ranged.headers.get("accept-ranges"), "bytes", card.id);
    assert.equal(ranged.headers.get("content-range"), `bytes 0-1023/${bytes.length}`, card.id);
    assert.deepEqual(Buffer.from(await ranged.arrayBuffer()), bytes.subarray(0, 1024), card.id);
  }
  const mp3Index = deck.cards.findIndex((card) => card.audioFile.endsWith(".mp3"));
  const mp3Range = await fetch(`${baseUrl}/audio/sonidos-populares/track-${String(mp3Index + 1).padStart(3, "0")}.mp3`, { headers: { Range: "bytes=0-1023" } });
  assert.equal(mp3Range.status, 206, "los MP3 también permiten reproducción por rangos");
  assert.equal(mp3Range.headers.get("content-type"), "audio/mpeg");
  assert.equal(Buffer.from(await mp3Range.arrayBuffer()).length, 1024);
});

for (const expected of AUDIO_DECKS) {
  test(`${expected.id}: reproducción neutral, privacidad y controles host sin reloj ni puntuación`, { timeout: 20_000 }, async (t) => {
    const { baseUrl } = await startServer(t);
    const catalog = await fetch(`${baseUrl}/api/decks`).then((response) => response.json());
    const summary = catalog.categories.find((item) => item.id === expected.id);
    assert.equal(summary?.readiness, "ready");
    assert.equal(summary?.availableForGameModes, true);
    assert.equal(summary?.freeForAllPlayable, true);
    assert.equal(summary?.normalPlayable, false);
    assert.equal(summary?.testPlayable, false);
    const nonAudioStart = await fetch(`${baseUrl}/api/start`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: expected.id, mode: "normal", players: ["Ada", "Rui"], durationSeconds: 45 }),
    });
    assert.equal(nonAudioStart.status, 409);
    assert.match((await nonAudioStart.json()).error, /Batalla por equipos/i);

    const started = await fetch(`${baseUrl}/api/start`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: expected.id, mode: "free-for-all", players: [], durationSeconds: 0 }),
    });
    const startBody = await started.json();
    assert.equal(started.status, 200, JSON.stringify(startBody));
    let hostStart = startBody;
    for (let attempt = 0; hostStart.status === "countdown" && attempt < 100; attempt++) {
      await sleep(20);
      hostStart = await fetch(`${baseUrl}/api/host/state`).then((response) => response.json());
    }
    assert.equal(hostStart.status, "playing", "el audio aparece tras el countdown");
    assert.equal(hostStart.mode, "free-for-all");
    assert.equal(hostStart.durationSeconds, 0);
    assert.deepEqual(hostStart.players, []);
    assert.equal(hostStart.audioPlaySequence, 1);
    assert.equal(hostStart.totalCards, expected.count);
    assert.ok(hostStart.cardsUsed >= 1, "el host conoce cuántas tarjetas lleva usadas");
    assert.match(hostStart.audioUrl, new RegExp(`^/audio/${expected.id}/track-\\d{3}\\.(?:mp3|m4a)$`));
    assert.ok(hostStart.audioTitle && hostStart.correctAnswer, "el host recibe la respuesta esperada");
    if (expected.id === "letra-de-canciones") assert.ok(hostStart.audioArtist);

    const publicState = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
    assert.equal(publicState.audioUrl, hostStart.audioUrl);
    assert.equal(publicState.audioPlaySequence, 1);
    assert.equal(publicState.cardType, "audio");
    assert.equal(publicState.revealedAnswer, null);
    for (const privateField of ["correctAnswer", "answer", "audioTitle", "audioArtist", "title", "artist", "audioFile"]) {
      assert.equal(Object.hasOwn(publicState, privateField), false, `la pantalla no recibe ${privateField}`);
    }

    const trackNumber = hostStart.audioUrl.match(/track-(\d{3})/)[1];
    const sourceDeck = JSON.parse(fs.readFileSync(path.join(ROOT, "content/decks", expected.file, "cards.json"), "utf8"));
    const card = sourceDeck.cards.find((item) => item.id.endsWith(`-${trackNumber}`));
    assert.ok(card);
    const routeResponse = await fetch(`${baseUrl}${hostStart.audioUrl}`);
    assert.equal(routeResponse.status, 200);
    assert.equal(routeResponse.headers.get("content-type"), path.extname(card.audioFile).toLowerCase() === ".m4a" ? "audio/mp4" : "audio/mpeg");
    const routedBytes = Buffer.from(await routeResponse.arrayBuffer());
    const sourceBytes = fs.readFileSync(path.join(ROOT, "content/decks", expected.file, card.audioFile));
    assert.equal(routedBytes.length, sourceBytes.length, "la ruta sirve el clip de audio completo");
    assert.deepEqual(routedBytes.subarray(0, 16), sourceBytes.subarray(0, 16), "la ruta sirve el archivo asociado a la tarjeta");

    await sleep(1_050);
    const polled = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
    assert.equal(polled.status, "playing", "el modo no termina por tiempo");
    assert.equal(polled.audioUrl, hostStart.audioUrl, "el polling no cambia de clip automáticamente");
    assert.equal(polled.audioPlaySequence, 1, "el polling no solicita reproducir el mismo clip otra vez");

    const repeat = await fetch(`${baseUrl}/api/action`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "repeat-audio" }),
    });
    assert.equal(repeat.status, 200);
    const repeatedState = await repeat.json();
    assert.equal(repeatedState.audioUrl, hostStart.audioUrl);
    assert.equal(repeatedState.audioPlaySequence, 2, "Repetir genera una nueva orden de reproducción para la misma tarjeta");

    const pass = await fetch(`${baseUrl}/api/action`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pass", actionId: "audio-pass-once" }),
    });
    assert.equal(pass.status, 200);
    const passReveal = await pass.json();
    assert.equal(passReveal.audioUrl, hostStart.audioUrl, "la tarjeta no cambia mientras se revela la respuesta");
    assert.equal(passReveal.phase, "revealing");
    assert.equal(passReveal.revealOutcome, "pass");
    const publicPassReveal = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
    assert.equal(publicPassReveal.revealedAnswer, passReveal.correctAnswer, "Pasar revela la respuesta pública");
    await sleep(850);
    const passedState = await fetch(`${baseUrl}/api/host/state`).then((response) => response.json());
    assert.notEqual(passedState.audioUrl, hostStart.audioUrl, "el siguiente clip aparece después de mostrar la respuesta");
    assert.equal(passedState.phase, "turn");
    assert.equal(passedState.audioPlaySequence, 3);

    const correct = await fetch(`${baseUrl}/api/action`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "correct" }),
    });
    assert.equal(correct.status, 200);
    const revealed = await correct.json();
    const publicReveal = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
    assert.equal(publicReveal.phase, "revealing");
    assert.equal(publicReveal.revealedAnswer, revealed.correctAnswer, "Correcto revela título/respuesta solo durante un intervalo breve");
    assert.deepEqual(publicReveal.players, [], "no hay marcador ni ganadores");
    await sleep(950);
    const advanced = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
    assert.equal(advanced.status, "playing");
    assert.equal(advanced.phase, "turn");
    assert.equal(advanced.revealedAnswer, null);
    assert.notEqual(advanced.audioUrl, passedState.audioUrl, "tras la revelación aparece el siguiente clip");
    assert.equal(advanced.audioPlaySequence, 4);
  });
}
