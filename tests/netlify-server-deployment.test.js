const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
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

test("el entry de Netlify exporta el servidor Node sin abrir otro listener", () => {
  const result = spawnSync(process.execPath, ["-e", "(async () => { const { default: server } = await import('./netlify/server/index.mjs'); const { Server } = require('node:http'); if (!(server instanceof Server) || server.listening) process.exit(2); console.log('Netlify HTTP server export OK'); })().catch(error => { console.error(error); process.exit(3); });"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 15_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Netlify HTTP server export OK/);
});

test("Netlify Server declara includedFiles relativos a su entrypoint sin empaquetar media estática", () => {
  const config = fs.readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
  const entry = fs.readFileSync(path.join(ROOT, "netlify/server/index.mjs"), "utf8");
  assert.doesNotMatch(config, /includedFiles\s*=/, "el includedFiles del entrypoint no debe ser reemplazado por el bloque [server]");
  assert.match(entry, /"\.\.\/\.\.\/content\/catalog\.json"/);
  assert.match(entry, /"\.\.\/\.\.\/content\/\*\*\/\*\.json"/);
  assert.match(entry, /"\.\.\/\.\.\/sounds\/\*\.mp3"/);
  assert.doesNotMatch(entry, /content\/decks\/.*\.mp3|audio\/\*\.mp3/i);
  assert.doesNotMatch(entry, /public\/media/);
});

test("el paquete real de Netlify incluye JSON en la raíz esperada, excluye imágenes y arranca", { timeout: 90_000 }, async (t) => {
  const { zipServer } = await import("@netlify/zip-it-and-ship-it");
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "december-netlify-server-package-"));
  const archiveDirectory = path.join(directory, "archive");
  const packageRoot = path.join(directory, "extracted");
  fs.mkdirSync(packageRoot, { recursive: true });
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));

  const result = await zipServer(path.join(ROOT, "netlify/server/index.mjs"), archiveDirectory, {
    basePath: ROOT,
    config: { size: "small", scale: { min: 0, max: 1 } },
  });
  const extraction = spawnSync("tar", ["-xzf", path.basename(result.path), "-C", packageRoot], {
    cwd: archiveDirectory,
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(extraction.status, 0, extraction.stderr || extraction.stdout);

  const entryPath = path.join(packageRoot, "netlify/server/index.mjs");
  assert.ok(fs.existsSync(entryPath), "Netlify entry is at the deployed archive path");
  assert.ok(fs.existsSync(path.join(packageRoot, "public/game-setup.js")), "the host mode selector helper is included");
  assert.ok(fs.existsSync(path.join(packageRoot, "content/catalog.json")), "catalog is at the runtime root");
  assert.ok(fs.existsSync(path.join(packageRoot, "content/dle/datasets.json")), "the small reusable DLE datasets are included");
  assert.ok(fs.existsSync(path.join(packageRoot, "public/dle.html")), "the DLE host control page is included");
  assert.ok(fs.existsSync(path.join(packageRoot, "public/dle.css")), "the responsive DLE control styles are included");
  assert.ok(fs.existsSync(path.join(packageRoot, "public/dle.js")), "the DLE host control script is included");
  assert.ok(fs.existsSync(path.join(packageRoot, "content/decks/pokemon-4ta-generacion/cards.json")), "deck JSON is included");
  for (const id of ["libros-de-la-biblia", "hazanas-biblicas", "universo-biblico"]) {
    assert.ok(fs.existsSync(path.join(packageRoot, `content/decks/${id}/cards.json`)), `${id} JSON is included in the server package`);
    assert.equal(JSON.parse(fs.readFileSync(path.join(packageRoot, `content/decks/${id}/cards.json`), "utf8")).cards.length, 80);
  }
  assert.ok(fs.existsSync(path.join(packageRoot, "sounds/wrong_answer.mp3")), "runtime audio is included");
  assert.equal(fs.existsSync(path.join(packageRoot, "content/decks/pokemon-4ta-generacion/asset-001.jpg")), false, "card images are not duplicated in the server package");
  assert.equal(fs.existsSync(path.join(packageRoot, "content/decks/canciones/a_donde_vamos_a_parar.mp3")), false, "category clips are not duplicated in the server package");
  assert.equal(fs.existsSync(path.join(packageRoot, "content/decks/sonidos-populares/among_us_intro.mp3")), false, "popular-sound clips remain static only");
  assert.equal(fs.existsSync(path.join(packageRoot, "public/media")), false, "public media remains in static publishing only");

  const startAndProbe = `
    import assert from "node:assert/strict";
    import { pathToFileURL } from "node:url";
    const { default: server } = await import(pathToFileURL(process.env.NETLIFY_SERVER_ENTRY).href);
    await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
    const base = "http://127.0.0.1:" + server.address().port;
    let exitCode = 0;
    try {
      const catalogResponse = await fetch(base + "/api/decks");
      assert.equal(catalogResponse.status, 200);
      const catalog = await catalogResponse.json();
      const category = catalog.categories.find((item) => item.id === "pokemon-4ta-generacion");
      assert.equal(category?.totalCards, 80);
      const dleCatalog = await fetch(base + "/api/dle/catalog").then((response) => response.json());
      assert.deepEqual(dleCatalog.games.map((game) => game.name), ["LoLdle", "PokémonDle", "BibliaDle"]);
      assert.equal((await fetch(base + "/dle?host=1")).status, 200, "el panel DLE responde en el modo host público de Netlify");
      assert.equal(category?.normalPlayable, true);
      for (const [id, count] of [["letra-de-canciones", 80], ["sonidos-populares", 70]]) {
        const audioDeck = catalog.categories.find((item) => item.id === id);
        assert.equal(audioDeck?.totalCards, count);
        assert.equal(audioDeck?.gameMode, "free-for-all");
        assert.equal(audioDeck?.freeForAllPlayable, true, "el mazo sigue válido en el servidor sin incluir sus MP3");
      }
      const audioStart = await fetch(base + "/api/start", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: "sonidos-populares", mode: "free-for-all", players: [], durationSeconds: 0 }),
      });
      assert.equal(audioStart.status, 200);
      let audioPrivateState = await audioStart.json();
      for (let attempt = 0; audioPrivateState.status === "countdown" && attempt < 100; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        audioPrivateState = await fetch(base + "/api/host/state").then((response) => response.json());
      }
      assert.equal(audioPrivateState.audioUrl.startsWith("/audio/sonidos-populares/track-"), true);
      assert.match(audioPrivateState.audioUrl, /\.(?:mp3|m4a)$/);
      assert.ok(audioPrivateState.correctAnswer);
      const audioPublicState = await fetch(base + "/api/state").then((response) => response.json());
      assert.equal(audioPublicState.correctAnswer, undefined);
      assert.equal(audioPublicState.audioArtist, undefined);
      const deckResponse = await fetch(base + "/api/host/decks/pokemon-4ta-generacion/cards");
      assert.equal(deckResponse.status, 200);
      assert.equal((await deckResponse.json()).cards.length, 80);
      const audioResponse = await fetch(base + "/sounds/wrong_answer.mp3");
      assert.equal(audioResponse.status, 200);
      assert.equal(audioResponse.headers.get("content-type"), "audio/mpeg");
      console.log("Netlify production server package startup OK");
    } catch (error) {
      console.error(error);
      exitCode = 1;
    } finally {
      server.close(() => process.exit(exitCode));
    }
  `;
  const boot = spawnSync(process.execPath, ["--input-type=module", "-e", startAndProbe], {
    cwd: packageRoot,
    env: {
      ...process.env,
      PUBLIC_HOST_MODE: "true",
      COUNTDOWN_STEP_MS: "1",
      COUNTDOWN_LEAD_IN_MS: "0",
      NETLIFY_SERVER_ENTRY: entryPath,
    },
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(boot.status, 0, boot.stderr || boot.stdout);
  assert.match(boot.stdout, /Netlify production server package startup OK/);
});

test("el despliegue temporal publica el panel y conserva el juego solo en memoria", { timeout: 20_000 }, async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "december-netlify-test-"));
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
      NETLIFY_STATIC_MEDIA: "true",
      DECK_USAGE_FILE: usagePath,
    },
    stdio: "ignore",
  });

  t.after(async () => {
    if (child.exitCode === null) child.kill();
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(1_000)]);
    fs.rmSync(directory, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`El servidor de prueba terminó (código ${child.exitCode}).`);
    try {
      if ((await fetch(`${baseUrl}/api/decks`)).ok) { ready = true; break; }
    } catch {}
    await sleep(50);
  }
  assert.equal(ready, true, "el servidor quedó listo");

  const hostPage = await fetch(`${baseUrl}/host`);
  assert.equal(hostPage.status, 200, "el host abre sin clave ni query string");
  assert.match(await hostPage.text(), /<title>Juego diciembre<\/title>/);
  const screenPage = await fetch(`${baseUrl}/principalscreen`);
  assert.equal(screenPage.status, 200);
  assert.match(await screenPage.text(), /<title>Juego diciembre<\/title>/);
  const favicon = await fetch(`${baseUrl}/favicon.png`);
  assert.equal(favicon.status, 200);
  assert.equal(favicon.headers.get("content-type"), "image/png");
  assert.equal((await favicon.arrayBuffer()).byteLength < 30_000, true);
  const privateState = await fetch(`${baseUrl}/api/host/state`);
  assert.equal(privateState.status, 200, "el API del host es público durante esta configuración");

  const start = await fetch(`${baseUrl}/api/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ players: ["Ada", "Rui"], category: "animales", mode: "normal", durationSeconds: 40 }),
  });
  assert.equal(start.status, 200, await start.text());
  await sleep(20);
  const publicState = await fetch(`${baseUrl}/api/state`).then((response) => response.json());
  assert.equal(publicState.status, "playing");
  assert.equal(fs.existsSync(usagePath), false, "el modo temporal no crea deck-usage.json ni escribe el archivo configurado");
});

test("el staging de Netlify verifica todas las imágenes referenciadas sin generar una copia durante la prueba", { timeout: 60_000 }, () => {
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts/prepare-netlify-deploy.js"), "--check"], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Comprobación de medios Netlify correcta/);
  assert.match(result.stdout, /Imágenes de tarjeta verificadas: \d+/);
  assert.match(result.stdout, /Clips de audio verificados: 150/);
});
