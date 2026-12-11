const waitingView = document.querySelector("#waiting-view");
const gameView = document.querySelector("#game-view");
const closingView = document.querySelector("#closing-view");
const translationBadge = document.querySelector("#translation-badge");
const waitingConnection = document.querySelector("#screen-connection");
const roundImage = document.querySelector("#round-image");
const ambientImage = document.querySelector("#ambient-image");
const textPrompt = document.querySelector("#text-prompt");
const answerZone = document.querySelector(".answer-zone");

const MUSIC_VOLUME = 0.18;
const DUCKED_MUSIC_VOLUME = 0.055;
const MUSIC_POSITION_KEY = "december-duel-song-position";
const duelSong = new Audio("/sounds/duel_song.mp3");
const correctSound = new Audio("/sounds/correct_answer.mp3");
const wrongSound = new Audio("/sounds/wrong_answer.wav");
const endSound = new Audio("/sounds/end_round.mp3");
duelSong.loop = true;
duelSong.preload = "auto";
correctSound.preload = "auto";
wrongSound.preload = "auto";
endSound.preload = "auto";
duelSong.volume = MUSIC_VOLUME;
correctSound.volume = 0.78;
wrongSound.volume = 0.78;
endSound.volume = 0.72;

let renderedVersion = -1;
let renderedStatus = "waiting";
let finishStarted = false;
let finishComplete = false;
let fadeTimer = null;
let returnToWaitingTimer = null;
let previousAudioState = null;
let currentAudioGameId = null;
let musicResumeAppliedFor = null;
let blockedMusicGameId = null;
let pendingAudioEvent = null;
let lastOutcomeEventKey = null;
let endSoundedGameId = null;
let audioActivated = false;
let audioGestureRequired = true;
let silentPreflightActive = false;
let silentPreflightPending = false;
let duckTimer = null;

function setConnection(online) {
  const dot = waitingConnection.querySelector(".status-dot");
  dot.classList.toggle("offline", !online);
  waitingConnection.querySelector(".connection-text").textContent = online ? "Conectado · esperando al anfitrión" : "Sin conexión con el servidor";
}

function showAudioEnableButton() {
  audioGestureRequired = true;
}

function hideAudioEnableButton() {
  audioGestureRequired = false;
}

function saveMusicPosition() {
  if (!currentAudioGameId || !Number.isFinite(duelSong.currentTime)) return;
  try {
    sessionStorage.setItem(MUSIC_POSITION_KEY, JSON.stringify({ gameId: currentAudioGameId, position: duelSong.currentTime }));
  } catch {}
}

function restoreMusicPosition() {
  if (!currentAudioGameId || musicResumeAppliedFor === currentAudioGameId || duelSong.readyState < 1) return;
  musicResumeAppliedFor = currentAudioGameId;
  let position = 0;
  try {
    const saved = JSON.parse(sessionStorage.getItem(MUSIC_POSITION_KEY) || "null");
    if (saved?.gameId === currentAudioGameId && Number.isFinite(saved.position)) {
      position = Math.max(0, saved.position);
      if (Number.isFinite(duelSong.duration) && duelSong.duration > 0) position %= duelSong.duration;
    }
  } catch {}
  try { duelSong.currentTime = position; } catch {}
}

function startDuelMusic(state) {
  if (!state.gameId) return;
  const preflightWasPlaying = silentPreflightActive && !duelSong.paused;
  if (currentAudioGameId !== state.gameId) {
    saveMusicPosition();
    currentAudioGameId = state.gameId;
    musicResumeAppliedFor = null;
    blockedMusicGameId = null;
    if (preflightWasPlaying) {
      try { duelSong.currentTime = 0; } catch {}
      musicResumeAppliedFor = state.gameId;
      silentPreflightActive = false;
    } else if (duelSong.readyState >= 1) restoreMusicPosition();
    duelSong.volume = MUSIC_VOLUME;
  }
  if (duelSong.paused && blockedMusicGameId !== state.gameId) {
    try {
      const playRequest = duelSong.play();
      if (playRequest && typeof playRequest.then === "function") {
        playRequest.then(() => {
          blockedMusicGameId = null;
          audioActivated = true;
          hideAudioEnableButton();
        }).catch(() => {
          blockedMusicGameId = state.gameId;
          showAudioEnableButton();
        });
      } else {
        audioActivated = true;
        hideAudioEnableButton();
      }
    } catch {
      blockedMusicGameId = state.gameId;
      showAudioEnableButton();
    }
  }
}

function stopDuelMusic() {
  saveMusicPosition();
  duelSong.pause();
  duelSong.volume = MUSIC_VOLUME;
  blockedMusicGameId = null;
  silentPreflightActive = false;
  silentPreflightPending = false;
}

function restoreMusicVolume() {
  window.clearTimeout(duckTimer);
  duckTimer = null;
  if (previousAudioState?.status === "playing") duelSong.volume = MUSIC_VOLUME;
}

function playOneShot(kind, state) {
  const answerSound = kind === "correct" || kind === "wrong";
  const sound = kind === "correct" ? correctSound : kind === "wrong" ? wrongSound : endSound;
  if (kind === "end") {
    stopDuelMusic();
    correctSound.pause();
    wrongSound.pause();
    try { correctSound.currentTime = 0; } catch {}
    try { wrongSound.currentTime = 0; } catch {}
    restoreMusicVolume();
  }
  if (answerSound && !duelSong.paused) {
    duelSong.volume = DUCKED_MUSIC_VOLUME;
    window.clearTimeout(duckTimer);
    const fallbackDuckMs = Number.isFinite(sound.duration) && sound.duration > 0
      ? Math.ceil(sound.duration * 1_000) + 250
      : 4_000;
    duckTimer = window.setTimeout(restoreMusicVolume, fallbackDuckMs);
  }
  sound.pause();
  try { sound.currentTime = 0; } catch {}
  try {
    const playRequest = sound.play();
    if (playRequest && typeof playRequest.then === "function") {
      playRequest.then(() => {
        pendingAudioEvent = null;
        audioActivated = true;
        hideAudioEnableButton();
      }).catch(() => {
        pendingAudioEvent = { kind, gameId: state.gameId, version: state.version };
        if (answerSound) restoreMusicVolume();
        showAudioEnableButton();
      });
    }
  } catch {
    pendingAudioEvent = { kind, gameId: state.gameId, version: state.version };
    if (answerSound) restoreMusicVolume();
    showAudioEnableButton();
  }
}

function processAudioState(state) {
  const previous = previousAudioState;
  if (state.status === "playing") {
    startDuelMusic(state);
    const answerTransition = previous
      && previous.status === "playing"
      && previous.gameId === state.gameId
      && previous.phase === "turn"
      && state.phase === "revealing"
      && previous.version !== state.version;
    const eventKey = `${state.gameId}:${state.version}`;
    if (answerTransition && lastOutcomeEventKey !== eventKey) {
      lastOutcomeEventKey = eventKey;
      playOneShot(state.revealOutcome === "pass" ? "wrong" : "correct", state);
    }
  } else {
    const endedThisPage = state.status === "finished"
      && previous?.status === "playing"
      && previous.gameId === state.gameId
      && endSoundedGameId !== state.gameId;
    if (endedThisPage) {
      endSoundedGameId = state.gameId;
      playOneShot("end", state);
    } else if (!(state.status === "waiting" && (silentPreflightActive || silentPreflightPending))) {
      stopDuelMusic();
    }
  }
  previousAudioState = { status: state.status, phase: state.phase, version: state.version, gameId: state.gameId };
}

duelSong.addEventListener("loadedmetadata", restoreMusicPosition);
duelSong.addEventListener("timeupdate", saveMusicPosition);
duelSong.addEventListener("error", showAudioEnableButton);
correctSound.addEventListener("ended", restoreMusicVolume);
wrongSound.addEventListener("ended", restoreMusicVolume);
correctSound.addEventListener("error", showAudioEnableButton);
wrongSound.addEventListener("error", showAudioEnableButton);
endSound.addEventListener("error", showAudioEnableButton);
window.addEventListener("pagehide", saveMusicPosition);

function silentlyUnlockAudio(audio, { keepPlaying = false, restoreVolume = 1 } = {}) {
  if (!keepPlaying) audio.pause();
  try { audio.currentTime = 0; } catch {}
  audio.muted = false;
  audio.volume = 0;
  try {
    const request = audio.play();
    return Promise.resolve(request).then(() => {
      if (!keepPlaying) {
        audio.pause();
        try { audio.currentTime = 0; } catch {}
      }
      audio.muted = false;
      audio.volume = keepPlaying ? 0 : restoreVolume;
      return true;
    }).catch(() => {
      audio.pause();
      audio.muted = false;
      audio.volume = restoreVolume;
      return false;
    });
  } catch {
    audio.pause();
    audio.muted = false;
    audio.volume = restoreVolume;
    return Promise.resolve(false);
  }
}

function activateAudioFromGesture() {
  if (audioActivated || silentPreflightPending) return;
  const state = previousAudioState;
  blockedMusicGameId = null;
  if (state?.status === "finished" && pendingAudioEvent?.kind === "end" && pendingAudioEvent.gameId === state.gameId) {
    const pending = pendingAudioEvent;
    pendingAudioEvent = null;
    playOneShot("end", { gameId: pending.gameId, version: pending.version });
    return;
  }
  if (state?.status === "playing") {
    startDuelMusic(state);
    const pending = pendingAudioEvent;
    pendingAudioEvent = null;
    if (pending && pending.gameId === state.gameId && ["correct", "wrong"].includes(pending.kind) && state.phase === "revealing" && pending.version === state.version) {
      playOneShot(pending.kind, state);
    }
    return;
  }

  // A silent gesture on the public screen unlocks audio without adding a visible control.
  silentPreflightPending = true;
  const musicUnlock = silentPreflightActive
    ? Promise.resolve(true)
    : silentlyUnlockAudio(duelSong, { keepPlaying: true, restoreVolume: MUSIC_VOLUME });
  Promise.all([
    musicUnlock,
    silentlyUnlockAudio(correctSound, { restoreVolume: 0.78 }),
    silentlyUnlockAudio(wrongSound, { restoreVolume: 0.78 }),
    silentlyUnlockAudio(endSound, { restoreVolume: 0.72 }),
  ]).then(([musicReady, correctReady, wrongReady, endReady]) => {
    silentPreflightPending = false;
    silentPreflightActive = musicReady;
    audioActivated = musicReady && correctReady && wrongReady && endReady;
    if (audioActivated) {
      blockedMusicGameId = null;
      pendingAudioEvent = null;
      hideAudioEnableButton();
    } else {
      showAudioEnableButton();
    }
  });
}

document.addEventListener("pointerdown", () => {
  if (audioGestureRequired) activateAudioFromGesture();
}, { passive: true });
document.addEventListener("keydown", (event) => {
  if (audioGestureRequired && (event.key === "Enter" || event.key === " ")) activateAudioFromGesture();
});

function stopFinishTransition() {
  window.clearTimeout(fadeTimer);
  window.clearTimeout(returnToWaitingTimer);
  fadeTimer = null;
  returnToWaitingTimer = null;
  finishStarted = false;
  finishComplete = false;
  gameView.classList.remove("is-ending");
  closingView.classList.remove("is-rising");
  closingView.hidden = true;
}

function renderMatch(state) {
  if (renderedVersion === state.version && renderedStatus === state.status && !gameView.hidden) return;
  renderedVersion = state.version;
  renderedStatus = state.status;

  document.querySelector("#player-one-name").textContent = state.players[0].name;
  document.querySelector("#player-two-name").textContent = state.players[1].name;
  document.querySelector("#player-one-time").textContent = state.players[0].remainingSeconds;
  document.querySelector("#player-two-time").textContent = state.players[1].remainingSeconds;

  const hasImage = state.cardType === "image" && Boolean(state.image?.src);
  const hasText = state.cardType === "text" && Boolean(state.prompt);
  if (hasImage) {
    if (roundImage.getAttribute("src") !== state.image.src) roundImage.src = state.image.src;
    if (ambientImage.getAttribute("src") !== state.image.src) ambientImage.src = state.image.src;
    roundImage.alt = state.image.alt || "Imagen de la tarjeta";
  }
  roundImage.hidden = !hasImage;
  ambientImage.hidden = !hasImage;
  const answer = state.phase === "revealing" ? (state.revealedAnswer || "") : "";
  const longTextAnswer = hasText && answer.length > 60;
  textPrompt.textContent = hasText ? (longTextAnswer ? answer : state.prompt) : "";
  textPrompt.classList.toggle("is-answer", longTextAnswer);
  textPrompt.classList.toggle("is-failed-answer", longTextAnswer && state.revealOutcome === "pass");
  textPrompt.hidden = !hasText;
  answerZone.hidden = longTextAnswer;
  answerZone.classList.toggle("is-failed", state.phase === "revealing" && state.revealOutcome === "pass");

  translationBadge.hidden = !["versiculos-biblicos", "versiculos-biblicos-invertidos"].includes(state.categoryId);
  const playing = state.status === "playing";
  document.querySelector("#player-one-card").classList.toggle("is-active", playing && state.activePlayerIndex === 0);
  document.querySelector("#player-two-card").classList.toggle("is-active", playing && state.activePlayerIndex === 1);
  document.querySelector("#revealed-answer").textContent = answer && !longTextAnswer ? answer : "\u00a0";
  answerZone.classList.toggle("is-revealed", Boolean(answer && !longTextAnswer));
  waitingView.hidden = true;
  gameView.hidden = false;
}

function beginFinishTransition(state) {
  if (finishStarted || finishComplete) return;
  finishStarted = true;
  renderMatch(state);
  waitingView.hidden = true;
  closingView.hidden = true;
  gameView.hidden = false;
  gameView.classList.add("is-ending");

  fadeTimer = window.setTimeout(() => {
    gameView.hidden = true;
    closingView.hidden = false;
    requestAnimationFrame(() => closingView.classList.add("is-rising"));
    returnToWaitingTimer = window.setTimeout(() => {
      closingView.hidden = true;
      closingView.classList.remove("is-rising");
      waitingView.hidden = false;
      finishComplete = true;
    }, 2_400);
  }, 350);
}

function renderGame(state) {
  processAudioState(state);
  if (state.status === "waiting") {
    stopFinishTransition();
    renderedVersion = state.version;
    renderedStatus = state.status;
    waitingView.hidden = false;
    gameView.hidden = true;
    if (audioActivated) hideAudioEnableButton();
    else showAudioEnableButton(Boolean(pendingAudioEvent));
    return;
  }

  if (["finished", "deck_exhausted", "storage_error"].includes(state.status)) {
    beginFinishTransition(state);
    return;
  }

  stopFinishTransition();
  renderMatch(state);
}

async function syncScreen() {
  try {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo leer el estado");
    setConnection(true);
    renderGame(await response.json());
  } catch {
    setConnection(false);
  }
}

syncScreen();
window.setInterval(syncScreen, 100);
