const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const content = require('../lib/content').loadContent();
const { ArenaService, buildOptions, APPROVED_CATEGORY_IDS, DEFAULT_SECONDS, DEFAULT_QUESTIONS, DEFAULT_CAPACITY } = require('../lib/arena');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function startServer(extraEnv = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(port), PERSIST_DECK_USAGE: 'false', HOST_TOKEN: 'arena-test-host', ...extraEnv },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 80; attempt++) {
    try { await fetch(`${base}/api/state`); return { child, base }; }
    catch { await new Promise((resolve) => setTimeout(resolve, 50)); }
  }
  throw new Error('El servidor de prueba no arrancó.');
}
async function request(base, route, data, token = '') {
  const response = await fetch(`${base}${route}`, {
    method: data ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-arena-token': token, 'x-host-token': token } : {}) },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  return { status: response.status, body: await response.json() };
}
async function createRoom(base, config = {}) {
  return request(base, '/api/arena/create', config, 'arena-test-host');
}
async function join(base, code, name, playerToken = '') {
  return request(base, '/api/arena/join', { code, name, playerToken });
}
async function state(base, code, role, token = '') {
  return request(base, `/api/arena/state?code=${encodeURIComponent(code)}&role=${role}`, undefined, token);
}
async function action(base, code, name, token, extra = {}) {
  return request(base, '/api/arena/action', { code, action: name, ...extra }, token);
}

function makeInMemoryRoom({ mode = 'points', questionCount = 10, questionSeconds = 30, players = 2, categoryId = 'hazanas-biblicas', capacity = 10 } = {}) {
  let now = 1_000_000;
  const service = new ArenaService(content, { now: () => now });
  const created = service.create({ mode, questionCount, questionSeconds, categoryId, capacity });
  for (let index = 0; index < players; index++) service.join({ code: created.code, name: `Jugador ${index + 1}` });
  service.action({ code: created.code, token: created.hostToken, payload: { action: 'start' } });
  return { service, created, setNow: (value) => { now = value; } };
}

test('Arena solo habilita cuatro mazos de texto revisados y cada tarjeta activa genera cuatro opciones únicas', () => {
  const arena = new ArenaService(content);
  assert.deepEqual(new Set(arena.listDecks().map((deck) => deck.id)), APPROVED_CATEGORY_IDS);
  assert.ok(arena.listDecks().some((deck) => deck.id === 'hazanas-biblicas'));
  for (const deckId of APPROVED_CATEGORY_IDS) {
    const cards = content.decksById.get(deckId).cards.filter((card) => card.type === 'text' && card.prompt && card.answer);
    assert.ok(cards.length >= 10, `${deckId}: hay preguntas de sobra`);
    for (const card of cards) {
      const options = buildOptions(cards, card);
      assert.ok(options, `${deckId}/${card.id}: cuatro respuestas válidas`);
      assert.equal(new Set(options.map((value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''))).size, 4);
      assert.equal(options.filter((option) => option === card.answer).length, 1);
    }
  }
});

test('Arena pone el botón bajo el dropdown y mantiene una ruta de regreso privada', () => {
  const root = path.resolve(__dirname, '..');
  const host = fs.readFileSync(path.join(root, 'public/host.html'), 'utf8');
  const hostJs = fs.readFileSync(path.join(root, 'public/host.js'), 'utf8');
  const arenaHtml = fs.readFileSync(path.join(root, 'public/arena.html'), 'utf8');
  const arenaJs = fs.readFileSync(path.join(root, 'public/arena.js'), 'utf8');
  const mode = host.indexOf('id="mode-picker-listbox"');
  const button = host.indexOf('id="arena-button"');
  const rowClose = host.indexOf('</div>\n            <div class="time-row">', button);
  assert.ok(mode < button && button < rowClose, 'el botón se renderiza como hijo de la fila del dropdown');
  assert.doesNotMatch(host, /id="arcade-button"/);
  assert.match(hostJs, /arenaHostUrl\.pathname = "\/arena"/);
  assert.match(hostJs, /window\.location\.pathname\}\$\{window\.location\.search/);
  assert.match(arenaJs, /const hostPath = `\/arena\?key=/);
  assert.match(arenaJs, /role === 'host' \|\| !role \? returnToHost/);
  assert.match(arenaJs, /const hostSetup = params\.get\('arena'\) === '1' && !params\.has\('join'\)/);
  assert.match(arenaJs, /if \(hostSetup\) \{/);
  assert.doesNotMatch(arenaJs, /if \(!hostToken\).*Abre December Arena/);
  assert.match(arenaJs, /id="create-room-form"/);
  assert.match(arenaJs, /id="join-room-form"/);
  assert.match(arenaHtml, /id="arena-back"/);
});

test('API independiente: TV recibe la pregunta completa, TV y móviles comparten las mismas opciones y la clave sigue privada', async (t) => {
  const { child, base } = await startServer(); t.after(() => child.kill());
  const unauthenticated = await request(base, '/api/arena/create', { categoryId: 'hazanas-biblicas' });
  assert.equal(unauthenticated.status, 403, 'solo el panel privado crea la sala');
  const deckList = await request(base, '/api/arena/decks');
  assert.deepEqual(new Set(deckList.body.categories.map((deck) => deck.id)), APPROVED_CATEGORY_IDS);
  const created = await createRoom(base, { categoryId: 'hazanas-biblicas', mode: 'points', questionCount: 10, capacity: 4 });
  assert.equal(created.status, 200);
  const { code, hostToken } = created.body;
  assert.equal(created.body.config.questionSeconds, DEFAULT_SECONDS);
  assert.equal(created.body.config.questionCount, DEFAULT_QUESTIONS);
  assert.equal(created.body.config.capacity, 4);
  const lobbyInvite = (await state(base, created.body.code, 'tv')).body.inviteUrl;
  assert.match(lobbyInvite, /^http:\/\//);
  assert.match(lobbyInvite, /\/arena\?join=/);
  assert.doesNotMatch(lobbyInvite, /localhost|127\.0\.0\.1|hostToken|[?&]key=/i, 'la invitación usa una dirección LAN y nunca lleva la clave privada');
  const players = [];
  for (let index = 0; index < 4; index++) players.push((await join(base, code, `Participante ${index + 1}`)).body);
  const hostLobby = await state(base, code, 'host', hostToken);
  const tvLobby = await state(base, code, 'tv');
  assert.equal(tvLobby.body.players.length, 4);
  assert.equal(tvLobby.body.capacity, 4);
  assert.equal(tvLobby.body.status, 'lobby');
  assert.equal((await action(base, code, 'start', hostToken)).status, 200);
  const host = await state(base, code, 'host', hostToken);
  const tv = await state(base, code, 'tv');
  assert.ok(tv.body.prompt && tv.body.prompt.includes('¿Quién soy?'), 'la ronda activa incluye una pregunta legible en el estado público');
  assert.equal(tv.body.options.length, 4);
  assert.equal(tv.body.correctAnswer, null);
  assert.equal(host.body.correctAnswer, tv.body.options[host.body.correctIndex]);
  assert.ok(hostLobby.body.invitePath.startsWith('/arena?join='));
  let sharedOptions;
  for (const player of players) {
    const phone = await state(base, code, 'player', player.playerToken);
    assert.equal(phone.body.prompt, null, 'el celular no recibe el enunciado de TV');
    assert.deepEqual(phone.body.options, tv.body.options);
    assert.equal(phone.body.correctAnswer, null);
    sharedOptions ||= phone.body.options;
    assert.deepEqual(phone.body.options, sharedOptions);
  }
  const correctIndex = host.body.correctIndex;
  assert.equal((await action(base, code, 'answer', players[0].playerToken, { index: correctIndex })).status, 200);
  assert.equal((await action(base, code, 'answer', players[0].playerToken, { index: (correctIndex + 1) % 4 })).status, 409);
  assert.equal((await state(base, code, 'tv')).body.correctAnswer, null);
  assert.equal((await action(base, code, 'answer', players[1].playerToken, { index: correctIndex })).status, 200);
  assert.equal((await action(base, code, 'answer', players[2].playerToken, { index: (correctIndex + 1) % 4 })).status, 200);
  const last = await action(base, code, 'answer', players[3].playerToken, { index: (correctIndex + 2) % 4 });
  assert.equal(last.status, 200);
  const outcome = await state(base, code, 'tv');
  assert.equal(outcome.body.status, 'results', 'la ronda se cierra en cuanto contestan todos');
  assert.equal(outcome.body.revealed, true);
  assert.equal(outcome.body.correctAnswer, tv.body.options[correctIndex]);
  assert.deepEqual(outcome.body.results.correct, [players[0].playerId, players[1].playerId]);
  assert.equal(outcome.body.results.incorrectCount, 2);
  assert.equal((await state(base, code, 'player', players[0].playerToken)).body.players[0].score, 1000);
});

test('Arena permite crear desde la entrada pública del anfitrión sin exigir una clave privada', async (t) => {
  const { child, base } = await startServer({ PUBLIC_HOST_MODE: 'true' });
  t.after(() => child.kill());
  const hostEntry = await fetch(`${base}/arena?arena=1`).then((response) => response.text());
  assert.match(hostEntry, /id="app"/, 'la URL dedicada sirve la interfaz de Arena, no vuelve a host.html');
  const created = await request(base, '/api/arena/create', { categoryId: 'hazanas-biblicas', mode: 'points', questionCount: 10, capacity: 4 });
  assert.equal(created.status, 200, created.body.error);
  assert.equal((await state(base, created.body.code, 'tv')).body.status, 'lobby');
});

test('Arena respeta el timeout configurado, rechaza respuestas tardías y reconecta sin duplicar jugadores', () => {
  const { service, created, setNow } = makeInMemoryRoom({ questionSeconds: 30, players: 2, capacity: 2 });
  const tv = service.state({ code: created.code, role: 'tv' });
  assert.equal(tv.secondsLeft, 30);
  const host = service.state({ code: created.code, role: 'host', token: created.hostToken });
  const firstId = service.room.players[0].id;
  const originalToken = service.room.players[0].token;
  const rejoined = service.join({ code: created.code, name: 'Jugador 1 otra vez', playerToken: originalToken });
  assert.equal(rejoined.playerId, firstId);
  assert.equal(service.room.players.length, 2);
  let noSpace;
  try { service.join({ code: created.code, name: 'Extra' }); } catch (error) { noSpace = error; }
  assert.match(noSpace?.message || '', /partida ya comenzó/);
  setNow(1_030_000);
  const timeout = service.state({ code: created.code, role: 'tv' });
  assert.equal(timeout.status, 'results');
  assert.equal(timeout.secondsLeft, 0);
  assert.equal(timeout.results.unansweredCount, 2);
  let late;
  try { service.action({ code: created.code, token: originalToken, payload: { action: 'answer', index: host.correctIndex } }); } catch (error) { late = error; }
  assert.match(late?.message || '', /pregunta terminó/);
});

test('Arena permite diez plazas, rechaza la undécima y conserva una única plaza al reconectar', async (t) => {
  const { child, base } = await startServer(); t.after(() => child.kill());
  const created = await createRoom(base, { capacity: 10 });
  const players = [];
  for (let index = 0; index < 10; index++) players.push((await join(base, created.body.code, `Jugador ${index + 1}`)).body);
  assert.equal((await join(base, created.body.code, 'Jugador extra')).status, 409);
  const rejoined = await join(base, created.body.code, 'Jugador 1 reconectado', players[0].playerToken);
  assert.equal(rejoined.body.playerId, players[0].playerId);
  assert.equal((await state(base, created.body.code, 'tv')).body.players.length, 10);
});

test('Muerte súbita elimina fallos, conserva al grupo si todos fallan y permite desempate y revancha', () => {
  const { service, created } = makeInMemoryRoom({ mode: 'sudden', players: 3, questionSeconds: 30 });
  const hostState = service.state({ code: created.code, role: 'host', token: created.hostToken });
  const players = [...service.room.players];
  const wrong = (hostState.correctIndex + 1) % 4;
  service.action({ code: created.code, token: players[0].token, payload: { action: 'answer', index: wrong } });
  service.action({ code: created.code, token: players[1].token, payload: { action: 'answer', index: wrong } });
  service.action({ code: created.code, token: players[2].token, payload: { action: 'answer', index: wrong } });
  let result = service.state({ code: created.code, role: 'tv' });
  assert.equal(result.status, 'tie');
  assert.equal(result.activeCount, 3, 'si todos fallan, se conserva el grupo');
  assert.equal(result.tieBreakPending, true);
  service.action({ code: created.code, token: created.hostToken, payload: { action: 'tiebreak' } });
  assert.equal(service.state({ code: created.code, role: 'tv' }).status, 'playing');
});

test('Muerte súbita elimina a los que no aciertan y termina sin ganador aleatorio', () => {
  const { service, created } = makeInMemoryRoom({ mode: 'sudden', players: 3 });
  const host = service.state({ code: created.code, role: 'host', token: created.hostToken });
  const players = [...service.room.players];
  const wrong = (host.correctIndex + 1) % 4;
  service.action({ code: created.code, token: players[0].token, payload: { action: 'answer', index: host.correctIndex } });
  service.action({ code: created.code, token: players[1].token, payload: { action: 'answer', index: wrong } });
  service.action({ code: created.code, token: players[2].token, payload: { action: 'answer', index: wrong } });
  const result = service.state({ code: created.code, role: 'tv' });
  assert.equal(result.status, 'finished');
  assert.equal(result.winner, players[0].name);
  assert.equal(result.activeCount, 1);
  assert.equal(result.players.filter((player) => !player.active).length, 2);
  service.action({ code: created.code, token: created.hostToken, payload: { action: 'rematch' } });
  const lobby = service.state({ code: created.code, role: 'tv' });
  assert.equal(lobby.status, 'lobby');
  assert.equal(lobby.activeCount, 3);
});

test('Por puntos permite desempate sin elegir un ganador al azar', () => {
  const { service, created } = makeInMemoryRoom({ mode: 'points', players: 2, questionCount: 1 });
  const players = [...service.room.players];
  const host = service.state({ code: created.code, role: 'host', token: created.hostToken });
  const wrong = (host.correctIndex + 1) % 4;
  service.action({ code: created.code, token: players[0].token, payload: { action: 'answer', index: wrong } });
  service.action({ code: created.code, token: players[1].token, payload: { action: 'answer', index: wrong } });
  assert.equal(service.state({ code: created.code, role: 'tv' }).status, 'tie');
  service.action({ code: created.code, token: created.hostToken, payload: { action: 'tiebreak' } });
  const tiebreak = service.state({ code: created.code, role: 'host', token: created.hostToken });
  service.action({ code: created.code, token: players[0].token, payload: { action: 'answer', index: tiebreak.correctIndex } });
  service.action({ code: created.code, token: players[1].token, payload: { action: 'answer', index: (tiebreak.correctIndex + 1) % 4 } });
  const final = service.state({ code: created.code, role: 'tv' });
  assert.equal(final.status, 'finished');
  assert.equal(final.winner, players[0].name);
  assert.equal(final.players[0].score, 1000);
});

test('Muerte súbita conserva a todos si el timeout deja a todos sin responder', () => {
  const { service, created, setNow } = makeInMemoryRoom({ mode: 'sudden', players: 2, questionSeconds: 30 });
  setNow(1_030_000);
  const stateAfterDeadline = service.state({ code: created.code, role: 'tv' });
  assert.equal(stateAfterDeadline.status, 'tie');
  assert.equal(stateAfterDeadline.activeCount, 2);
  assert.equal(stateAfterDeadline.results.unansweredCount, 2);
  assert.equal(stateAfterDeadline.tieBreakPending, true);
});
