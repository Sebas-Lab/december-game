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

async function createAudioServer(t) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "december-audio-sync-"));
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
  t.after(async () => {
    if (child.exitCode === null) child.kill();
    if (child.exitCode === null) await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(1_000)]);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`El servidor terminó con ${child.exitCode}.`);
    try {
      if ((await fetch(`${baseUrl}/api/state`)).ok) { ready = true; break; }
    } catch {}
    await sleep(50);
  }
  assert.equal(ready, true, "el servidor aislado quedó disponible");

  async function request(route, payload) {
    const response = await fetch(`${baseUrl}${route}`, payload === undefined ? {} : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let body;
    try { body = await response.json(); } catch { body = null; }
    return { status: response.status, body };
  }

  async function waitForState(predicate, timeoutMs = 6_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const state = await request("/api/state");
      if (predicate(state.body)) return state.body;
      await sleep(20);
    }
    throw new Error("El servidor no alcanzó el estado esperado.");
  }

  async function startDuel(durationSeconds = 45) {
    const started = await request("/api/start", {
      gameMode: "duel", category: "letra-de-canciones", players: ["Ada", "Rui"], durationSeconds,
    });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    const state = await waitForState((next) => next.status === "playing");
    assert.equal(state.cardType, "audio");
    assert.equal(state.phase, "listening");
    return state;
  }

  const playbackTimestamps = new Map();
  function playbackPayload(state, event, playbackId, { clientId = "screen-one", sequence = state.audioPlaySequence } = {}) {
    const key = `${state.gameId}:${sequence}:${clientId}:${playbackId}`;
    if (!playbackTimestamps.has(key)) playbackTimestamps.set(key, Date.now());
    return { gameId: state.gameId, sequence, playbackId, playbackStartedAt: playbackTimestamps.get(key), clientId, event };
  }

  return { baseUrl, request, waitForState, startDuel, playbackPayload };
}

test("1v1 no consume tiempo antes del evento ended y aplica mínimo de escucha de tres segundos", { timeout: 12_000 }, async (t) => {
  const server = await createAudioServer(t);
  const first = await server.startDuel(45);
  assert.equal(first.audioPlaybackStatus, "pending");
  assert.equal(first.players[0].remainingSeconds, 45);

  const started = await server.request("/api/audio-playback", server.playbackPayload(first, "started", "short-clip"));
  assert.equal(started.status, 200);
  assert.equal(started.body.accepted, true);
  assert.equal(Object.hasOwn(started.body.state, "correctAnswer"), false, "el evento público de reproducción no filtra la respuesta");
  await sleep(1_050);
  const ended = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "short-clip"));
  assert.equal(ended.body.accepted, true);
  const waiting = await server.waitForState((state) => state.audioPlaybackStatus === "ended");
  assert.equal(waiting.phase, "listening");
  assert.equal(waiting.players[0].remainingSeconds, 45, "un clip corto no reduce el reloj durante la espera mínima");

  const resumed = await server.waitForState((state) => state.audioPlaybackStatus === "complete", 2_500);
  assert.equal(resumed.phase, "turn");
  assert.equal(resumed.players[0].remainingSeconds, 45);
  const duplicateEnd = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "short-clip"));
  assert.equal(duplicateEnd.body.accepted, true);
  assert.equal(duplicateEnd.body.state.phase, "turn", "ended repetido no vuelve a pausar o reiniciar el reloj");
  assert.equal(duplicateEnd.body.state.players[0].remainingSeconds, 45);
  await sleep(1_150);
  assert.ok((await server.request("/api/state")).body.players[0].remainingSeconds < 45);
});

test("un clip largo debe emitir ended antes de que arranque el reloj", { timeout: 12_000 }, async (t) => {
  const server = await createAudioServer(t);
  const first = await server.startDuel(45);
  await server.request("/api/audio-playback", server.playbackPayload(first, "started", "long-clip"));
  await sleep(5_050);
  const beforeEnded = await server.request("/api/state");
  assert.equal(beforeEnded.body.phase, "listening", "el reloj no comienza por una duración estimada ni por polling");
  assert.equal(beforeEnded.body.players[0].remainingSeconds, 45);

  const ended = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "long-clip"));
  assert.equal(ended.body.accepted, true);
  const resumed = await server.waitForState((state) => state.phase === "turn");
  assert.equal(resumed.players[0].remainingSeconds, 45, "los 45 segundos se conservan al terminar la escucha");
  await sleep(1_100);
  assert.ok((await server.request("/api/state")).body.players[0].remainingSeconds < 45);
});

test("Repetir restaura el mismo clip desde cero y pausa/reanuda el reloj conservado", { timeout: 15_000 }, async (t) => {
  const server = await createAudioServer(t);
  const first = await server.startDuel(45);
  await server.request("/api/audio-playback", server.playbackPayload(first, "started", "first-play"));
  await sleep(3_050);
  await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "first-play"));
  await server.waitForState((state) => state.phase === "turn");
  await sleep(1_100);
  const beforeRepeat = await server.request("/api/state");
  const remaining = beforeRepeat.body.players[0].remainingSeconds;
  assert.ok(remaining < 45);

  const repeat = await server.request("/api/action", { action: "repeat-audio", actionId: "repeat-pauses-clock" });
  assert.equal(repeat.status, 200);
  assert.equal(repeat.body.audioUrl, first.audioUrl);
  assert.equal(repeat.body.phase, "listening");
  assert.equal(repeat.body.players[0].remainingSeconds, remaining);
  assert.equal(repeat.body.activePlayerIndex, first.activePlayerIndex);
  const restarted = await server.request("/api/audio-playback", server.playbackPayload(repeat.body, "started", "repeat-play"));
  assert.equal(restarted.body.accepted, true);
  await sleep(3_050);
  await server.request("/api/audio-playback", server.playbackPayload(repeat.body, "ended", "repeat-play"));
  const resumed = await server.waitForState((state) => state.phase === "turn");
  assert.equal(resumed.players[0].remainingSeconds, remaining, "el tiempo se reanuda desde el valor guardado");
  assert.equal(resumed.audioUrl, first.audioUrl);
  assert.equal(resumed.activePlayerIndex, first.activePlayerIndex);
  await sleep(1_100);
  assert.ok((await server.request("/api/state")).body.players[0].remainingSeconds < remaining);
});

test("eventos duplicados o de otra pestaña no finalizan dos veces; los errores permiten retry", { timeout: 12_000 }, async (t) => {
  const server = await createAudioServer(t);
  const first = await server.startDuel(45);
  const ownerPayload = server.playbackPayload(first, "started", "owner-play", { clientId: "tv-tab-a" });
  const started = await server.request("/api/audio-playback", ownerPayload);
  assert.equal(started.body.accepted, true);
  const duplicateStart = await server.request("/api/audio-playback", ownerPayload);
  assert.equal(duplicateStart.body.state.version, started.body.state.version, "repetir started no reinicia el tiempo de escucha");

  const secondaryStarted = await server.request("/api/audio-playback", server.playbackPayload(first, "started", "secondary-play", { clientId: "tv-tab-b" }));
  assert.equal(secondaryStarted.body.accepted, false, "otra pestaña no toma el control de una reproducción activa");
  const secondaryEnd = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "secondary-play", { clientId: "tv-tab-b" }));
  assert.equal(secondaryEnd.body.accepted, false);

  const error = await server.request("/api/audio-playback", server.playbackPayload(first, "error", "owner-play", { clientId: "tv-tab-a" }));
  assert.equal(error.body.audioPlaybackStatus, "error");
  assert.equal(error.body.state.players[0].remainingSeconds, 45, "el error no libera el reloj");
  const duplicateError = await server.request("/api/audio-playback", server.playbackPayload(first, "error", "owner-play", { clientId: "tv-tab-a" }));
  assert.equal(duplicateError.body.state.version, error.body.state.version, "el sondeo/error repetido es idempotente");

  const repeated = await server.request("/api/action", { action: "repeat-audio", actionId: "host-retry" });
  assert.equal(repeated.body.audioPlaybackStatus, "pending");
  const staleEnded = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "owner-play", { clientId: "tv-tab-a" }));
  assert.equal(staleEnded.status, 409, "un evento de la secuencia previa no cambia la nueva tarjeta/reproducción");
  const retryStart = await server.request("/api/audio-playback", server.playbackPayload(repeated.body, "started", "retry-play", { clientId: "tv-tab-a" }));
  assert.equal(retryStart.body.accepted, true, "el host puede repetir para recuperar el audio");
  await sleep(3_050);
  await server.request("/api/audio-playback", server.playbackPayload(repeated.body, "ended", "retry-play", { clientId: "tv-tab-a" }));
  const resumed = await server.waitForState((state) => state.phase === "turn");
  assert.equal(resumed.players[0].remainingSeconds, 45);
});

test("Correcto, Pasar y Repetir responden antes de ended y descartan callbacks de audio anteriores", { timeout: 12_000 }, async (t) => {
  const server = await createAudioServer(t);
  const first = await server.startDuel(45);
  await server.request("/api/audio-playback", server.playbackPayload(first, "started", "first-play"));
  const correct = await server.request("/api/action", { action: "correct" });
  assert.equal(correct.status, 200, "Correcto se registra mientras sigue sonando el clip");
  assert.equal(correct.body.phase, "revealing");
  const endedAfterCorrect = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "first-play"));
  assert.equal(endedAfterCorrect.status, 409, "el ended atrasado no modifica la respuesta revelada");

  const next = await server.waitForState((state) => state.audioPlaySequence > first.audioPlaySequence && state.phase === "listening");
  assert.notEqual(next.audioUrl, first.audioUrl, "la ronda avanza a otra pista de audio");
  await server.request("/api/audio-playback", server.playbackPayload(next, "started", "second-play"));
  const repeated = await server.request("/api/action", { action: "repeat-audio" });
  assert.equal(repeated.status, 200, "Repetir funciona antes de que termine el segundo clip");
  assert.equal(repeated.body.currentCardId, next.currentCardId, "Repetir conserva la tarjeta");
  assert.equal(repeated.body.audioPlaySequence, next.audioPlaySequence + 1);
  const endedAfterRepeat = await server.request("/api/audio-playback", server.playbackPayload(next, "ended", "second-play"));
  assert.equal(endedAfterRepeat.status, 409, "el ended de la reproducción anterior no finaliza el reintento");

  await server.request("/api/audio-playback", server.playbackPayload(repeated.body, "started", "repeat-play"));
  const passed = await server.request("/api/action", { action: "pass" });
  assert.equal(passed.status, 200, "Pasar responde antes de que termine el audio repetido");
  assert.equal(passed.body.phase, "revealing");
  const endedAfterPass = await server.request("/api/audio-playback", server.playbackPayload(repeated.body, "ended", "repeat-play"));
  assert.equal(endedAfterPass.status, 409, "el callback tardío no cambia la tarjeta ni el turno durante la revelación");
});

test("Correcto durante audio en Por intentos suma el punto sin esperar ended", { timeout: 10_000 }, async (t) => {
  const server = await createAudioServer(t);
  const started = await server.request("/api/start", {
    gameMode: "attempts", category: "sonidos-populares", players: ["Ada", "Rui"], maxAttempts: 2, pointsToWin: 7,
  });
  assert.equal(started.status, 200);
  const audio = await server.waitForState((state) => state.status === "playing" && state.cardType === "audio");
  await server.request("/api/audio-playback", server.playbackPayload(audio, "started", "attempts-playing"));
  const correct = await server.request("/api/action", { action: "correct" });
  assert.equal(correct.status, 200);
  assert.equal(correct.body.phase, "revealing");
  assert.equal(correct.body.players[0].score, 1);
  const stale = await server.request("/api/audio-playback", server.playbackPayload(audio, "ended", "attempts-playing"));
  assert.equal(stale.status, 409);
});

test("Recibir Pasar durante audio en Batalla por equipos lo revela sin esperar ended", { timeout: 10_000 }, async (t) => {
  const server = await createAudioServer(t);
  const started = await server.request("/api/start", { gameMode: "free-for-all", category: "sonidos-populares" });
  assert.equal(started.status, 200);
  const audio = await server.waitForState((state) => state.status === "playing" && state.cardType === "audio");
  await server.request("/api/audio-playback", server.playbackPayload(audio, "started", "ffa-playing"));
  const passed = await server.request("/api/action", { action: "pass", actionId: "ffa-pass-during-audio" });
  assert.equal(passed.status, 200);
  assert.equal(passed.body.phase, "revealing");
  const stale = await server.request("/api/audio-playback", server.playbackPayload(audio, "ended", "ffa-playing"));
  assert.equal(stale.status, 409);
});

test("recargar la pantalla reinicia la escucha del mismo audio sin aceptar el ended de la pestaña anterior", { timeout: 10_000 }, async (t) => {
  const server = await createAudioServer(t);
  const first = await server.startDuel(45);
  await server.request("/api/audio-playback", server.playbackPayload(first, "started", "before-reload", { clientId: "same-screen-session" }));
  await sleep(1_050);

  const reloadedStart = await server.request("/api/audio-playback", server.playbackPayload(first, "started", "after-reload", { clientId: "same-screen-session" }));
  assert.equal(reloadedStart.body.accepted, true);
  assert.equal(reloadedStart.body.state.phase, "listening");
  assert.equal(reloadedStart.body.state.players[0].remainingSeconds, 45);
  const staleStart = await server.request("/api/audio-playback", server.playbackPayload(first, "started", "before-reload", { clientId: "same-screen-session" }));
  assert.equal(staleStart.body.accepted, false, "un started atrasado no reemplaza la reproducción recargada");
  const staleEnd = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "before-reload", { clientId: "same-screen-session" }));
  assert.equal(staleEnd.body.accepted, false, "el callback tardío de la instancia anterior se descarta");
  assert.equal((await server.request("/api/state")).body.players[0].remainingSeconds, 45);

  await sleep(1_100);
  const currentEnd = await server.request("/api/audio-playback", server.playbackPayload(first, "ended", "after-reload", { clientId: "same-screen-session" }));
  assert.equal(currentEnd.body.accepted, true);
  const resumed = await server.waitForState((state) => state.phase === "turn", 2_500);
  assert.equal(resumed.players[0].remainingSeconds, 45, "la recarga no consume tiempo de respuesta");
});

test("Todos contra todos y Por intentos reproducen audio sin crear relojes", { timeout: 12_000 }, async (t) => {
  const server = await createAudioServer(t);
  const ffaStart = await server.request("/api/start", { gameMode: "free-for-all", category: "sonidos-populares" });
  assert.equal(ffaStart.status, 200);
  const ffa = await server.waitForState((state) => state.gameMode === "free-for-all" && state.status === "playing");
  assert.equal(ffa.cardType, "audio");
  const ffaPlay = await server.request("/api/audio-playback", server.playbackPayload(ffa, "started", "ffa-play"));
  assert.equal(ffaPlay.body.accepted, true);
  await server.request("/api/audio-playback", server.playbackPayload(ffa, "ended", "ffa-play"));
  assert.equal((await server.request("/api/state")).body.durationSeconds, 0);
  await server.request("/api/action", { action: "end-game", actionId: "end-ffa" });
  await server.waitForState((state) => state.status === "finished");
  await server.request("/api/new-game", {});

  const attemptStart = await server.request("/api/start", {
    gameMode: "attempts", category: "sonidos-populares", players: ["Ada", "Rui"], maxAttempts: 2, pointsToWin: 7,
  });
  assert.equal(attemptStart.status, 200);
  const attempts = await server.waitForState((state) => state.gameMode === "attempts" && state.status === "playing");
  const attemptPlay = await server.request("/api/audio-playback", server.playbackPayload(attempts, "started", "attempt-play"));
  assert.equal(attemptPlay.body.accepted, true);
  await server.request("/api/audio-playback", server.playbackPayload(attempts, "ended", "attempt-play"));
  const attemptsAfter = await server.request("/api/state");
  assert.equal(attemptsAfter.body.gameMode, "attempts");
  assert.equal(attemptsAfter.body.durationSeconds, 0);
  assert.deepEqual(attemptsAfter.body.players.map((player) => [player.score, player.attemptsRemaining]), [[0, 2], [0, 2]]);
});
