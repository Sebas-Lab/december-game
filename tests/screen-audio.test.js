const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCREEN_SCRIPT = path.resolve(__dirname, "../public/screen.js");
const flush = () => new Promise((resolve) => setImmediate(resolve));

class FakeClassList {
  values = new Set();
  add(name) { this.values.add(name); }
  remove(name) { this.values.delete(name); }
  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.values.has(name) : Boolean(force);
    if (shouldAdd) this.values.add(name);
    else this.values.delete(name);
    return shouldAdd;
  }
  contains(name) { return this.values.has(name); }
}

class FakeElement {
  constructor() {
    this.hidden = false;
    this.textContent = "";
    this.classList = new FakeClassList();
    this.listeners = new Map();
    this.attributes = new Map();
    this.src = "";
  }
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(callback);
  }
  async dispatch(type) {
    for (const callback of this.listeners.get(type) || []) await callback({ target: this });
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? (name === "src" ? this.src : null); }
  querySelector(selector) { return this.childrenBySelector?.get(selector) || null; }
}

class FakeAudio {
  constructor(src) {
    this.src = src;
    this.currentSrc = src;
    this.currentTime = 0;
    this.duration = 180;
    this.readyState = 0;
    this.paused = true;
    this.loop = false;
    this.muted = false;
    this.playRequests = 0;
    this.playVolumes = [];
    this.pauseRequests = 0;
    this.events = new Map();
    this._volume = 1;
    this.volumeChanges = [];
  }
  get volume() { return this._volume; }
  set volume(value) {
    this.volumeChanges.push([this._volume, value]);
    this._volume = value;
  }
  addEventListener(type, callback) {
    if (!this.events.has(type)) this.events.set(type, []);
    this.events.get(type).push(callback);
  }
  play() {
    this.playRequests++;
    this.playVolumes.push(this.volume);
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.pauseRequests++;
    this.paused = true;
  }
}

function waitingState() {
  return {
    status: "waiting", phase: "waiting", version: 0, gameId: null,
    categoryId: null, players: [{ name: "", remainingSeconds: 15 }, { name: "", remainingSeconds: 15 }],
    activePlayerIndex: 0, durationSeconds: 15, cardType: null, image: null, prompt: null, revealedAnswer: null,
  };
}

async function createScreenHarness(initialState) {
  const elements = new Map();
  const documentListeners = new Map();
  const audio = [];
  const intervals = [];
  const timers = new Map();
  let timerId = 0;
  let state = structuredClone(initialState);
  const getElement = (selector) => {
    if (!elements.has(selector)) elements.set(selector, new FakeElement());
    return elements.get(selector);
  };
  const connection = getElement("#screen-connection");
  connection.childrenBySelector = new Map([
    [".status-dot", new FakeElement()],
    [".connection-text", new FakeElement()],
  ]);
  const document = {
    querySelector: getElement,
    addEventListener(type, callback) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(callback);
    },
  };
  const window = {
    addEventListener() {},
    setInterval(callback) { intervals.push(callback); return intervals.length; },
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  class HarnessAudio extends FakeAudio {
    constructor(src) { super(src); audio.push(this); }
  }
  const sessionValues = new Map();
  const sessionStorage = {
    getItem(key) { return sessionValues.get(key) ?? null; },
    setItem(key, value) { sessionValues.set(key, String(value)); },
  };
  const context = vm.createContext({
    document,
    window,
    Audio: HarnessAudio,
    sessionStorage,
    fetch: async () => ({ ok: true, json: async () => structuredClone(state) }),
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    requestAnimationFrame: (callback) => callback(),
    console,
    Date,
    JSON,
    Number,
    Math,
    String,
    Boolean,
  });
  vm.runInContext(fs.readFileSync(SCREEN_SCRIPT, "utf8"), context, { filename: SCREEN_SCRIPT });
  await flush();
  await flush();
  return {
    audio,
    elements,
    timers,
    async pointerDown() {
      for (const callback of documentListeners.get("pointerdown") || []) await callback({});
      await flush();
    },
    async poll(nextState = state) {
      state = structuredClone(nextState);
      await intervals[0]();
      await flush();
    },
    setState(nextState) { state = structuredClone(nextState); },
  };
}

test("el gesto de pantalla desbloquea audio en silencio, sin un control visible", async () => {
  const screen = await createScreenHarness(waitingState());
  assert.equal(screen.elements.has("#enable-audio"), false, "la pantalla ya no crea un botón ni icono de música");
  await screen.pointerDown();
  const music = screen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
  const correct = screen.audio.find((audio) => audio.src.endsWith("correct_answer.mp3"));
  const wrong = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  const ending = screen.audio.find((audio) => audio.src.endsWith("end_round.mp3"));
  assert.deepEqual([music.playVolumes[0], correct.playVolumes[0], wrong.playVolumes[0], ending.playVolumes[0]], [0, 0, 0, 0]);
  assert.equal(correct.paused, true);
  assert.equal(wrong.paused, true);
  assert.equal(ending.paused, true);

  const playing = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "gesture-game",
    categoryId: "personajes-marvel", mode: "test", players: [{ name: "Ada", remainingSeconds: 45 }, { name: "Rui", remainingSeconds: 45 }],
    durationSeconds: 45, cardType: "image", image: { src: "/media/asset-001.jpg", alt: "Tarjeta" },
  };
  await screen.poll(playing);
  assert.equal(music.playRequests, 1, "la música ya desbloqueada comienza al iniciar el duelo sin otro play duplicado");
  assert.equal(music.volume, 0.18);
});

test("la pantalla pública no repite los efectos al sondear o recargar y detiene la música al finalizar", async () => {
  const initial = waitingState();
  const screen = await createScreenHarness(initial);
  const playing = {
    ...initial,
    status: "playing", phase: "turn", version: 1, gameId: "game-a",
    categoryId: "personajes-marvel", category: "Personajes de Marvel", mode: "test",
    players: [{ name: "Ada", remainingSeconds: 5 }, { name: "Rui", remainingSeconds: 5 }],
    durationSeconds: 5, activePlayerIndex: 0, cardType: "image",
    image: { src: "/media/asset-001.jpg", alt: "Tarjeta" }, revealedAnswer: null,
  };
  await screen.poll(playing);
  const music = screen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
  const correct = screen.audio.find((audio) => audio.src.endsWith("correct_answer.mp3"));
  const wrong = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  const ending = screen.audio.find((audio) => audio.src.endsWith("end_round.mp3"));
  assert.equal(music.playRequests, 1, "la música empieza una sola vez al iniciar");

  await screen.poll(playing);
  const failed = { ...playing, version: 2, phase: "revealing", revealOutcome: "pass", revealedAnswer: "Hawkeye" };
  await screen.poll(failed);
  assert.equal(music.playRequests, 1, "el fallo no reinicia la música");
  assert.equal(wrong.playRequests, 1, "Pasar reproduce el sonido de fallo una sola vez");
  assert.equal(correct.playRequests, 0, "Pasar no reproduce el efecto de acierto");
  assert.equal(ending.playRequests, 0, "Pasar no reproduce el sonido final");
  assert.equal(screen.elements.get("#revealed-answer").textContent, "Hawkeye", "la respuesta fallada aparece en pantalla");
  assert.equal(screen.elements.get(".answer-zone").classList.contains("is-failed"), true, "el fallo recibe tratamiento visual propio");
  await screen.poll(failed);
  assert.equal(wrong.playRequests, 1, "el sondeo repetido no duplica el sonido de fallo");

  const passed = { ...failed, version: 3, phase: "turn", revealOutcome: null, revealedAnswer: null, image: { src: "/media/asset-002.jpg", alt: "Otra tarjeta" } };
  await screen.poll(passed);
  assert.equal(music.playRequests, 1, "avanzar tras el fallo no reinicia la música");
  assert.equal(wrong.playRequests, 1);

  const revealing = { ...passed, version: 4, phase: "revealing", revealOutcome: "correct", revealedAnswer: "Acierto" };
  await screen.poll(revealing);
  assert.equal(correct.playRequests, 1, "Correcto reproduce una vez el efecto de acierto");
  await screen.poll(revealing);
  assert.equal(correct.playRequests, 1, "consultar repetidamente el mismo acierto no lo duplica");

  const reloadedScreen = await createScreenHarness(revealing);
  const reloadedMusic = reloadedScreen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
  const reloadedCorrect = reloadedScreen.audio.find((audio) => audio.src.endsWith("correct_answer.mp3"));
  const reloadedWrong = reloadedScreen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  assert.equal(reloadedMusic.playRequests, 1, "al recargar se reanuda una instancia de música");
  assert.equal(reloadedCorrect.playRequests, 0, "la recarga no repite el acierto anterior");
  assert.equal(reloadedWrong.playRequests, 0, "la recarga no repite el fallo anterior");
  await reloadedScreen.poll(revealing);
  assert.equal(reloadedCorrect.playRequests, 0);

  const finished = { ...revealing, version: 5, status: "finished", phase: "finished", revealedAnswer: null, revealOutcome: null };
  await screen.poll(finished);
  assert.equal(ending.playRequests, 1, "el final reproduce end_round una sola vez");
  assert.equal(music.paused, true, "el final detiene duel_song");
  await screen.poll(finished);
  assert.equal(ending.playRequests, 1, "el estado final repetido no dispara otra vez el sonido");
});
