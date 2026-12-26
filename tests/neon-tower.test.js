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

test("Neon Tower: los ambientes escalan viento desde calma en ciudad hasta tormenta y ráfagas atmosféricas", () => {
  const sampleTime = 6;
  const city = Engine.windForFloor(1, sampleTime);
  const clouds = Engine.windForFloor(5, sampleTime);
  const storm = Engine.windForFloor(10, sampleTime);
  const atmosphere = Engine.windForFloor(15, sampleTime);
  const space = Engine.windForFloor(20, sampleTime);
  assert.equal(city, 0);
  assert.ok(Math.abs(clouds) > 0);
  assert.ok(Math.abs(storm) > Math.abs(clouds));
  assert.ok(Math.abs(atmosphere) > Math.abs(clouds));
  assert.equal(space, 0);
  const cloudsGame = Engine.createGame(520, 720);
  cloudsGame.floor = 4;
  cloudsGame.windAcceleration = clouds;
  assert.equal(Engine.releaseBlock(cloudsGame), true);
  assert.equal(cloudsGame.active.dropWind, clouds);
});

test("Neon Tower: viento hacia ambos lados desplaza el módulo durante la caída y sin viento cae verticalmente", () => {
  function fallSourceX(wind) {
    const game = Engine.createGame(520, 720);
    const startX = game.blocks[0].x;
    game.floor = 9; // El siguiente módulo pertenece a Tormenta; la base sirve de superficie de prueba.
    game.active.x = startX;
    game.active.speed = 0;
    game.windAcceleration = wind;
    assert.equal(Engine.releaseBlock(game), true);
    let landing;
    for (let index = 0; index < 100 && !landing; index++) landing = Engine.stepGame(game, 0.05)[0];
    assert.equal(landing?.type, "placed");
    return { startX, event: landing };
  }
  const right = fallSourceX(90);
  const left = fallSourceX(-90);
  const calm = fallSourceX(0);
  assert.ok(right.event.sourceX > right.startX);
  assert.ok(left.event.sourceX < left.startX);
  assert.equal(calm.event.sourceX, calm.startX);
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

test("Neon Tower: el mástil mantiene su anclaje horizontal mientras sube la torre y escala con el viewport", () => {
  const game = Engine.createGame(390, 650);
  const anchor = game.craneMastX;
  for (let floor = 0; floor < 12; floor++) {
    lineUpForPerfect(game);
    assert.equal(finishFall(game)[0].perfect, true);
    assert.equal(game.craneMastX, anchor);
  }
  Engine.resizeGame(game, 780, 900);
  assert.ok(Math.abs(game.craneMastX - anchor * 2) < 1e-9);
});

test("Neon Tower: el módulo oscila con el carro, limita la inclinación y se libera desde la posición visible", () => {
  const game = Engine.createGame(600, 760);
  game.active.speed = 0;
  game.active.carrierX = 245;
  const positions = [];
  for (let index = 0; index < 40; index++) {
    Engine.stepGame(game, 0.05);
    positions.push(game.active.x);
    assert.ok(Math.abs(game.active.x - (game.active.carrierX + game.active.swingOffset)) < 1e-9);
    assert.ok(Math.abs(game.active.tilt) <= game.config.swingMaxTilt);
  }
  assert.ok(Math.max(...positions) - Math.min(...positions) > 3);
  const visibleX = game.active.x;
  assert.equal(Engine.releaseBlock(game), true);
  assert.equal(game.active.x, visibleX, "soltar no cambia la posición que el jugador veía");
  assert.equal(game.active.phase, "falling");
  assert.ok(Engine.swingAmplitudeForFloor(10, 160) > Engine.swingAmplitudeForFloor(1, 0));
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

test("Neon Tower queda sin botón y December Arena está en el selector de modo", () => {
  const host = fs.readFileSync(path.join(ROOT, "public/host.html"), "utf8");
  const page = fs.readFileSync(path.join(ROOT, "public/neon-tower.html"), "utf8");
  const script = fs.readFileSync(path.join(ROOT, "public/neon-tower.js"), "utf8");
  const styles = fs.readFileSync(path.join(ROOT, "public/neon-tower.css"), "utf8");
  assert.equal((host.match(/id="arcade-button"/g) || []).length, 0);
  assert.match(host, /id="mode-option-arena"[^>]*data-value="arena">Arena/);
  assert.doesNotMatch(host, /id="arena-button"/);
  const hostScript = fs.readFileSync(path.join(ROOT, "public/host.js"), "utf8");
  assert.match(hostScript, /function arenaSetupPath\(\)/);
  assert.match(hostScript, /arenaUrl\.searchParams\.set\("arena", "1"\)/);
  assert.match(hostScript, /arenaUrl\.pathname = "\/arena"/);
  assert.match(page, /<canvas id="neon-canvas"/);
  assert.match(page, /Volver a jugar/);
  assert.match(script, /addEventListener\("pointerdown"/);
  assert.match(script, /event\.code !== "Space"/);
  assert.match(script, /function drawSolidPrism/);
  assert.match(script, /function drawFoundation/);
  assert.match(script, /function drawCrane/);
  assert.match(script, /game\.craneMastX/);
  assert.match(script, /Math\.min\(groundY, height \+ 42\)/);
  assert.match(script, /function drawWindGuide/);
  assert.match(script, /setLineDash/);
  assert.match(script, /context\.rotate\(tilt\)/);
  assert.match(script, /function drawFallingDebris/);
  assert.match(script, /requestAnimationFrame\(frame\)/);
  assert.match(styles, /touch-action:\s*none/);
});
