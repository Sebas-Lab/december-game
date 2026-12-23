const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Engine = require("../public/neon-tower-engine.js");

const ROOT = path.resolve(__dirname, "..");

function finishFall(game) {
  assert.equal(Engine.releaseBlock(game), true);
  const events = [];
  for (let index = 0; index < 300 && game.status === "playing" && game.active?.phase === "falling"; index++) {
    events.push(...Engine.stepGame(game, 0.05));
  }
  return events;
}

function lineUpForPerfect(game) {
  const top = game.blocks.at(-1);
  game.active.x = top.x;
  game.active.speed = 0;
  game.windAcceleration = 0;
}

test("Neon Tower: una colocación perfecta da puntos, conserva el ancho y aumenta la altura", () => {
  const game = Engine.createGame(520, 720);
  const startingWidth = game.blocks[0].width;
  lineUpForPerfect(game);
  const events = finishFall(game);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "placed");
  assert.equal(events[0].perfect, true);
  assert.equal(events[0].points, 250);
  assert.equal(game.floor, 1);
  assert.equal(game.score, 250);
  assert.equal(game.streak, 1);
  assert.equal(game.blocks.at(-1).width, startingWidth);
  assert.equal(game.topY, game.config.baseHeight + game.config.blockHeight);
});

test("Neon Tower: una colocación parcial recorta la torre y reinicia la racha", () => {
  const game = Engine.createGame(520, 720);
  lineUpForPerfect(game);
  finishFall(game);
  const oldWidth = game.blocks.at(-1).width;
  game.active.x = game.blocks.at(-1).x + 17;
  game.active.speed = 0;
  game.windAcceleration = 0;
  const events = finishFall(game);
  assert.equal(events[0].perfect, false);
  assert.equal(events[0].points, 100);
  assert.equal(game.floor, 2);
  assert.equal(game.streak, 0);
  assert.ok(Math.abs(game.blocks.at(-1).width - (oldWidth - 17)) < 1e-9);
});

test("Neon Tower: fallar sin solapamiento termina la partida y no acepta otro lanzamiento", () => {
  const game = Engine.createGame(520, 720);
  game.active.x = game.width + 40;
  game.active.speed = 0;
  const events = finishFall(game);
  assert.equal(events[0].type, "miss");
  assert.equal(game.status, "gameover");
  assert.equal(game.floor, 0);
  assert.equal(Engine.releaseBlock(game), false);
  assert.deepEqual(Engine.stepGame(game, 0.05), []);
});

test("Neon Tower: los bonus de racha se conceden al llegar una vez a 3 y a 5", () => {
  const game = Engine.createGame(520, 720);
  const addedPoints = [];
  for (let floor = 0; floor < 5; floor++) {
    lineUpForPerfect(game);
    addedPoints.push(finishFall(game)[0].points);
  }
  assert.deepEqual(addedPoints, [250, 250, 550, 250, 750]);
  assert.equal(game.score, 2050);
  assert.equal(game.streak, 5);
});

test("Neon Tower: las cinco zonas tienen límites definidos y gravedad espacial reducida", () => {
  assert.deepEqual([1, 4, 5, 9, 10, 14, 15, 19, 20].map((floor) => Engine.zoneForFloor(floor).id), [
    "city", "city", "clouds", "clouds", "storm", "storm", "atmosphere", "atmosphere", "space",
  ]);
  assert.ok(Engine.gravityForFloor(20) < Engine.gravityForFloor(15));
  assert.ok(Engine.speedForFloor(20) > Engine.speedForFloor(1));
  assert.equal(Engine.speedForFloor(200), Engine.DEFAULTS.maxSpeed);
});

test("Neon Tower: el viento afecta la caída pero queda fijado al soltar el bloque", () => {
  const withWind = Engine.createGame(520, 720);
  withWind.floor = 9;
  withWind.topY += 9 * withWind.config.blockHeight;
  withWind.active.y = withWind.topY + withWind.config.dropDistance;
  withWind.active.x = 190;
  withWind.active.speed = 0;
  withWind.windAcceleration = 120;
  assert.equal(Engine.releaseBlock(withWind), true);
  assert.equal(withWind.active.dropWind, 120);
  withWind.windAcceleration = -120;
  for (let index = 0; index < 4; index++) Engine.stepGame(withWind, 0.05);
  assert.equal(withWind.active.dropWind, 120);
  assert.ok(withWind.active.x > 190, "el bloque deriva en la dirección del viento capturado");
});

test("Neon Tower: el récord se lee y guarda sin depender de almacenamiento disponible", () => {
  const values = new Map();
  const storage = {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  };
  assert.equal(Engine.bestFromStorage(storage), 0);
  assert.equal(Engine.saveBestToStorage(storage, 1430), true);
  assert.equal(Engine.bestFromStorage(storage), 1430);
  assert.equal(Engine.bestFromStorage({ getItem() { throw new Error("bloqueado"); } }), 0);
  assert.equal(Engine.saveBestToStorage({ setItem() { throw new Error("bloqueado"); } }, 200), false);
});

test("Neon Tower: la página ofrece Canvas, controles y el acceso único desde el menú existente", () => {
  const host = fs.readFileSync(path.join(ROOT, "public/host.html"), "utf8");
  const page = fs.readFileSync(path.join(ROOT, "public/neon-tower.html"), "utf8");
  const script = fs.readFileSync(path.join(ROOT, "public/neon-tower.js"), "utf8");
  const styles = fs.readFileSync(path.join(ROOT, "public/neon-tower.css"), "utf8");
  assert.equal((host.match(/id="arcade-button"/g) || []).length, 1);
  assert.match(host, /id="arcade-button"[^>]*href="\/arcade"/);
  assert.match(page, /<canvas id="neon-canvas"/);
  assert.match(page, /Volver a jugar/);
  assert.match(script, /addEventListener\("pointerdown"/);
  assert.match(script, /event\.code !== "Space"/);
  assert.match(styles, /touch-action:\s*none/);
});
