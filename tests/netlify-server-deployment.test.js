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

test("Netlify Server incluye explícitamente el catálogo raíz requerido para arrancar", () => {
  const config = fs.readFileSync(path.join(ROOT, "netlify.toml"), "utf8");
  assert.match(config, /includedFiles\s*=\s*\[[^\]]*"content\/catalog\.json"/);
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
});
