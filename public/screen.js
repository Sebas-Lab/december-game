const waitingView = document.querySelector("#waiting-view");
const gameView = document.querySelector("#game-view");
const closingView = document.querySelector("#closing-view");
const translationBadge = document.querySelector("#translation-badge");
const waitingConnection = document.querySelector("#screen-connection");
const waitingCopy = document.querySelector("#waiting-copy");
const modePreviewView = document.querySelector("#mode-preview-view");
const modePreviewKicker = document.querySelector("#mode-preview-kicker");
const modePreviewTitle = document.querySelector("#mode-preview-title");
const modePreviewSubtitle = document.querySelector("#mode-preview-subtitle");
const modePreviewDuel = document.querySelector("#mode-preview-duel");
const modePreviewTeams = document.querySelector("#mode-preview-teams");
const modePreviewAttempts = document.querySelector("#mode-preview-attempts");
const modePreviewArena = document.querySelector("#mode-preview-arena");
const modePreviewDle = document.querySelector("#mode-preview-dle");
const dlePublicView = document.querySelector("#dle-public-view");
const dleScreenGameName = document.querySelector("#dle-screen-game-name");
const dleScreenReady = document.querySelector("#dle-screen-ready");
const dleScreenReadyTitle = document.querySelector("#dle-screen-ready-title");
const dleScreenReadyCopy = document.querySelector("#dle-screen-ready-copy");
const dleScreenRound = document.querySelector("#dle-screen-round");
const dleScreenHints = document.querySelector("#dle-screen-hints");
const dleScreenFeedback = document.querySelector("#dle-screen-feedback");
const dleScreenSolution = document.querySelector("#dle-screen-solution");
const dleScreenAnswer = document.querySelector("#dle-screen-answer");
let renderedDlePublicVersion = null;
const gameModeBadge = document.querySelector("#game-mode-badge");
const matchVersusMark = document.querySelector("#match-versus-mark");
const roundImage = document.querySelector("#round-image");
const ambientImage = document.querySelector("#ambient-image");
const textPrompt = document.querySelector("#text-prompt");
const answerZone = document.querySelector(".answer-zone");
const countdownOverlay = document.querySelector("#screen-countdown");
const countdownValueElement = document.querySelector("#screen-countdown-value");
const enableAudioButton = document.querySelector("#enable-audio");
const enableClipAudioButton = document.querySelector("#enable-audio-clip");
const audioStage = document.querySelector("#audio-stage");
const audioStageLabel = document.querySelector("#audio-stage-label");
const audioStageAnswer = document.querySelector("#audio-stage-answer");
const scoreboard = document.querySelector(".scoreboard");
const publicReveal = document.querySelector("#public-reveal");
const publicRevealText = document.querySelector("#public-reveal-text");
const attemptsGoal = document.querySelector("#attempts-goal");
const attemptsGoalValue = document.querySelector("#attempts-goal-value");
const playerOneAttemptInfo = document.querySelector("#player-one-attempt-info");
const playerOneScore = document.querySelector("#player-one-score");
const playerOneLives = document.querySelector("#player-one-lives");
const playerOneTurn = document.querySelector("#player-one-turn");
const playerTwoAttemptInfo = document.querySelector("#player-two-attempt-info");
const playerTwoScore = document.querySelector("#player-two-score");
const playerTwoLives = document.querySelector("#player-two-lives");
const playerTwoTurn = document.querySelector("#player-two-turn");
const closingMessage = document.querySelector("#closing-message");
const closingAttemptResult = document.querySelector("#closing-attempt-result");
const closingWinner = document.querySelector("#closing-winner");
const closingPlayerOneName = document.querySelector("#closing-player-one-name");
const closingPlayerTwoName = document.querySelector("#closing-player-two-name");
const closingPlayerOneScore = document.querySelector("#closing-player-one-score");
const closingPlayerTwoScore = document.querySelector("#closing-player-two-score");
const arenaPublicView = document.querySelector("#arena-public-view");
const arenaPublicCounters = document.querySelector("#arena-public-counters");
const arenaPublicRoundCounter = document.querySelector("#arena-public-round-counter");
const arenaPublicClock = document.querySelector("#arena-public-clock");
const arenaPublicLobby = document.querySelector("#arena-public-lobby");
const arenaPublicRound = document.querySelector("#arena-public-round");
const arenaPublicFinale = document.querySelector("#arena-public-finale");
const arenaPublicWinner = document.querySelector("#arena-public-winner");
const arenaPublicScoreHeading = document.querySelector("#arena-public-score-heading");
const arenaPublicRankings = document.querySelector("#arena-public-rankings");
const arenaPublicCode = document.querySelector("#arena-public-code");
const arenaPublicQr = document.querySelector("#arena-public-qr");
const arenaPublicCount = document.querySelector("#arena-public-count");
const arenaPublicQuestion = document.querySelector("#arena-public-question");
const arenaPublicAnswerHeading = document.querySelector("#arena-public-answer-heading");
const arenaPublicOptions = document.querySelector("#arena-public-options");
const arenaPublicRoundPlayers = document.querySelector("#arena-public-round-players");
let arenaRenderedVersion = -1;
let arenaRenderedCode = null;
let arenaFinaleKey = null;
let arenaShowFinale = false;
let arenaFinaleTimer = null;
let currentPublicArenaState = null;

const MUSIC_VOLUME = 0.18;
const DUCKED_MUSIC_VOLUME = 0.055;
const MUSIC_POSITION_KEY = "december-duel-song-position";
const duelSong = new Audio("/sounds/duel_song.mp3");
const correctSound = new Audio("/sounds/correct_answer.mp3");
const wrongSound = new Audio("/sounds/wrong_answer.mp3");
const endSound = new Audio("/sounds/end_round.mp3");
const roundClip = new Audio("/sounds/correct_answer.mp3");
duelSong.loop = true;
duelSong.preload = "auto";
correctSound.preload = "auto";
wrongSound.preload = "auto";
endSound.preload = "auto";
roundClip.preload = "none";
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
let countdownAudioContext = null;
let pendingCountdownCue = null;
let lastCountdownCueKey = null;
let lastRoundClipKey = null;
let roundClipStartTimer = null;
let scheduledRoundClipKey = null;
let previousAttemptsSnapshot = null;
let activeRoundClipPlayback = null;
let activeImageDisplayRequest = null;
const screenClientId = (() => {
  const createId = () => window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    const existing = sessionStorage.getItem("december-screen-client-id");
    if (existing) return existing;
    const created = createId();
    sessionStorage.setItem("december-screen-client-id", created);
    return created;
  } catch {
    const prefix = "december-screen-client:";
    try {
      if (window.name.startsWith(prefix)) return window.name.slice(prefix.length);
      const created = createId();
      window.name = `${prefix}${created}`;
      return created;
    } catch {
      return createId();
    }
  }
})();

function sendImageDisplayEvent(event, request, retry = 0) {
  if (!request || activeImageDisplayRequest !== request) return Promise.resolve(null);
  return fetch("/api/image-display", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({
      gameId: request.gameId,
      sequence: request.sequence,
      clientId: screenClientId,
      event,
    }),
  }).then(async (response) => {
    const result = { ok: response.ok, status: response.status, body: await response.json() };
    if (!result.ok && result.status !== 409 && retry < 8 && activeImageDisplayRequest === request) {
      window.setTimeout(() => sendImageDisplayEvent(event, request, retry + 1), 500);
    }
    return result;
  }).catch(() => {
    if (retry < 8 && activeImageDisplayRequest === request) {
      window.setTimeout(() => sendImageDisplayEvent(event, request, retry + 1), 500);
    }
    return null;
  });
}

roundImage.addEventListener("load", () => {
  const request = activeImageDisplayRequest;
  if (!request || roundImage.getAttribute("src") !== request.displaySrc
    || roundImage.currentSrc && !roundImage.currentSrc.includes(`dg-image-seq=${request.sequence}`)) return;
  const decoded = typeof roundImage.decode === "function" ? roundImage.decode() : Promise.resolve();
  Promise.resolve(decoded)
    .then(() => {
      if (activeImageDisplayRequest === request) sendImageDisplayEvent("loaded", request);
    })
    .catch(() => {
      if (activeImageDisplayRequest === request) sendImageDisplayEvent("error", request);
    });
});

roundImage.addEventListener("error", () => {
  const request = activeImageDisplayRequest;
  if (request && roundImage.getAttribute("src") === request.displaySrc
    && (!roundImage.currentSrc || roundImage.currentSrc.includes(`dg-image-seq=${request.sequence}`))) {
    sendImageDisplayEvent("error", request);
  }
});

function gameModeLabel(gameMode) {
  const sharedPresentation = window.DecemberGameSetup?.getModePresentation(gameMode);
  if (sharedPresentation && gameMode) return sharedPresentation.label;
  return ({
    duel: "1 vs 1",
    "free-for-all": "Batalla por equipos",
    attempts: "Por intentos",
    arena: "Arena",
    dle: "DLE",
  })[gameMode] || "";
}

function setConnection(online) {
  const dot = waitingConnection.querySelector(".status-dot");
  dot.classList.toggle("offline", !online);
  waitingConnection.querySelector(".connection-text").textContent = online ? "Conectado · esperando al anfitrión" : "Sin conexión con el servidor";
}

function showAudioEnableButton() {
  audioGestureRequired = true;
  if (enableAudioButton && !countdownOverlay.hidden) enableAudioButton.hidden = false;
  if (enableClipAudioButton && pendingAudioEvent?.kind === "clip" && !audioStage.hidden) enableClipAudioButton.hidden = false;
}

function hideAudioEnableButton() {
  audioGestureRequired = false;
  if (enableAudioButton) enableAudioButton.hidden = true;
  if (enableClipAudioButton) enableClipAudioButton.hidden = true;
}

function unlockCountdownAudioFromGesture() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  try {
    if (!countdownAudioContext) countdownAudioContext = new AudioContextClass();
    if (countdownAudioContext.state === "suspended") {
      countdownAudioContext.resume().then(() => {
        if (pendingCountdownCue) {
          const pending = pendingCountdownCue;
          pendingCountdownCue = null;
          playCountdownPercussion(pending.value, pending.gameId);
        }
      }).catch(showAudioEnableButton);
    } else if (pendingCountdownCue) {
      const pending = pendingCountdownCue;
      pendingCountdownCue = null;
      playCountdownPercussion(pending.value, pending.gameId);
    }
  } catch {
    showAudioEnableButton();
  }
}

function playCountdownPercussion(value, gameId) {
  const key = `${gameId}:${value}`;
  if (lastCountdownCueKey === key) return;
  let playedKeys = [];
  try { playedKeys = JSON.parse(sessionStorage.getItem("december-countdown-cues") || "[]"); } catch {}
  if (playedKeys.includes(key)) return;
  const context = countdownAudioContext;
  if (!context || context.state !== "running") {
    pendingCountdownCue = { value, gameId };
    showAudioEnableButton();
    return;
  }
  lastCountdownCueKey = key;
  try { sessionStorage.setItem("december-countdown-cues", JSON.stringify([...playedKeys, key].slice(-32))); } catch {}
  try {
    const now = context.currentTime;
    const makeTone = (frequency, endFrequency, duration, peak, type = "sine", delay = 0) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now + delay);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + delay + duration);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(peak, now + delay + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + delay);
      oscillator.stop(now + delay + duration + 0.02);
    };
    if (value === "¡YA!") {
      makeTone(180, 48, 0.32, 0.7, "triangle");
      makeTone(720, 240, 0.2, 0.24, "sine", 0.025);
    } else {
      makeTone(145, 54, 0.2, 0.55, "triangle");
    }
  } catch {
    showAudioEnableButton();
  }
}

function processCountdownSound(state) {
  const value = state.countdownValue;
  if (!value || !state.gameId) {
    if (pendingCountdownCue?.gameId === state.gameId) pendingCountdownCue = null;
    return;
  }
  const key = `${state.gameId}:${value}`;
  if (lastCountdownCueKey === key) return;
  let playedKeys = [];
  try { playedKeys = JSON.parse(sessionStorage.getItem("december-countdown-cues") || "[]"); } catch {}
  if (playedKeys.includes(key)) return;
  playCountdownPercussion(value, state.gameId);
}

function renderCountdown(state) {
  const value = state.countdownValue || null;
  countdownOverlay.hidden = !value;
  countdownValueElement.textContent = value || "";
  countdownOverlay.classList.toggle("is-go", value === "¡YA!");
  enableAudioButton.hidden = true;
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

function sendAudioPlaybackEvent(event, playback) {
  if (!playback) return Promise.resolve(null);
  return fetch("/api/audio-playback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: event !== "started",
    body: JSON.stringify({
      gameId: playback.gameId,
      sequence: playback.sequence,
      clientId: playback.clientId,
      playbackId: playback.playbackId,
      playbackStartedAt: playback.playbackStartedAt,
      event,
    }),
  }).then(async (response) => ({ ok: response.ok, body: await response.json() }))
    .catch(() => null);
}

function stopRoundClip({ preservePendingFailure = false } = {}) {
  if (roundClipStartTimer !== null) window.clearTimeout(roundClipStartTimer);
  roundClipStartTimer = null;
  scheduledRoundClipKey = null;
  activeRoundClipPlayback = null;
  roundClip.pause();
  try { roundClip.currentTime = 0; } catch {}
  if (!preservePendingFailure && pendingAudioEvent?.kind === "clip") pendingAudioEvent = null;
}

function scheduleRoundClip(state) {
  const key = `${state.gameId}:${state.audioPlaySequence}`;
  if (scheduledRoundClipKey === key) return;
  if (roundClipStartTimer !== null) window.clearTimeout(roundClipStartTimer);
  scheduledRoundClipKey = key;
  roundClipStartTimer = window.setTimeout(() => {
    roundClipStartTimer = null;
    scheduledRoundClipKey = null;
    const current = previousAudioState;
    if (current?.status !== "playing" || current.gameId !== state.gameId
      || current.audioPlaySequence !== state.audioPlaySequence || current.audioUrl !== state.audioUrl
      || current.countdownValue || !["turn", "listening"].includes(current.phase)) return;
    playRoundClip(state);
  }, 350);
}

function playRoundClip(state, fromGesture = false) {
  if (!state.audioUrl || !state.gameId || state.audioPlaySequence === null) return;
  const key = `${state.gameId}:${state.audioPlaySequence}`;
  if (lastRoundClipKey === key && !(fromGesture && pendingAudioEvent?.kind === "clip" && pendingAudioEvent.key === key)) return;
  lastRoundClipKey = key;
  stopRoundClip();
  const playback = {
    key,
    gameId: state.gameId,
    sequence: state.audioPlaySequence,
    clientId: screenClientId,
    playbackId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    playbackStartedAt: Date.now(),
    endedSent: false,
    errorSent: false,
  };
  activeRoundClipPlayback = playback;
  roundClip.src = state.audioUrl;

  const reportStarted = () => {
    if (activeRoundClipPlayback !== playback) return;
    pendingAudioEvent = null;
    audioActivated = true;
    hideAudioEnableButton();
    sendAudioPlaybackEvent("started", playback).then((result) => {
      if (result?.ok && result.body?.accepted === false && activeRoundClipPlayback === playback) stopRoundClip();
    });
  };
  const reportFailure = () => {
    if (activeRoundClipPlayback !== playback || playback.errorSent) return;
    playback.errorSent = true;
    pendingAudioEvent = { kind: "clip", key, gameId: playback.gameId, sequence: playback.sequence };
    showAudioEnableButton();
    sendAudioPlaybackEvent("error", playback);
  };

  try {
    const request = roundClip.play();
    if (request && typeof request.then === "function") request.then(reportStarted).catch(reportFailure);
    else reportStarted();
  } catch {
    reportFailure();
  }
}

roundClip.addEventListener("ended", () => {
  const playback = activeRoundClipPlayback;
  if (!playback || playback.endedSent || !roundClip.ended) return;
  playback.endedSent = true;
  pendingAudioEvent = null;
  hideAudioEnableButton();
  sendAudioPlaybackEvent("ended", playback);
});
roundClip.addEventListener("error", () => {
  const playback = activeRoundClipPlayback;
  if (playback && roundClip.error) {
    if (playback.errorSent) return;
    playback.errorSent = true;
    pendingAudioEvent = { kind: "clip", key: playback.key, gameId: playback.gameId, sequence: playback.sequence };
    sendAudioPlaybackEvent("error", playback);
  }
  showAudioEnableButton();
});

function audioStateSnapshot(state) {
  return {
    status: state.status,
    phase: state.phase,
    version: state.version,
    gameId: state.gameId,
    mode: state.mode,
    gameMode: gameModeForState(state),
    cardType: state.cardType,
    audioUrl: state.audioUrl,
    audioPlaySequence: state.audioPlaySequence,
    countdownValue: state.countdownValue,
    players: Array.isArray(state.players) ? state.players.map((player) => ({ score: player.score, attemptsRemaining: player.attemptsRemaining })) : [],
  };
}

function processAudioState(state) {
  const previous = previousAudioState;
  const gameMode = gameModeForState(state);
  const suppressGameMusic = ["letra-de-canciones", "sonidos-populares"].includes(state.categoryId);
  const hasAudioCard = state.status === "playing" && state.cardType === "audio" && Boolean(state.audioUrl);
  const clipInProgress = hasAudioCard
    && (state.audioPlaybackStatus === undefined || ["pending", "playing"].includes(state.audioPlaybackStatus));

  const duelAudioWaiting = hasAudioCard && state.phase === "listening";
  const previousAudioIsDifferent = previous?.status === "playing" && previous.gameId === state.gameId
    && previous.cardType === "audio"
    && (!hasAudioCard || previous.audioPlaySequence !== state.audioPlaySequence);
  if (previousAudioIsDifferent || (hasAudioCard && state.phase === "revealing")) stopRoundClip();

  if (duelAudioWaiting) {
    if (clipInProgress || suppressGameMusic) stopDuelMusic();
    else startDuelMusic(state);
    if (state.audioPlaybackStatus === "pending" && !state.countdownValue) {
      const key = `${state.gameId}:${state.audioPlaySequence}`;
      const needsBreather = previous?.gameId !== state.gameId || previous.audioUrl !== state.audioUrl
        || (previous.countdownValue === "¡YA!" && !state.countdownValue);
      if (scheduledRoundClipKey !== key) {
        if (needsBreather && lastRoundClipKey !== key) scheduleRoundClip(state);
        else playRoundClip(state);
      }
    }
    else if (!clipInProgress) stopRoundClip({ preservePendingFailure: hasAudioCard && state.audioPlaybackStatus === "error" });
    previousAudioState = audioStateSnapshot(state);
    return;
  }

  if (state.status === "playing") {
    if (clipInProgress || suppressGameMusic) stopDuelMusic();
    else startDuelMusic(state);
    if (hasAudioCard && clipInProgress && state.phase === "turn" && !state.countdownValue) {
      const key = `${state.gameId}:${state.audioPlaySequence}`;
      const needsBreather = previous?.gameId !== state.gameId || previous.audioUrl !== state.audioUrl
        || (previous.countdownValue === "¡YA!" && !state.countdownValue);
      if (scheduledRoundClipKey !== key) {
        if (needsBreather && lastRoundClipKey !== key) scheduleRoundClip(state);
        else playRoundClip(state);
      }
    } else stopRoundClip({ preservePendingFailure: hasAudioCard && state.audioPlaybackStatus === "error" });
    const answerTransition = previous
      && previous.status === "playing"
      && previous.gameId === state.gameId
      && ["turn", "listening"].includes(previous.phase)
      && state.phase === "revealing"
      && previous.version !== state.version;
    const wrongAttemptTransition = gameMode === "attempts"
      && previous?.status === "playing"
      && previous.gameId === state.gameId
      && (state.players || []).some((player, index) => Number(player.attemptsRemaining) < Number(previous.players?.[index]?.attemptsRemaining));
    const eventKey = `${state.gameId}:${state.version}`;
    if ((answerTransition || wrongAttemptTransition) && lastOutcomeEventKey !== eventKey) {
      lastOutcomeEventKey = eventKey;
      const outcome = wrongAttemptTransition && !answerTransition || state.revealOutcome === "pass" ? "wrong" : "correct";
      playOneShot(outcome, state);
    }
  } else {
    stopRoundClip();
    const endedThisPage = ["finished", "deck_exhausted"].includes(state.status)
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
  previousAudioState = audioStateSnapshot(state);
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
  unlockCountdownAudioFromGesture();
  const state = previousAudioState;
  if (state?.status === "playing" && state.cardType === "audio" && pendingAudioEvent?.kind === "clip" && pendingAudioEvent.gameId === state.gameId) {
    playRoundClip(state, true);
    return;
  }
  if (audioActivated || silentPreflightPending) return;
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
    silentlyUnlockAudio(roundClip, { restoreVolume: 1 }),
    silentlyUnlockAudio(correctSound, { restoreVolume: 0.78 }),
    silentlyUnlockAudio(wrongSound, { restoreVolume: 0.78 }),
    silentlyUnlockAudio(endSound, { restoreVolume: 0.72 }),
  ]).then(([musicReady, clipReady, correctReady, wrongReady, endReady]) => {
    silentPreflightPending = false;
    silentPreflightActive = musicReady;
    audioActivated = musicReady && clipReady && correctReady && wrongReady && endReady;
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
  closingView.classList.remove("is-rising", "is-final-score", "is-final-score-rising");
  closingView.hidden = true;
  closingAttemptResult.hidden = true;
}

function renderPreviewAttemptLives(container, count) {
  const total = Math.max(1, Math.min(8, Number(count) || 2));
  container.replaceChildren(...Array.from({ length: total }, () => {
    const marker = document.createElement("i");
    return marker;
  }));
  container.setAttribute("aria-label", `${total} intentos por turno`);
}

function renderModePreview(state) {
  const mode = state.selectedGameMode;
  const labels = {
    duel: { kicker: "COMBATE UNO CONTRA UNO", title: "1 vs 1", subtitle: "Dos lados. Un solo centro de batalla." },
    "free-for-all": { kicker: "MODO GRUPAL", title: "Batalla por equipos", subtitle: "Dos frentes se encuentran en una batalla abierta para todo el grupo." },
    attempts: { kicker: "SUPERVIVENCIA Y PUNTOS", title: "Por intentos", subtitle: "Administra tus oportunidades y alcanza la meta antes que tu rival." },
    arena: { kicker: "MULTIJUGADOR EN PANTALLA COMPARTIDA", title: "December Arena", subtitle: "Una sala para todos. La invitación aparece al abrir el lobby." },
    dle: { kicker: "RETO DE IDENTIFICACIÓN", title: "DLE", subtitle: "LoLdle · PokémonDle · BibliaDle" },
  };
  const config = labels[mode];
  if (!config) {
    modePreviewView.hidden = true;
    return;
  }
  modePreviewView.dataset.mode = mode;
  modePreviewKicker.textContent = config.kicker;
  modePreviewTitle.textContent = config.title;
  modePreviewSubtitle.textContent = config.subtitle;
  for (const [key, section] of [["duel", modePreviewDuel], ["free-for-all", modePreviewTeams], ["attempts", modePreviewAttempts], ["arena", modePreviewArena], ["dle", modePreviewDle]]) {
    section.hidden = key !== mode;
  }
  const players = Array.isArray(state.setupPreview?.players) ? state.setupPreview.players : [];
  document.querySelector("#preview-player-one").textContent = String(players[0] || "Jugador 1").trim() || "Jugador 1";
  document.querySelector("#preview-player-two").textContent = String(players[1] || "Jugador 2").trim() || "Jugador 2";
  document.querySelector("#preview-attempt-player-one").textContent = String(players[0] || "JUGADOR 01").trim() || "JUGADOR 01";
  document.querySelector("#preview-attempt-player-two").textContent = String(players[1] || "JUGADOR 02").trim() || "JUGADOR 02";
  document.querySelector("#preview-points-to-win").textContent = String(Math.max(1, Number(state.setupPreview?.pointsToWin) || 7));
  const maxAttempts = Math.max(1, Math.min(8, Number(state.setupPreview?.maxAttempts) || 2));
  renderPreviewAttemptLives(document.querySelector("#preview-attempt-lives-one"), maxAttempts);
  renderPreviewAttemptLives(document.querySelector("#preview-attempt-lives-two"), maxAttempts);
  waitingView.hidden = true;
  gameView.hidden = true;
  closingView.hidden = true;
  dlePublicView.hidden = true;
  modePreviewView.hidden = false;
}

function renderDlePublic(state) {
  if (renderedDlePublicVersion === state.version && !dlePublicView.hidden) return;
  renderedDlePublicVersion = state.version;
  waitingView.hidden = true;
  modePreviewView.hidden = true;
  gameView.hidden = true;
  closingView.hidden = true;
  dlePublicView.hidden = false;
  dleScreenGameName.textContent = state.gameName || "";
  const ready = state.status === "ready" || state.status === "idle";
  dleScreenReady.hidden = !ready;
  dleScreenRound.hidden = ready;
  dleScreenReadyTitle.textContent = state.gameName || "DLE";
  dleScreenReadyCopy.textContent = ready
    ? state.status === "idle" ? "El host elegirá LoLdle, PokémonDle o BibliaDle desde su panel." : "El reto está preparado. El host puede iniciar cuando quiera."
    : "El host registra cada intento que escucha en voz alta.";
  if (ready) {
    dleScreenSolution.hidden = true;
    dleScreenFeedback.replaceChildren();
    dleScreenHints.replaceChildren();
    return;
  }

  const isClueGame = state.feedbackMode === "clues";
  const clues = Array.isArray(state.revealedClues) ? state.revealedClues : [];
  dleScreenHints.hidden = !isClueGame || clues.length === 0;
  dleScreenHints.replaceChildren();
  if (isClueGame) {
    clues.forEach((clue, index) => {
      const item = document.createElement("div");
      item.className = "dle-screen-hint";
      const label = document.createElement("span");
      label.textContent = `PISTA ${index + 1}`;
      const text = document.createElement("strong");
      text.textContent = typeof clue === "string" ? clue : clue.text || "";
      item.append(label, text);
      dleScreenHints.append(item);
    });
  }

  dleScreenFeedback.replaceChildren();
  const guesses = Array.isArray(state.guesses) ? state.guesses : [];
  if (guesses.length === 0) {
    const empty = document.createElement("div");
    empty.className = "dle-screen-empty";
    empty.textContent = isClueGame ? "LEE LAS PISTAS Y ESCUCHA EL PRIMER INTENTO" : "ESPERANDO EL PRIMER INTENTO";
    dleScreenFeedback.append(empty);
  } else {
    for (const guess of guesses) {
      const feedback = Array.isArray(guess.feedback) ? guess.feedback : [];
      const row = document.createElement("article");
      row.className = "dle-screen-feedback-row";
      row.style.setProperty("--feedback-count", String(Math.max(1, feedback.length)));
      const name = document.createElement("strong");
      name.className = "dle-screen-guess-name";
      name.textContent = guess.name || "Intento";
      row.append(name);
      for (const item of feedback) {
        const cell = document.createElement("div");
        cell.className = `dle-screen-feedback-cell is-${item.result || "wrong"}`;
        const fieldLabel = document.createElement("small");
        fieldLabel.textContent = item.label || "PISTA";
        const value = document.createElement("strong");
        value.textContent = item.mark || (item.result === "correct" ? "✓" : "×");
        if (item.value) {
          const guessedValue = document.createElement("small");
          guessedValue.textContent = item.value;
          cell.append(fieldLabel, value, guessedValue);
        } else cell.append(fieldLabel, value);
        row.append(cell);
      }
      if (isClueGame) {
        const result = document.createElement("div");
        result.className = `dle-screen-feedback-cell is-${guess.correct ? "correct" : "wrong"}`;
        const label = document.createElement("small");
        label.textContent = "RESULTADO";
        const mark = document.createElement("strong");
        mark.textContent = guess.correct ? "✓" : "INTENTO";
        result.append(label, mark);
        row.append(result);
      }
      dleScreenFeedback.append(row);
    }
  }
  const finished = state.status === "finished";
  dleScreenSolution.hidden = !finished;
  dleScreenAnswer.textContent = finished ? state.answer || "" : "";
}

function gameModeForState(state) {
  if (["duel", "free-for-all", "attempts"].includes(state.gameMode)) return state.gameMode;
  return state.mode === "free-for-all" ? "free-for-all" : "duel";
}

function renderAttemptPlayerLives(container, player, maxAttempts) {
  const remaining = Math.max(0, Math.min(maxAttempts, Number(player?.attemptsRemaining) || 0));
  const markers = [];
  for (let index = 0; index < maxAttempts; index++) {
    const available = index < remaining;
    const marker = document.createElement("span");
    marker.className = `screen-life${available ? " is-available" : " is-consumed"}`;
    marker.textContent = available ? "●" : "○";
    marker.dataset.attemptIndex = String(index);
    marker.setAttribute("aria-hidden", "true");
    markers.push(marker);
  }
  container.replaceChildren(...markers);
  container.setAttribute("aria-label", `${remaining} de ${maxAttempts} intentos disponibles`);
  return { remaining, markers };
}

function revealHymnAnswer(prompt, answer) {
  const lines = String(prompt || "").split("\n");
  if ((lines.at(-1) || "").trim() === "_______?") lines.pop();
  const firstBlank = lines.findIndex((line) => /^_{4,}$/u.test(line.trim()));
  if (firstBlank < 0) return `${prompt || ""}\n${answer || ""}`.trim();
  let lastBlank = firstBlank;
  while (lastBlank + 1 < lines.length && /^_{4,}$/u.test(lines[lastBlank + 1].trim())) lastBlank += 1;
  lines.splice(firstBlank, lastBlank - firstBlank + 1, ...String(answer || "").split("\n"));
  return lines.join("\n");
}

const INLINE_COMPLETION_CATEGORIES = new Set([
  "operaciones-matematicas", "palabras-incompletas", "refranes-dichos-incompletos",
]);

function revealInlineAnswer(categoryId, prompt, answer) {
  const clue = String(prompt || "").trim();
  const solution = String(answer || "").trim();
  if (categoryId === "operaciones-matematicas") {
    const expression = clue.endsWith(" = ?") ? clue.slice(0, -4) : clue;
    return `${expression} = ${solution}`;
  }
  if (categoryId === "palabras-incompletas") return solution;
  if (categoryId === "refranes-dichos-incompletos") {
    const prefix = clue.endsWith("…") ? clue.slice(0, -1).trimEnd() : clue.endsWith("...") ? clue.slice(0, -3).trimEnd() : clue;
    const continuation = solution ? `${solution[0].toLocaleLowerCase("es")}${solution.slice(1)}` : "";
    const completed = `${prefix} ${continuation}`.trim();
    return completed.endsWith(".") || completed.endsWith("!") || completed.endsWith("?") ? completed : `${completed}.`;
  }
  return clue;
}

function renderMatch(state) {
  if (renderedVersion === state.version && renderedStatus === state.status && !gameView.hidden) return;
  renderedVersion = state.version;
  renderedStatus = state.status;

  const gameMode = gameModeForState(state);
  gameModeBadge.textContent = gameModeLabel(gameMode);
  gameModeBadge.hidden = !gameModeBadge.textContent;
  const isFreeForAll = gameMode === "free-for-all";
  const isAttempts = gameMode === "attempts";
  const players = Array.isArray(state.players) ? state.players : [];
  const playerOneCard = document.querySelector("#player-one-card");
  const playerTwoCard = document.querySelector("#player-two-card");
  const playerOneName = document.querySelector("#player-one-name");
  const playerTwoName = document.querySelector("#player-two-name");
  const playerOneTimer = document.querySelector("#player-one-card .timer");
  const playerTwoTimer = document.querySelector("#player-two-card .timer");
  const playerOneAttempts = document.querySelector("#player-one-attempt-info");
  const playerTwoAttempts = document.querySelector("#player-two-attempt-info");
  const playerOneTurn = document.querySelector("#player-one-turn");
  const playerTwoTurn = document.querySelector("#player-two-turn");
  const playerOneScore = document.querySelector("#player-one-score");
  const playerTwoScore = document.querySelector("#player-two-score");
  const playerOneLives = document.querySelector("#player-one-lives");
  const playerTwoLives = document.querySelector("#player-two-lives");
  const playerOne = players[0] || {};
  const playerTwo = players[1] || {};
  const playing = state.status === "playing";
  const maxAttempts = Number.isSafeInteger(state.maxAttempts) && state.maxAttempts > 0 ? state.maxAttempts : 0;

  gameView.classList.toggle("is-duel", gameMode === "duel");
  gameView.classList.toggle("is-free-for-all", isFreeForAll);
  gameView.classList.toggle("is-attempts", isAttempts);
  matchVersusMark.hidden = gameMode !== "duel" || state.phase === "revealing";
  scoreboard.hidden = isFreeForAll;
  scoreboard.setAttribute("aria-label", isAttempts ? "Nombres, puntuación e intentos" : "Nombres, tiempos y respuesta");
  playerOneAttempts.hidden = !isAttempts;
  playerTwoAttempts.hidden = !isAttempts;
  playerOneTimer.hidden = !["duel"].includes(gameMode);
  playerTwoTimer.hidden = !["duel"].includes(gameMode);
  attemptsGoal.hidden = !isAttempts || state.phase === "revealing";
  attemptsGoalValue.textContent = String(state.pointsToWin ?? "");

  if (!isFreeForAll && players.length >= 2) {
    playerOneName.textContent = playerOne.name || "";
    playerTwoName.textContent = playerTwo.name || "";
    if (gameMode === "duel") {
      document.querySelector("#player-one-time").textContent = playerOne.remainingSeconds ?? "";
      document.querySelector("#player-two-time").textContent = playerTwo.remainingSeconds ?? "";
    } else if (isAttempts) {
      playerOneScore.textContent = String(Number(playerOne.score) || 0);
      playerTwoScore.textContent = String(Number(playerTwo.score) || 0);
      playerOneTurn.hidden = !(playing && state.activePlayerIndex === 0);
      playerTwoTurn.hidden = !(playing && state.activePlayerIndex === 1);
      const currentLives = [
        renderAttemptPlayerLives(playerOneLives, playerOne, maxAttempts),
        renderAttemptPlayerLives(playerTwoLives, playerTwo, maxAttempts),
      ];
      const sameGame = previousAttemptsSnapshot?.gameId === state.gameId;
      if (sameGame && state.version !== previousAttemptsSnapshot.version) {
        previousAttemptsSnapshot.remaining.forEach((previousRemaining, playerIndex) => {
          const nextRemaining = currentLives[playerIndex].remaining;
          for (let lostIndex = nextRemaining; lostIndex < previousRemaining; lostIndex++) {
            const marker = currentLives[playerIndex].markers[lostIndex];
            if (!marker) continue;
            marker.classList.add("is-breaking");
            marker.addEventListener("animationend", () => marker.classList.remove("is-breaking"), { once: true });
          }
        });
      }
      previousAttemptsSnapshot = {
        gameId: state.gameId,
        version: state.version,
        remaining: currentLives.map((item) => item.remaining),
      };
    }
  }
  if (!isAttempts) previousAttemptsSnapshot = null;

  playerOneCard.classList.toggle("is-active", playing && !isFreeForAll && state.activePlayerIndex === 0);
  playerTwoCard.classList.toggle("is-active", playing && !isFreeForAll && state.activePlayerIndex === 1);

  const hasImage = state.cardType === "image" && Boolean(state.image?.src);
  const hasText = state.cardType === "text" && Boolean(state.prompt);
  const hasImagePrompt = hasImage && Boolean(state.prompt);
  const hasPrompt = hasText || hasImagePrompt;
  const isHymnPrompt = state.categoryId === "himnos-coros-estrofa" && state.cardType === "text";
  const isInlineCompletionPrompt = INLINE_COMPLETION_CATEGORIES.has(state.categoryId) && state.cardType === "text";
  if (hasImage) {
    const sequence = Number.isSafeInteger(state.imageSequence) ? state.imageSequence : 0;
    const imageKey = `${state.gameId}:${sequence}:${state.image.src}`;
    if (activeImageDisplayRequest?.key !== imageKey) {
      const separator = state.image.src.includes("?") ? "&" : "?";
      const displaySrc = `${state.image.src}${separator}dg-image-seq=${sequence}`;
      activeImageDisplayRequest = { key: imageKey, gameId: state.gameId, sequence, displaySrc };
      if (["ready", "error"].includes(state.imageLoadStatus)) sendImageDisplayEvent("loading", activeImageDisplayRequest);
      roundImage.src = displaySrc;
      ambientImage.src = displaySrc;
    }
    roundImage.alt = state.image.alt || "Imagen de la tarjeta";
  } else activeImageDisplayRequest = null;
  roundImage.hidden = !hasImage;
  ambientImage.hidden = !hasImage;
  const hasAudio = state.cardType === "audio" && Boolean(state.audioUrl);
  audioStage.hidden = !hasAudio;
  audioStage.classList.toggle("is-playing", hasAudio && state.audioPlaybackStatus !== "error" && ["turn", "listening"].includes(state.phase));
  const answer = state.phase === "revealing" ? (state.revealedAnswer || "") : "";
  audioStageLabel.textContent = state.audioPlaybackStatus === "error"
    ? "No se pudo reproducir · toca para reintentar"
    : state.gameMode === "duel" && state.phase === "listening" ? "Escucha el clip · el reloj está pausado" : "Escucha el clip";
  audioStageLabel.hidden = Boolean(answer);
  audioStageAnswer.textContent = answer;
  audioStageAnswer.hidden = !answer;
  enableClipAudioButton.hidden = !(hasAudio && pendingAudioEvent?.kind === "clip");
  const longTextAnswer = !isFreeForAll && hasText && answer.length > 60;
  const isHymnReveal = isHymnPrompt && state.phase === "revealing" && Boolean(answer);
  const isInlineCompletionReveal = isInlineCompletionPrompt && state.phase === "revealing" && Boolean(answer);
  const showPromptAnswer = longTextAnswer || isHymnReveal || isInlineCompletionReveal;
  const promptText = String(state.prompt || "");
  const hymnPromptWithQuestion = isHymnPrompt && !promptText.trimEnd().endsWith("_______?")
    ? `${promptText}\n_______?`
    : promptText;
  const visibleTextPrompt = isHymnReveal
    ? revealHymnAnswer(promptText, answer)
    : isInlineCompletionReveal
      ? revealInlineAnswer(state.categoryId, promptText, answer)
      : longTextAnswer ? answer : isHymnPrompt ? hymnPromptWithQuestion : state.prompt;
  const isMathReveal = isInlineCompletionReveal && state.categoryId === "operaciones-matematicas";
  if (hasPrompt && isMathReveal) {
    const expression = promptText.endsWith(" = ?")
      ? promptText.slice(0, -4)
      : promptText.endsWith("?") ? promptText.slice(0, -1).trimEnd() : promptText.trimEnd();
    const answerLine = document.createElement("span");
    answerLine.classList.add("inline-math-line");
    const answerValue = document.createElement("span");
    answerValue.classList.add("inline-math-answer");
    answerValue.classList.add(state.revealOutcome === "pass" ? "is-failed" : "is-correct");
    answerValue.textContent = answer;
    answerLine.replaceChildren(document.createTextNode(`${expression} = `), answerValue);
    textPrompt.replaceChildren(answerLine);
  } else textPrompt.textContent = hasPrompt ? `${visibleTextPrompt || ""}` : "";
  textPrompt.classList.toggle("is-hymn-prompt", isHymnPrompt);
  textPrompt.classList.toggle("is-answer", showPromptAnswer && !isMathReveal);
  textPrompt.classList.toggle("is-failed-answer", showPromptAnswer && !isMathReveal && state.revealOutcome === "pass");
  textPrompt.hidden = !hasPrompt;
  answerZone.hidden = isFreeForAll;
  answerZone.classList.toggle("is-failed", state.phase === "revealing" && state.revealOutcome === "pass");
  const showPublicReveal = isFreeForAll && !isHymnPrompt && !isInlineCompletionPrompt && state.status === "playing" && state.phase === "revealing"
    && state.cardType !== "audio" && Boolean(state.revealedAnswer);
  publicReveal.hidden = !showPublicReveal;
  publicRevealText.textContent = showPublicReveal ? state.revealedAnswer : "";

  translationBadge.hidden = isFreeForAll || !["versiculos-biblicos", "versiculos-biblicos-invertidos"].includes(state.categoryId);
  document.querySelector("#revealed-answer").textContent = answer && !showPromptAnswer ? answer : "\u00a0";
  answerZone.classList.toggle("is-revealed", Boolean(answer && !showPromptAnswer));
  waitingView.hidden = true;
  modePreviewView.hidden = true;
  dlePublicView.hidden = true;
  gameView.hidden = false;
}

function beginFinishTransition(state) {
  if (finishStarted || finishComplete) return;
  finishStarted = true;
  const gameMode = gameModeForState(state);
  const showFinalScore = gameMode === "attempts" && Boolean(state.winner);
  closingAttemptResult.hidden = !showFinalScore;
  closingView.classList.toggle("is-final-score", showFinalScore);
  closingMessage.classList.toggle("is-neutral-finish", gameMode === "free-for-all");
  if (gameMode === "attempts" && state.winner) {
    closingMessage.textContent = "Partida finalizada";
    closingWinner.textContent = state.winner;
    closingPlayerOneName.textContent = state.players?.[0]?.name || "Jugador 1";
    closingPlayerTwoName.textContent = state.players?.[1]?.name || "Jugador 2";
    closingPlayerOneScore.textContent = String(Number(state.players?.[0]?.score) || 0);
    closingPlayerTwoScore.textContent = String(Number(state.players?.[1]?.score) || 0);
  } else {
    closingMessage.textContent = gameMode === "free-for-all"
      ? (state.status === "deck_exhausted" ? "Mazo agotado" : "Partida finalizada")
      : gameMode === "attempts" ? "Partida finalizada · sin ganador" : "Duelo finalizado";
  }
  renderMatch(state);
  waitingView.hidden = true;
  closingView.hidden = true;
  gameView.hidden = false;
  gameView.classList.add("is-ending");

  fadeTimer = window.setTimeout(() => {
    gameView.hidden = true;
    closingView.hidden = false;
    if (showFinalScore) closingView.classList.add("is-final-score");
    else requestAnimationFrame(() => closingView.classList.add("is-rising"));
    const finishToWaiting = () => {
      closingView.hidden = true;
      closingView.classList.remove("is-rising", "is-final-score", "is-final-score-rising");
      waitingView.hidden = false;
      finishComplete = true;
    };
    if (showFinalScore) {
      returnToWaitingTimer = window.setTimeout(() => {
        closingView.classList.add("is-final-score-rising");
        returnToWaitingTimer = window.setTimeout(finishToWaiting, 2_400);
      }, 3_000);
    } else {
      returnToWaitingTimer = window.setTimeout(finishToWaiting, 2_400);
    }
  }, 350);
}

function renderGame(state) {
  processAudioState(state);
  processCountdownSound(state);
  renderCountdown(state);
  if (state.status === "countdown") {
    stopFinishTransition();
    renderedVersion = state.version;
    renderedStatus = state.status;
    waitingView.hidden = Boolean(state.countdownValue);
    modePreviewView.hidden = true;
    dlePublicView.hidden = true;
    gameView.hidden = true;
    if (audioActivated) hideAudioEnableButton();
    return;
  }
  if (state.status === "waiting") {
    stopFinishTransition();
    renderedVersion = state.version;
    renderedStatus = state.status;
    gameView.hidden = true;
    dlePublicView.hidden = true;
    if (state.selectedGameMode) renderModePreview(state);
    else {
      modePreviewView.hidden = true;
      waitingCopy.textContent = "El anfitrión está preparando la partida.";
      waitingView.hidden = false;
    }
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

function renderArenaParticipants(target, state) {
  target.replaceChildren();
  const correct = new Set(state.results?.correct || []);
  for (const player of state.players || []) {
    const row = document.createElement("article");
    const isCorrect = correct.has(player.id);
    row.className = `arena-public-player ${isCorrect ? "is-correct" : "is-wrong"}`;
    const name = document.createElement("strong");
    name.className = "arena-public-player-name";
    name.textContent = player.name;
    row.append(name);
    target.append(row);
  }
}

function renderArenaFinale(state) {
  arenaPublicLobby.hidden = true;
  arenaPublicRound.hidden = true;
  arenaPublicFinale.hidden = false;
  arenaPublicCounters.hidden = true;
  arenaPublicWinner.textContent = state.winner ? `¡${state.winner} ganó!` : "Resultado final";
  const showPoints = state.mode === "points";
  arenaPublicScoreHeading.hidden = !showPoints;
  const rankedPlayers = [...(state.players || [])].sort((first, second) => {
    if (showPoints) return Number(second.score || 0) - Number(first.score || 0);
    return Number(second.active) - Number(first.active);
  });
  arenaPublicRankings.replaceChildren();
  for (const [index, player] of rankedPlayers.entries()) {
    const row = document.createElement("tr");
    if (index === 0) row.classList.add("is-first-place");
    const place = document.createElement("td");
    place.className = "arena-public-place";
    place.textContent = `${index + 1}.º`;
    const name = document.createElement("td");
    name.className = "arena-public-rank-name";
    name.textContent = player.name;
    row.append(place, name);
    if (showPoints) {
      const score = document.createElement("td");
      score.className = "arena-public-rank-score";
      score.textContent = `${Number(player.score || 0).toLocaleString("es")} pts`;
      row.append(score);
    }
    arenaPublicRankings.append(row);
  }
}

function renderArenaPublic(state) {
  currentPublicArenaState = state;
  document.body.classList.add("is-arena-public");
  arenaPublicView.hidden = false;
  waitingView.hidden = true;
  gameView.hidden = true;
  closingView.hidden = true;
  countdownOverlay.hidden = true;
  if (state.status === "lobby") {
    if (arenaFinaleTimer) window.clearTimeout(arenaFinaleTimer);
    arenaFinaleTimer = null;
    arenaFinaleKey = null;
    arenaShowFinale = false;
    arenaPublicCounters.hidden = true;
    arenaPublicLobby.hidden = false;
    arenaPublicRound.hidden = true;
    arenaPublicFinale.hidden = true;
    arenaPublicCode.textContent = state.code;
    arenaPublicCount.textContent = `${state.connectedCount} conectados`;
    const qrData = encodeURIComponent(state.inviteUrl);
    arenaPublicQr.src = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=6&data=${qrData}`;
    arenaRenderedVersion = state.version;
    arenaRenderedCode = state.code;
    return;
  }
  const finalKey = state.status === "finished" && state.revealed && state.results
    ? `${state.code}:${state.questionNumber}`
    : null;
  if (finalKey && arenaFinaleKey !== finalKey) {
    if (arenaFinaleTimer) window.clearTimeout(arenaFinaleTimer);
    arenaFinaleKey = finalKey;
    arenaShowFinale = false;
    arenaFinaleTimer = window.setTimeout(() => {
      arenaShowFinale = true;
      if (currentPublicArenaState?.code === state.code) renderArenaPublic(currentPublicArenaState);
    }, 3_500);
  } else if (!finalKey) {
    if (arenaFinaleTimer) window.clearTimeout(arenaFinaleTimer);
    arenaFinaleTimer = null;
    arenaFinaleKey = null;
    arenaShowFinale = false;
  }
  arenaPublicLobby.hidden = true;
  if (finalKey && arenaShowFinale) {
    renderArenaFinale(state);
    arenaRenderedVersion = state.version;
    arenaRenderedCode = state.code;
    return;
  }
  arenaPublicFinale.hidden = true;
  arenaPublicRound.hidden = false;
  const revealed = Boolean(state.revealed && state.results);
  arenaPublicCounters.hidden = state.status !== "playing";
  if (state.status === "playing") {
    arenaPublicRoundCounter.textContent = state.isTieBreakQuestion
      ? "DESEMPATE"
      : `${Math.min(state.questionNumber, state.questionCount)}/${state.questionCount}`;
    arenaPublicClock.textContent = String(state.secondsLeft);
  }
  arenaPublicQuestion.hidden = revealed;
  arenaPublicQuestion.textContent = state.prompt || "";
  arenaPublicAnswerHeading.hidden = !revealed;
  arenaPublicOptions.classList.toggle("is-revealed", revealed);
  arenaPublicOptions.replaceChildren();
  const optionColors = ["#5bd4ff", "#ffd35a", "#ff7fbd", "#78e5a2"];
  const indices = revealed ? [state.correctIndex] : (state.options || []).map((_, index) => index);
  for (const index of indices) {
    const option = document.createElement("article");
    option.className = `arena-public-option${revealed ? " is-correct" : ""}`;
    option.style.setProperty("--arena-option-color", revealed ? "#78e5a2" : optionColors[index]);
    const letter = document.createElement("span");
    letter.className = "arena-public-option-letter";
    letter.textContent = String.fromCharCode(65 + index);
    const text = document.createElement("strong");
    text.textContent = state.options[index];
    option.append(letter, text);
    arenaPublicOptions.append(option);
  }
  arenaPublicRoundPlayers.hidden = !revealed;
  if (revealed) renderArenaParticipants(arenaPublicRoundPlayers, state);
  arenaRenderedVersion = state.version;
  arenaRenderedCode = state.code;
}

function leaveArenaPublic() {
  arenaPublicView.hidden = true;
  document.body.classList.remove("is-arena-public");
  if (arenaFinaleTimer) window.clearTimeout(arenaFinaleTimer);
  arenaFinaleTimer = null;
  arenaFinaleKey = null;
  arenaShowFinale = false;
  currentPublicArenaState = null;
  arenaRenderedVersion = -1;
  arenaRenderedCode = null;
}

async function syncScreen() {
  try {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo leer el estado");
    setConnection(true);
    const state = await response.json();
    if (state.selectedGameMode === "dle") {
      leaveArenaPublic();
      if (state.dle) renderDlePublic(state.dle);
      else renderGame(state);
      return;
    }
    if (state.arena) {
      if (state.arena.code !== arenaRenderedCode || state.arena.version !== arenaRenderedVersion) renderArenaPublic(state.arena);
      return;
    }
    leaveArenaPublic();
    if (state.dle) {
      renderDlePublic(state.dle);
      return;
    }
    renderGame(state);
  } catch {
    setConnection(false);
  }
}

syncScreen();
window.setInterval(syncScreen, 100);
