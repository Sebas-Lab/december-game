const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { DleService } = require("../lib/dle");

const ROOT = path.resolve(__dirname, "..");
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, "content/dle/datasets.json"), "utf8"));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeService(random = () => 0) {
  let now = 1_000;
  return { service: new DleService(DATA, { now: () => now, random }), setNow: (value) => { now = value; } };
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function startServer(t) {
  const port = await freePort();
  const token = "dle-test-host-token";
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), HOST_TOKEN: token, PUBLIC_HOST_MODE: "false", PERSIST_DECK_USAGE: "false" },
    stdio: "ignore",
  });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { await fetch(`${base}/api/state`); return { base, token }; }
    catch { await wait(40); }
  }
  throw new Error("El servidor local de prueba no arrancó.");
}

async function request(base, route, body, token = "") {
  const response = await fetch(`${base}${route}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(token ? { "x-host-token": token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  let result;
  try { result = await response.json(); } catch { result = null; }
  return { status: response.status, body: result };
}

test("la base DLE declara metas futuras y conserva solo muestras pequeñas reutilizables", () => {
  const service = new DleService(DATA);
  const catalog = service.catalog();
  assert.deepEqual(catalog.map((game) => game.id), ["loldle", "pokemondle", "bibliadle"]);
  assert.deepEqual(catalog.map((game) => [game.targetCount, game.maximumCount, game.sampleCount]), [[60, 60, 3], [60, 60, 3], [40, 60, 3]]);
  assert.ok(catalog.every((game) => game.sampleOnly));
  assert.ok(catalog.every((game) => !Object.hasOwn(game, "entries")));
});

test("LoLdle comparte comparaciones de atributos y el primer intento correcto revela y termina", () => {
  const { service } = makeService();
  service.select("loldle");
  const started = service.start();
  assert.equal(started.status, "playing");
  assert.equal(started.answer, null);
  assert.equal(Object.hasOwn(started, "players"), false);
  assert.equal(Object.hasOwn(started, "score"), false);
  const wrong = service.submitGuess("Garen");
  assert.equal(wrong.status, "playing");
  assert.equal(wrong.answer, null);
  assert.equal(wrong.guesses[0].name, "Garen");
  assert.equal(wrong.guesses[0].feedback.length, 5);
  assert.equal(wrong.guesses[0].feedback.find((field) => field.fieldId === "range").result, "higher");
  assert.equal(wrong.guesses[0].feedback.find((field) => field.fieldId === "range").mark, "↑");
  assert.throws(() => service.submitGuess("Garen"), /ya se registró/);
  const solved = service.submitGuess("Ahri");
  assert.equal(solved.status, "finished");
  assert.equal(solved.answer, "Ahri");
  assert.equal(solved.guessCount, 2);
  assert.equal(Object.hasOwn(solved, "winner"), false, "el host anuncia por su cuenta quién acertó");
});

test("PokémonDle usa la misma fila de feedback con comparaciones numéricas y textuales", () => {
  const { service } = makeService();
  service.select("pokemondle");
  service.start();
  const wrong = service.submitGuess("Bulbasaur");
  assert.equal(wrong.status, "playing");
  assert.equal(wrong.guesses[0].feedback.length, 5);
  assert.equal(wrong.guesses[0].feedback.find((field) => field.fieldId === "generation").result, "correct");
  assert.equal(wrong.guesses[0].feedback.find((field) => field.fieldId === "type1").result, "wrong");
  assert.equal(service.submitGuess("Pikachu").answer, "Pikachu");
});

test("BibliaDle mantiene pistas propias, las amplía tras cada fallo y no expone una tabla de atributos", () => {
  const { service } = makeService();
  service.select("bibliadle");
  const started = service.start();
  assert.equal(started.feedbackMode, "clues");
  assert.deepEqual(started.revealedClues, ["Fue pastor y músico."]);
  assert.equal(started.fields.length, 0);
  const wrong = service.submitGuess("Esther");
  assert.equal(wrong.status, "playing");
  assert.equal(wrong.guesses[0].feedback.length, 0);
  assert.equal(wrong.revealedClues.length, 2);
  const solved = service.submitGuess("David");
  assert.equal(solved.status, "finished");
  assert.equal(solved.answer, "David");
  assert.equal(solved.revealedClues.length, 3);
});

test("DLE valida el reto y no lleva turnos, participantes, nombres ni puntuación acumulada", () => {
  const { service } = makeService();
  assert.throws(() => service.start(), /Primero selecciona/);
  service.select("loldle");
  service.start();
  assert.throws(() => service.submitGuess("No existe"), /base de prueba/);
  assert.equal(service.snapshot().guessCount, 0);
  service.submitGuess("Garen");
  const state = service.snapshot();
  for (const property of ["players", "teams", "turns", "score", "scores", "winner"]) assert.equal(Object.hasOwn(state, property), false, `${property} no forma parte del estado DLE`);
  assert.equal(service.reveal().status, "finished");
});

test("API y panel DLE se controlan solo desde host y publican el primer acierto sin crear sala ni QR", async (t) => {
  const { base, token } = await startServer(t);
  const catalog = await request(base, "/api/dle/catalog");
  assert.equal(catalog.status, 200);
  assert.deepEqual(catalog.body.games.map((game) => game.name), ["LoLdle", "PokémonDle", "BibliaDle"]);
  assert.doesNotMatch(JSON.stringify(catalog.body), /Ahri|Pikachu|David/, "el catálogo no expone las respuestas de prueba");
  assert.equal((await request(base, "/api/dle/select", { gameId: "loldle" })).status, 403);
  assert.equal((await request(base, "/api/dle/join", { name: "Ada" })).status, 404, "DLE no tiene entrada de participante");
  assert.equal((await fetch(`${base}/dle`)).status, 403, "la página de control requiere el acceso del host");
  assert.equal((await fetch(`${base}/dle?host=1`)).status, 403, "la página de control requiere el acceso del host");
  const page = await fetch(`${base}/dle?host=1&key=${token}`).then((response) => response.text());
  assert.match(page, /id="dle-game-select"/);
  assert.match(page, /id="dle-guess-input"/);
  assert.doesNotMatch(page, /join-room-form|qrserver|dle-join/);
  const dleStyles = fs.readFileSync(path.join(ROOT, "public/dle.css"), "utf8");
  assert.match(dleStyles, /\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;?\s*\}/, "los paneles DLE ocultos no se muestran por reglas flex/grid");

  const pickedMode = await request(base, "/api/setup-mode", { gameMode: "dle", setupPreview: { players: ["Ada", "Rui"], maxAttempts: 2, pointsToWin: 7 } }, token);
  assert.equal(pickedMode.status, 200);
  assert.equal(pickedMode.body.selectedGameMode, "dle");
  assert.equal(pickedMode.body.setupPreview, null, "DLE no hereda nombres ni parámetros de los otros modos");
  const selected = await request(base, "/api/dle/select", { gameId: "loldle" }, token);
  assert.equal(selected.status, 200);
  assert.equal(selected.body.status, "ready");
  const readyPublic = await request(base, "/api/state");
  assert.equal(readyPublic.body.dle.gameName, "LoLdle");
  assert.equal(readyPublic.body.dle.answer, null);
  assert.equal(readyPublic.body.arena, null);

  const started = await request(base, "/api/dle/start", {}, token);
  assert.equal(started.status, 200);
  assert.equal(started.body.status, "playing");
  assert.equal(started.body.answer, null);
  let result = null;
  for (const guess of ["Ahri", "Garen", "Jinx"]) {
    const next = await request(base, "/api/dle/guess", { guess }, token);
    assert.equal(next.status, 200);
    assert.ok(["playing", "finished"].includes(next.body.status));
    if (next.body.status === "finished") { result = next.body; break; }
    assert.equal(next.body.answer, null);
  }
  assert.ok(result, "alguna respuesta de la muestra resuelve el target aleatorio");
  assert.equal(result.guesses.at(-1).correct, true);
  assert.ok(["Ahri", "Garen", "Jinx"].includes(result.answer));
  const publicState = await request(base, "/api/state");
  assert.equal(publicState.body.dle.status, "finished");
  assert.equal(publicState.body.dle.answer, result.answer);
  assert.equal(Object.hasOwn(publicState.body.dle, "players"), false);
  assert.equal(Object.hasOwn(publicState.body.dle, "winner"), false);
});
