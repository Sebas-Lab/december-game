const app = document.querySelector('#app');
const params = new URLSearchParams(location.search);
const role = params.get('role');
document.body.classList.toggle('arena-tv', role === 'tv');
document.body.classList.toggle('arena-phone', role === 'player');
const roomCode = (params.get('room') || '').toUpperCase();
const savedToken = localStorage.getItem('arena-player-token') || '';
const savedRoom = localStorage.getItem('arena-player-room') || '';
let playerToken = savedToken;
let stateVersion = -1;
let busy = false;
let currentTvState = null;
let tvTransitionVersion = -1;
let returnToHost = params.get('back') || sessionStorage.getItem('arena-host-back') || '/arena';
if (returnToHost === '/host' || returnToHost.startsWith('/host?')) sessionStorage.setItem('arena-host-back', returnToHost);
else returnToHost = '/arena';
const backLink = document.querySelector('#arena-back');
backLink.href = role === 'host' || !role ? returnToHost : '/arena';
const optionColors = ['#5bd4ff', '#ffd35a', '#ff7fbd', '#78e5a2'];

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const modeName = (mode) => mode === 'sudden' ? 'Muerte súbita' : 'Por puntos';
const playerName = (state, id) => state.players.find((player) => player.id === id)?.name || '—';
const qrImageUrl = (inviteUrl) => `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(inviteUrl)}`;

async function api(path, data, token = '') {
  const response = await fetch(path, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { [path === '/api/arena/create' ? 'x-host-token' : 'x-arena-token']: token } : {}) },
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la solicitud.');
  return result;
}

function hostKeyFromReturnPath() {
  const queryKey = params.get('key');
  if (queryKey) return queryKey;
  try { return new URL(returnToHost, location.origin).searchParams.get('key') || ''; }
  catch { return ''; }
}

const hostSetup = params.get('arena') === '1' && !params.has('join');
document.body.classList.toggle('arena-entry-host', !role && hostSetup);
document.body.classList.toggle('arena-entry-player', !role && !hostSetup);
if (!role && !hostSetup) backLink.hidden = true;

function optionMarkup(option, index, { correctIndex = null, disabled = false } = {}) {
  const letter = String.fromCharCode(65 + index);
  const correct = correctIndex === index;
  return `<div class="arena-option${correct ? ' is-correct' : ''}" style="--option-color:${optionColors[index]}" ${disabled ? 'aria-disabled="true"' : ''}><span class="option-letter">${letter}</span><span>${escapeHtml(option)}</span>${correct ? '<strong class="correct-mark" aria-label="Respuesta correcta">✓</strong>' : ''}</div>`;
}

function playersMarkup(state, { reveal = false, scores = true } = {}) {
  return state.players.map((player) => {
    let label = player.active ? 'Listo' : 'Espectador';
    let className = player.active ? 'is-active' : 'is-eliminated';
    if (!reveal && !player.connected) { label = 'Desconectado'; className = 'is-offline'; }
    if (reveal) {
      if (state.results?.correct.includes(player.id)) { label = 'Correcto'; className = 'is-correct'; }
      else if (state.results?.incorrect.includes(player.id)) { label = 'Falló'; className = 'is-wrong'; }
      else if (state.results?.unanswered.includes(player.id)) { label = 'Sin responder'; className = 'is-missed'; }
      else if (!player.active) { label = 'Eliminado'; className = 'is-eliminated'; }
    } else if (player.answerStatus === 'locked') {
      label = 'Respondió'; className = 'is-locked';
    }
    return `<div class="arena-player ${className}" style="--player-color:${player.color}"><span class="player-color" aria-hidden="true"></span><strong>${escapeHtml(player.name)}</strong><span class="player-state">${label}</span>${scores && state.mode === 'points' ? `<b class="player-score">${player.score.toLocaleString('es')} pts</b>` : ''}</div>`;
  }).join('');
}

async function showHome() {
  const inviteCode = (params.get('join') || '').toUpperCase();
  if (hostSetup) {
    app.innerHTML = `<section class="arena-card arena-home arena-host-setup-card"><h1>Configurar partida</h1><form id="create-room-form" class="arena-panel"><label for="arena-category">Categoría compatible</label><select id="arena-category" required><option value="">Cargando mazos…</option></select><label for="arena-mode">Modalidad</label><select id="arena-mode"><option value="points">Por puntos</option><option value="sudden">Muerte súbita</option></select><div class="form-pair"><label>Segundos por pregunta<input id="arena-seconds" type="number" min="5" max="120" value="30" required></label><label>Preguntas (por puntos)<input id="arena-question-count" type="number" min="1" value="10" required></label></div><label for="arena-capacity">Máximo de participantes</label><select id="arena-capacity"><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option><option value="6">6</option><option value="7">7</option><option value="8">8</option><option value="9">9</option><option value="10" selected>10</option></select><p class="helper">Solo aparecen mazos de texto con cuatro opciones válidas.</p><button class="arena-primary" type="submit">Crear sala</button><p id="create-error" class="error" role="alert"></p></form></section>`;
    const categorySelect = document.querySelector('#arena-category');
    const questionCountInput = document.querySelector('#arena-question-count');
    try {
      const { categories } = await api('/api/arena/decks');
      categorySelect.innerHTML = categories.map((category) => `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)} · ${category.questionCount} preguntas</option>`).join('');
      const modeSelect = document.querySelector('#arena-mode');
      modeSelect.addEventListener('change', () => { questionCountInput.disabled = modeSelect.value === 'sudden'; });
      const requestedCategory = params.get('category');
      if (requestedCategory && categories.some((category) => category.id === requestedCategory)) categorySelect.value = requestedCategory;
      const syncQuestionLimit = () => { const selected = categories.find((category) => category.id === categorySelect.value); questionCountInput.max = String(selected?.questionCount || 10); if (Number(questionCountInput.value) > Number(questionCountInput.max)) questionCountInput.value = questionCountInput.max; };
      categorySelect.addEventListener('change', syncQuestionLimit);
      syncQuestionLimit();
    } catch (error) {
      categorySelect.innerHTML = '<option value="">Mazos no disponibles</option>';
      document.querySelector('#create-error').textContent = error.message;
    }
    document.querySelector('#create-room-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const errorNode = document.querySelector('#create-error');
      errorNode.textContent = '';
      const hostToken = hostKeyFromReturnPath();
      if (!hostToken) { errorNode.textContent = 'Abre December Arena desde el panel privado del anfitrión para crear una sala.'; return; }
      const selectedMode = document.querySelector('#arena-mode').value;
      const payload = {
        categoryId: categorySelect.value,
        mode: selectedMode,
        questionSeconds: Number(document.querySelector('#arena-seconds').value),
        questionCount: selectedMode === 'points' ? Number(questionCountInput.value) : undefined,
        capacity: Number(document.querySelector('#arena-capacity').value),
      };
      try {
        const created = await api('/api/arena/create', payload, hostToken);
        const hostPath = `/arena?key=${encodeURIComponent(params.get('key') || hostToken)}&arena=1&role=host&room=${encodeURIComponent(created.code)}&token=${encodeURIComponent(created.hostToken)}&back=${encodeURIComponent(returnToHost)}`;
        location.href = hostPath;
      } catch (error) { errorNode.textContent = error.message; }
    });
    return;
  }

  app.innerHTML = `<section class="arena-card arena-join-only"><form id="join-room-form" class="arena-panel"><h1>Unirme a la sala</h1><label for="join-name">Tu nombre</label><input id="join-name" maxlength="24" autocomplete="nickname" placeholder="Escribe tu nombre" required><label for="join-code">Código de sala</label><input id="join-code" maxlength="5" autocomplete="one-time-code" placeholder="ABCDE" autocapitalize="characters" required><button class="arena-primary" type="submit">Entrar</button><p id="join-error" class="error" role="alert"></p></form></section>`;
  const joinCodeInput = document.querySelector('#join-code');
  joinCodeInput.value = inviteCode;
  document.querySelector('#join-room-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorNode = document.querySelector('#join-error');
    errorNode.textContent = '';
    const code = joinCodeInput.value.trim().toUpperCase();
    try {
      const joined = await api('/api/arena/join', { code, name: document.querySelector('#join-name').value, playerToken: savedRoom === code ? savedToken : '' });
      playerToken = joined.playerToken;
      localStorage.setItem('arena-player-token', joined.playerToken);
      localStorage.setItem('arena-player-room', joined.code);
      localStorage.setItem('arena-player-id', joined.playerId);
      location.href = `/arena?role=player&room=${encodeURIComponent(joined.code)}`;
    } catch (error) { errorNode.textContent = error.message; }
  });
}

async function performAction(action, extra = {}) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('[data-arena-action]').forEach((button) => { button.disabled = true; });
  try {
    await api('/api/arena/action', { code: roomCode, action, ...extra }, role === 'host' ? params.get('token') : playerToken);
    if (action === 'close') { location.href = returnToHost; return; }
    await poll();
  } catch (error) {
    const errorNode = document.querySelector('#arena-action-error');
    if (errorNode) errorNode.textContent = error.message;
    else await poll();
  } finally {
    busy = false;
    document.querySelectorAll('[data-arena-action], [data-answer]').forEach((button) => { if (button.isConnected && !button.dataset.answer) button.disabled = false; });
  }
}

function attachHostActions(state) {
  document.querySelector('#arena-start')?.addEventListener('click', () => performAction('start'));
  document.querySelector('#arena-next')?.addEventListener('click', () => performAction('next'));
  document.querySelector('#arena-tiebreak')?.addEventListener('click', () => performAction('tiebreak'));
  document.querySelector('#arena-end')?.addEventListener('click', () => performAction('end'));
  document.querySelector('#arena-rematch')?.addEventListener('click', () => performAction('rematch'));
  document.querySelector('#arena-close')?.addEventListener('click', () => performAction('close'));
}

function hostView(state) {
  const inRound = state.status === 'playing';
  const revealed = state.revealed;
  const options = state.options.map((option, index) => optionMarkup(option, index, { correctIndex: revealed ? state.correctIndex : null })).join('');
  let body = '';
  if (state.status === 'lobby') {
    body = `<div class="arena-config-summary"><span>${escapeHtml(state.category)}</span><span>${modeName(state.mode)}</span><span>${state.questionSeconds}s por pregunta</span><span>${state.mode === 'points' ? `${state.questionCount} preguntas` : 'Eliminación'}</span></div><p class="room-invite">Código: <strong class="room-code-inline">${escapeHtml(state.code)}</strong><br>Invita con <a href="${escapeHtml(state.inviteUrl)}">${escapeHtml(state.inviteUrl)}</a></p><div class="section-title"><h2>Participantes</h2><strong>${state.connectedCount}/${state.capacity}</strong></div><div class="arena-player-list">${playersMarkup(state, { scores: false }) || '<p class="helper">Esperando jugadores…</p>'}</div><button class="arena-primary" data-arena-action id="arena-start" ${state.connectedCount < 2 ? 'disabled' : ''}>Iniciar partida</button><p class="helper">Se necesitan al menos 2 participantes conectados para iniciar.</p><button class="arena-secondary" data-arena-action id="arena-close">Cancelar sala</button>`;
  } else if (inRound) {
    body = `<p class="host-prompt">${escapeHtml(state.prompt)}</p><p class="host-answer">Respuesta: <strong>${escapeHtml(state.correctAnswer)}</strong></p><div class="host-round-meta"><span class="timer-chip">${state.secondsLeft}s</span><span>${state.answeredCount}/${state.activeCount} respondieron</span><span>Pregunta ${state.questionNumber}${state.isTieBreakQuestion ? ' · Desempate' : ''}</span></div><div class="arena-player-list">${playersMarkup(state)}</div><button class="arena-danger" data-arena-action id="arena-end">Finalizar partida</button>`;
  } else if (state.status === 'results' || state.status === 'tie') {
    body = `<div class="result-banner"><span>Respuesta correcta</span><strong>${escapeHtml(state.correctAnswer)}</strong></div><p>${state.results.correctCount} acertaron · ${state.results.incorrectCount} fallaron · ${state.results.unansweredCount} sin responder</p>${state.status === 'tie' ? '<p class="tie-note">La ronda quedó empatada; nadie gana por azar.</p>' : ''}<div class="arena-player-list">${playersMarkup(state, { reveal: true })}</div><div class="scoreboard">${playersMarkup(state)}</div>${state.status === 'tie' ? '<button class="arena-primary" data-arena-action id="arena-tiebreak">Lanzar pregunta de desempate</button>' : '<button class="arena-primary" data-arena-action id="arena-next">Siguiente pregunta</button>'}<button class="arena-danger" data-arena-action id="arena-end">Finalizar partida</button>`;
  } else {
    body = `${state.manuallyEnded ? '<p>Partida finalizada por el anfitrión.</p>' : state.winner ? `<p class="winner-banner">Ganador: ${escapeHtml(state.winner)}</p>` : '<p>Clasificación final</p>'}<div class="scoreboard">${playersMarkup(state, { reveal: revealed })}</div><button class="arena-primary" data-arena-action id="arena-rematch">Preparar revancha</button><button class="arena-secondary" data-arena-action id="arena-close">Cerrar sala y volver al anfitrión</button>`;
  }
  app.innerHTML = `<section class="arena-card host-arena"><div class="arena-card-top"><div><p class="eyebrow">PANEL DEL ANFITRIÓN · ${escapeHtml(state.code)}</p><h1>${state.status === 'lobby' ? 'Sala de espera' : state.status === 'finished' ? 'Partida finalizada' : `Pregunta ${state.questionNumber}`}</h1></div><a class="tv-link" href="/principalscreen" target="_blank" rel="noopener">Abrir pantalla pública ↗</a></div>${body}<p id="arena-action-error" class="error" role="alert"></p></section>`;
  attachHostActions(state);
}

function lobbyTvView(state) {
  return `<div class="tv-lobby"><p class="eyebrow">DECEMBER ARENA · SALA DE ESPERA</p><h1>Prepara tu respuesta</h1><div class="tv-room-code">${escapeHtml(state.code)}</div><div class="tv-invite-row"><img class="arena-qr" src="${escapeHtml(qrImageUrl(state.inviteUrl))}" alt="Código QR para unirse a December Arena" width="210" height="210"><p class="tv-invite">Escanea con el celular o abre:<br><strong>${escapeHtml(state.inviteUrl)}</strong></p></div><div class="tv-config"><span>${escapeHtml(state.category)}</span><span>${modeName(state.mode)}</span><span>${state.questionSeconds} segundos</span>${state.mode === 'points' ? `<span>${state.questionCount} preguntas</span>` : ''}</div><div class="section-title"><h2>Participantes conectados</h2><strong>${state.connectedCount}/${state.capacity}</strong></div><div class="arena-player-list">${playersMarkup(state, { scores: false }) || '<p>Esperando a los jugadores…</p>'}</div></div>`;
}

function tvRoundView(state) {
  const answerOptions = state.options.map((option, index) => optionMarkup(option, index, { correctIndex: state.revealed ? state.correctIndex : null })).join('');
  const resultSummary = state.revealed ? `<div class="tv-result-summary"><strong>${state.results.correctCount} acertaron</strong><strong>${state.results.incorrectCount} fallaron</strong><strong>${state.results.unansweredCount} sin responder</strong></div>` : '';
  const allPlayers = `<div class="tv-player-grid">${playersMarkup(state, { reveal: state.revealed })}</div>`;
  const final = state.status === 'finished' ? `<div class="tv-final"><h2>${state.winner ? `Ganador: ${escapeHtml(state.winner)}` : state.manuallyEnded ? 'Partida finalizada' : 'Clasificación final'}</h2>${state.mode === 'points' ? `<div class="scoreboard">${playersMarkup(state, { reveal: state.revealed })}</div>` : ''}</div>` : '';
  return `<div class="tv-round"><div class="tv-round-top"><span>${escapeHtml(state.category)} · ${modeName(state.mode)}</span><span>Pregunta ${state.questionNumber}${state.isTieBreakQuestion ? ' · DESEMPATE' : ''}</span></div><h1 class="tv-question">${escapeHtml(state.prompt)}</h1><div class="tv-options">${answerOptions}</div><div class="tv-round-meta"><strong class="tv-clock">${state.status === 'playing' ? `${state.secondsLeft}s` : state.status === 'finished' ? 'FINAL' : 'RESULTADO'}</strong><strong class="tv-progress">${state.answeredCount}/${state.activeCount} respondieron</strong></div>${resultSummary}${allPlayers}${state.status === 'tie' ? '<div class="tie-note">Empate: el anfitrión preparará una pregunta de desempate.</div>' : ''}${final}</div>`;
}

function tvTransition(state) {
  app.innerHTML = `<section class="tv-transition" aria-live="assertive"><p>DECEMBER ARENA</p><h1>Y la respuesta era…</h1></section>`;
  const version = state.version;
  setTimeout(() => { if (currentTvState?.version === version) renderTv(currentTvState, true); }, 950);
}

function renderTv(state, skipTransition = false) {
  if (state.status === 'lobby') { app.innerHTML = lobbyTvView(state); return; }
  if (state.revealed && !skipTransition && tvTransitionVersion !== state.version) {
    tvTransitionVersion = state.version;
    tvTransition(state);
    return;
  }
  app.innerHTML = tvRoundView(state);
}

function playerView(state) {
  const player = state.players.find((candidate) => candidate.id === state.selfId);
  const isEliminated = !player?.active;
  const options = state.options.map((option, index) => {
    const correct = state.revealed && index === state.correctIndex;
    const picked = state.revealed && index === state.selfAnswerIndex;
    return `<button class="phone-option${correct ? ' is-correct' : ''}${picked && !correct ? ' is-wrong' : ''}" style="--option-color:${optionColors[index]}" data-answer="${index}" ${state.selfLocked || state.status !== 'playing' || isEliminated ? 'disabled' : ''}><span class="option-letter">${String.fromCharCode(65 + index)}</span><span>${escapeHtml(option)}</span>${correct ? '<b>✓</b>' : picked ? '<b>Tu respuesta</b>' : ''}</button>`;
  }).join('');
  const promptArea = state.status === 'lobby'
    ? `<p>La pregunta aparecerá en la pantalla pública. Espera a que el anfitrión inicie.</p>`
    : state.status === 'playing'
      ? `<p class="phone-only-note">Elige una opción. Tu respuesta se bloquea al tocarla.</p>`
      : `<p class="phone-feedback">${isEliminated ? 'Estás en modo espectador.' : state.selfAnswerIndex === state.correctIndex ? (state.mode === 'points' ? '¡Correcto! +1.000 puntos' : '¡Correcto! Sigues en juego.') : state.selfAnswerIndex === null ? 'No respondiste a tiempo.' : 'Respuesta incorrecta.'}</p>`;
  const round = state.status !== 'lobby' ? `<div class="phone-round-top"><span>${escapeHtml(state.category)}</span><strong>${state.status === 'playing' ? `${state.secondsLeft}s` : 'Resultado'}</strong></div>` : '';
  app.innerHTML = `<section class="arena-card phone-arena"><p class="eyebrow">SALA ${escapeHtml(state.code)} · ${state.players.length}/${state.capacity}</p>${round}${promptArea}<div class="phone-options">${options}</div>${state.status === 'playing' ? `<p class="helper">${state.answeredCount}/${state.activeCount} respuestas recibidas</p>` : ''}<div id="arena-action-error" class="error" role="alert"></div></section>`;
  document.querySelectorAll('[data-answer]').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('[data-answer]').forEach((choice) => { choice.disabled = true; });
    const confirmation = document.querySelector('.phone-only-note');
    if (confirmation) confirmation.textContent = 'Respuesta registrada. Espera el resultado en pantalla.';
    performAction('answer', { index: Number(button.dataset.answer) });
  }));
}

function renderState(state) {
  if (role === 'host') hostView(state);
  else if (role === 'tv') renderTv(state);
  else playerView(state);
}

async function poll() {
  try {
    const state = await api(`/api/arena/state?code=${encodeURIComponent(roomCode)}&role=${encodeURIComponent(role)}`, undefined, role === 'host' ? params.get('token') : playerToken);
    currentTvState = state;
    if (state.version === stateVersion) return;
    stateVersion = state.version;
    renderState(state);
  } catch (error) {
    app.innerHTML = `<section class="arena-card"><h1>Sala no disponible</h1><p class="error">${escapeHtml(error.message)}</p><a class="arena-secondary-link" href="/arena">Volver a December Arena</a></section>`;
  }
}

if (role) { poll(); setInterval(poll, 300); }
else showHome();
