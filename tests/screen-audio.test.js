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
  remove(...names) { for (const name of names) this.values.delete(name); }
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
    this.children = [];
    this.dataset = {};
    this.src = "";
    this.style = { setProperty() {} };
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
  replaceChildren(...children) { this.children = children; this.textContent = children.map((child) => child.textContent || "").join(""); }
  append(...children) { this.children.push(...children); this.textContent += children.map((child) => child.textContent || "").join(""); }
  querySelector(selector) { return this.childrenBySelector?.get(selector) || null; }
}

class FakeAudioParam {
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
}

class FakeAudioNode {
  constructor() { this.frequency = new FakeAudioParam(); this.gain = new FakeAudioParam(); }
  connect() {}
  start() {}
  stop() {}
}

class FakeAudioContext {
  constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; this.oscillators = 0; FakeAudioContext.instances.push(this); }
  createOscillator() { this.oscillators += 1; return new FakeAudioNode(); }
  createGain() { return new FakeAudioNode(); }
  resume() { this.state = "running"; return Promise.resolve(); }
}
FakeAudioContext.instances = [];

class FakeAudio {
  constructor(src) {
    this.src = src;
    this.currentSrc = src;
    this.currentTime = 0;
    this.duration = 180;
    this.readyState = 0;
    this.paused = true;
    this.loop = false;
    this.ended = false;
    this.error = null;
    this.muted = false;
    this.playRequests = 0;
    this.rejectNextPlay = false;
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
  emit(type) {
    if (type === "ended") { this.paused = true; this.ended = true; }
    if (type === "error") this.error = { code: 4 };
    for (const callback of this.events.get(type) || []) callback({ target: this });
  }
  play() {
    this.playRequests++;
    this.ended = false;
    this.error = null;
    this.playVolumes.push(this.volume);
    if (this.rejectNextPlay) {
      this.rejectNextPlay = false;
      return Promise.reject(new Error("Autoplay bloqueado"));
    }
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
  FakeAudioContext.instances = [];
  const elements = new Map();
  const documentListeners = new Map();
  const audio = [];
  const fetchRequests = [];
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
    body: getElement("body"),
    querySelector: getElement,
    createElement() { return new FakeElement(); },
    createTextNode(text) { const node = new FakeElement(); node.textContent = String(text); return node; },
    addEventListener(type, callback) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(callback);
    },
  };
  const window = {
    AudioContext: FakeAudioContext,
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
    AudioContext: FakeAudioContext,
    fetch: async (url, options = {}) => {
      fetchRequests.push({ url, options });
      return { ok: true, json: async () => structuredClone(state) };
    },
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
    fetchRequests,
    elements,
    get countdownOscillators() { return FakeAudioContext.instances.at(-1)?.oscillators || 0; },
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
    async runTimers(delay) {
      const due = [...timers.entries()].filter(([, timer]) => timer.delay === delay);
      for (const [id, timer] of due) {
        timers.delete(id);
        await timer.callback();
      }
      await flush();
      await flush();
      return due.length;
    },
    setState(nextState) { state = structuredClone(nextState); },
  };
}

test("la pantalla conserva la espera vacía y presenta cada modo con una composición distinta antes de iniciar", async () => {
  const html = fs.readFileSync(path.resolve(__dirname, "../public/screen.html"), "utf8");
  assert.match(html, /Esperando la <span class="waiting-title-emphasis">partida<\/span>/);
  assert.match(html, /id="arena-public-qr"/);
  const screen = await createScreenHarness(waitingState());
  assert.equal(screen.elements.get("#waiting-view").hidden, false);
  assert.equal(screen.elements.get("#mode-preview-view").hidden, true, "sin modo se conserva la pantalla original");
  const previews = new Map([
    ["duel", ["1 vs 1", "#mode-preview-duel"]],
    ["free-for-all", ["Batalla por equipos", "#mode-preview-teams"]],
    ["attempts", ["Por intentos", "#mode-preview-attempts"]],
    ["arena", ["December Arena", "#mode-preview-arena"]],
    ["dle", ["DLE", "#mode-preview-dle"]],
  ]);
  let previewVersion = 0;
  for (const [gameMode, [title, layout]] of previews) {
    await screen.poll({ ...waitingState(), version: ++previewVersion, selectedGameMode: gameMode, setupPreview: { players: ["Ada", "Rui"], maxAttempts: 3, pointsToWin: 9 } });
    assert.equal(screen.elements.get("#mode-preview-view").hidden, false);
    assert.equal(screen.elements.get("#waiting-view").hidden, true);
    assert.equal(screen.elements.get("#mode-preview-title").textContent, title);
    assert.equal(screen.elements.get(layout).hidden, false, `${gameMode} muestra su composición propia`);
    if (gameMode === "attempts") assert.equal(screen.elements.get("#preview-points-to-win").textContent, "9");
  }
  const labels = new Map([["duel", "1 vs 1"], ["free-for-all", "Batalla por equipos"], ["attempts", "Por intentos"]]);
  let version = 0;
  for (const [gameMode, label] of labels) {
    await screen.poll({
      ...waitingState(), status: "playing", phase: "turn", version: ++version, gameId: `mode-${gameMode}`,
      gameMode, categoryId: "personajes-marvel", players: gameMode === "free-for-all" ? [] : [{ name: "Ada", remainingSeconds: 45 }, { name: "Rui", remainingSeconds: 45 }],
      maxAttempts: 2, pointsToWin: 7, cardType: "text", prompt: "Pregunta",
    });
    assert.equal(screen.elements.get("#game-mode-badge").textContent, label);
    assert.equal(screen.elements.get("#game-mode-badge").hidden, false);
  }
});

test("la pantalla pública muestra el feedback DLE y revela la respuesta solo al terminar", async () => {
  const dle = {
    gameId: "loldle", gameName: "LoLdle", feedbackMode: "compare", status: "playing", version: 1,
    fields: [{ id: "region", label: "REGIÓN", kind: "text" }], guessCount: 1, revealedClues: [], answer: null,
    guesses: [{ number: 1, name: "Garen", correct: false, feedback: [{ fieldId: "region", label: "REGIÓN", result: "wrong", mark: "×", value: "Demacia" }] }],
  };
  const screen = await createScreenHarness({ ...waitingState(), selectedGameMode: "dle", dle });
  assert.equal(screen.elements.get("#dle-public-view").hidden, false);
  assert.equal(screen.elements.get("#dle-screen-game-name").textContent, "LoLdle");
  assert.equal(screen.elements.get("#dle-screen-answer").textContent, "");
  assert.equal(screen.elements.get("#dle-screen-feedback").children.length, 1);
  const page = fs.readFileSync(path.resolve(__dirname, "../public/dle.html"), "utf8");
  assert.doesNotMatch(page, /join-room-form|qrserver|dle-join/);
  await screen.poll({ ...waitingState(), selectedGameMode: "dle", dle: { ...dle, version: 2, status: "finished", answer: "Ahri" } });
  assert.equal(screen.elements.get("#dle-screen-solution").hidden, false);
  assert.equal(screen.elements.get("#dle-screen-answer").textContent, "Ahri");
});

test("el gesto de pantalla desbloquea audio en silencio, sin un control visible", async () => {
  const screen = await createScreenHarness(waitingState());
  assert.equal(screen.elements.has("#enable-audio"), true, "la pantalla ofrece control de sonido durante el conteo");
  assert.equal(screen.elements.get("#enable-audio").hidden, true, "la ayuda solo aparece si hace falta habilitar audio");
  await screen.pointerDown();
  const music = screen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
  const correct = screen.audio.filter((audio) => audio.src.endsWith("correct_answer.mp3")).at(0);
  const clip = screen.audio[4];
  const wrong = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  const ending = screen.audio.find((audio) => audio.src.endsWith("end_round.mp3"));
  assert.deepEqual([music.playVolumes[0], correct.playVolumes[0], clip.playVolumes[0], wrong.playVolumes[0], ending.playVolumes[0]], [0, 0, 0, 0, 0]);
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

test("la pantalla muestra la pista pública en tarjetas de imagen sin recibir la respuesta privada", async () => {
  const screen = await createScreenHarness(waitingState());
  const playing = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "pokemon-experto-game",
    categoryId: "pokemon-experto", category: "Pokémon Experto", mode: "normal",
    players: [{ name: "Ada", remainingSeconds: 40 }, { name: "Rui", remainingSeconds: 40 }],
    cardType: "image", image: { src: "/media/pokemon-experto/asset-001.png", alt: "Imagen de un Pokémon" },
    prompt: "Indica el método y la condición de evolución, y todos los tipos del Pokémon mostrado.", revealedAnswer: null,
  };
  await screen.poll(playing);
  assert.equal(screen.elements.get("#round-image").hidden, false);
  assert.equal(screen.elements.get("#text-prompt").hidden, false);
  assert.equal(screen.elements.get("#text-prompt").textContent, playing.prompt);
  assert.equal(screen.elements.get("#revealed-answer").textContent, " ");
  assert.equal(Object.hasOwn(playing, "correctAnswer"), false);
  assert.equal(Object.hasOwn(playing, "answer"), false);
});

test("la pantalla marca las imágenes listas solo para la secuencia vigente", async () => {
  const screen = await createScreenHarness(waitingState());
  const first = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "image-load-game",
    gameMode: "duel", mode: "duel", categoryId: "pokemon-experto",
    players: [{ name: "Ada", remainingSeconds: 30 }, { name: "Rui", remainingSeconds: 30 }],
    cardType: "image", imageSequence: 1, imageLoadStatus: "pending",
    image: { src: "/media/pokemon-experto/asset-001.jpg", alt: "Pokémon" },
  };
  await screen.poll(first);
  const image = screen.elements.get("#round-image");
  const firstSrc = image.getAttribute("src");
  assert.match(firstSrc, /dg-image-seq=1/);
  await image.dispatch("load");
  await flush();
  let events = screen.fetchRequests.filter((request) => request.url === "/api/image-display").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events.map((event) => [event.sequence, event.event]), [[1, "loaded"]]);

  const next = {
    ...first, version: 2, imageSequence: 2, imageLoadStatus: "pending",
    image: { src: "/media/pokemon-experto/asset-002.jpg", alt: "Otro Pokémon" },
  };
  await screen.poll(next);
  image.currentSrc = firstSrc;
  await image.dispatch("load");
  await flush();
  events = screen.fetchRequests.filter((request) => request.url === "/api/image-display").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events.map((event) => event.sequence), [1], "un load atrasado de otra tarjeta se ignora");

  image.currentSrc = image.getAttribute("src");
  await image.dispatch("load");
  await flush();
  events = screen.fetchRequests.filter((request) => request.url === "/api/image-display").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events.map((event) => [event.sequence, event.event]), [[1, "loaded"], [2, "loaded"]]);
});

test("Himnos conserva los saltos de línea y añade la guía final para responder", async () => {
  const screen = await createScreenHarness(waitingState());
  const prompt = "Conserva de Cristo la antorcha de luz,\nY sigue alumbrando con fe y con tesón;\n________________________\n________________________";
  await screen.poll({
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "hymn-lines",
    gameMode: "duel", mode: "duel", categoryId: "himnos-coros-estrofa",
    players: [{ name: "Ada", remainingSeconds: 30 }, { name: "Rui", remainingSeconds: 30 }],
    cardType: "text", prompt,
  });
  const text = screen.elements.get("#text-prompt");
  assert.equal(text.textContent, `${prompt}\n_______?`);
  assert.equal(text.classList.contains("is-hymn-prompt"), true);
  assert.match(fs.readFileSync(path.resolve(__dirname, "../public/styles.css"), "utf8"), /\.text-prompt\.is-hymn-prompt \{ white-space: pre-line; \}/);
});

test("Todos contra todos reproduce una sola vez cada secuencia, detiene el clip previo y oculta la respuesta hasta revelarla", async () => {
  const screen = await createScreenHarness(waitingState());
  const first = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "audio-game",
    categoryId: "letra-de-canciones", mode: "free-for-all", players: [], durationSeconds: 0,
    cardType: "audio", audioUrl: "/audio/letra-de-canciones/track-001.mp3", audioPlaySequence: 1,
    revealedAnswer: null,
  };
  await screen.poll(first);
  const clip = screen.audio[4];
  assert.equal(clip.playRequests, 0, "el audio deja un breve espacio después del arranque de la partida");
  assert.equal(await screen.runTimers(350), 1);
  assert.equal(clip.playRequests, 1);
  assert.equal(clip.src, first.audioUrl);
  assert.equal(screen.elements.get("#audio-stage").hidden, false);
  assert.equal(screen.elements.get("#audio-stage-label").hidden, false, "la pantalla pública mantiene un mensaje neutro mientras suena el clip");
  assert.equal(screen.elements.get("#audio-stage-answer").hidden, true);
  assert.equal(screen.elements.get(".scoreboard").hidden, true, "no se muestra marcador ni reloj");
  assert.equal(screen.elements.get("#revealed-answer").textContent, " ");
  assert.equal(Object.hasOwn(first, "title"), false);
  assert.equal(Object.hasOwn(first, "artist"), false);
  await screen.poll(first);
  await screen.poll(first);
  assert.equal(clip.playRequests, 1, "el sondeo del mismo audio no vuelve a iniciarlo");

  const repeated = { ...first, version: 2, audioPlaySequence: 2 };
  await screen.poll(repeated);
  assert.equal(clip.playRequests, 2, "el anfitrión puede pedir una repetición explícita");
  assert.equal(clip.src, first.audioUrl);
  await flush();
  await flush();
  const playbackEvents = () => screen.fetchRequests.filter((request) => request.url === "/api/audio-playback").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(playbackEvents().map((event) => [event.event, event.sequence]), [["started", 1], ["started", 2]]);
  await screen.poll(repeated);
  assert.equal(playbackEvents().length, 2, "el sondeo no duplica el aviso de inicio de audio");
  clip.emit("ended");
  await flush();
  assert.deepEqual(playbackEvents().map((event) => event.event), ["started", "started", "ended"]);
  const revealing = { ...repeated, version: 3, phase: "revealing", revealedAnswer: "A dónde vamos a parar — Marco Antonio Solís", revealOutcome: "correct" };
  await screen.poll(revealing);
  assert.equal(clip.paused, true, "se detiene el clip durante la revelación");
  assert.equal(screen.elements.get("#audio-stage-answer").hidden, false);
  assert.equal(screen.elements.get("#audio-stage-answer").textContent, revealing.revealedAnswer);
  assert.equal(screen.elements.get("#audio-stage-label").hidden, true);

  const next = { ...first, version: 4, audioPlaySequence: 3, audioUrl: "/audio/letra-de-canciones/track-002.mp3" };
  await screen.poll(next);
  assert.equal(clip.playRequests, 2, "un clip nuevo espera el intervalo de transición");
  assert.equal(await screen.runTimers(350), 1);
  assert.equal(clip.playRequests, 3, "el clip nuevo empieza después de 350 ms");
  assert.equal(clip.src, next.audioUrl);
  assert.equal(screen.elements.get("#audio-stage-answer").hidden, true, "la respuesta desaparece al cambiar tarjeta");
});

test("operaciones, palabras incompletas y dichos se completan en la pista y usan color según el resultado", async () => {
  const examples = [
    ["operaciones-matematicas", "5 × 5 = ?", "25", "5 × 5 = 25"],
    ["palabras-incompletas", "C_sa", "Casa", "Casa"],
    ["refranes-dichos-incompletos", "A caballo regalado…", "No se le mira el diente", "A caballo regalado no se le mira el diente."],
  ];
  for (const [categoryId, prompt, answer, completed] of examples) {
    const screen = await createScreenHarness(waitingState());
    const playing = {
      ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: `inline-${categoryId}`,
      gameMode: "free-for-all", mode: "free-for-all", categoryId, players: [], durationSeconds: 0,
      cardType: "text", prompt, revealedAnswer: null,
    };
    await screen.poll(playing);
    assert.equal(screen.elements.get("#text-prompt").textContent, prompt, `${categoryId}: pista inicial`);
    const correct = { ...playing, version: 2, phase: "revealing", revealOutcome: "correct", revealedAnswer: answer };
    await screen.poll(correct);
    assert.equal(screen.elements.get("#text-prompt").textContent, completed, `${categoryId}: respuesta correcta en la pista`);
    const promptElement = screen.elements.get("#text-prompt");
    if (categoryId === "operaciones-matematicas") {
      assert.equal(promptElement.children.length, 1, "la operación y el resultado se mantienen en un solo elemento de layout");
      assert.equal(promptElement.children[0].children[0].textContent, "5 × 5 = ");
      assert.equal(promptElement.children[0].children[1].textContent, "25");
      assert.equal(promptElement.children[0].children[1].classList.contains("is-correct"), true);
      assert.equal(promptElement.classList.contains("is-answer"), false, "solo el resultado toma el color de acierto");
    } else {
      assert.equal(promptElement.classList.contains("is-answer"), true);
      assert.equal(promptElement.classList.contains("is-failed-answer"), false);
    }
    assert.equal(screen.elements.get("#public-reveal").hidden, true, `${categoryId}: no usa popup`);

    const failed = { ...playing, version: 3, phase: "revealing", revealOutcome: "pass", revealedAnswer: answer };
    await screen.poll(failed);
    assert.equal(promptElement.textContent, completed, `${categoryId}: respuesta al pasar en la misma pista`);
    if (categoryId === "operaciones-matematicas") {
      assert.equal(promptElement.children[0].children[1].classList.contains("is-failed"), true, `${categoryId}: resultado rojo si pasa`);
      assert.equal(promptElement.classList.contains("is-failed-answer"), false, "solo el resultado toma el color de fallo");
    } else assert.equal(promptElement.classList.contains("is-failed-answer"), true, `${categoryId}: marca el fallo en rojo`);
  }

  const duelScreen = await createScreenHarness(waitingState());
  const duel = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "inline-math-duel",
    gameMode: "duel", mode: "duel", categoryId: "operaciones-matematicas",
    players: [{ name: "Ada", remainingSeconds: 30 }, { name: "Rui", remainingSeconds: 30 }],
    cardType: "text", prompt: "5 × 5 = ?", revealedAnswer: null,
  };
  await duelScreen.poll(duel);
  await duelScreen.poll({ ...duel, version: 2, phase: "revealing", revealOutcome: "correct", revealedAnswer: "25" });
  assert.equal(duelScreen.elements.get(".answer-zone").hidden, false, "la respuesta central vacía conserva la columna del marcador durante la revelación");
});

test("Todos contra todos oculta el marcador y revela también respuestas de texto e imagen", async () => {
  const screen = await createScreenHarness(waitingState());
  const first = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "ffa-public-game",
    gameMode: "free-for-all", mode: "free-for-all", categoryId: "himnos-coros-estrofa",
    players: [], durationSeconds: 0, cardType: "text", prompt: "Canta al Señor…\n________________________\n________________________\n_______?", revealedAnswer: null,
  };
  await screen.poll(first);
  assert.equal(screen.elements.get(".scoreboard").hidden, true, "la presentación no muestra jugadores ni reloj");
  assert.equal(screen.elements.get("#text-prompt").textContent, first.prompt, "no duplica la pregunta final guardada en la tarjeta");
  assert.equal(screen.elements.get("#public-reveal").hidden, true);

  const revealing = { ...first, version: 2, phase: "revealing", revealOutcome: "correct", revealedAnswer: "Cantad un cántico nuevo" };
  await screen.poll(revealing);
  assert.equal(screen.elements.get("#text-prompt").textContent, `Canta al Señor…\n${revealing.revealedAnswer}`, "la respuesta reemplaza los espacios en la pista");
  assert.equal(screen.elements.get("#public-reveal").hidden, true, "himnos no usa el popup de respuesta");

  const passed = { ...first, version: 3, phase: "revealing", revealOutcome: "pass", revealedAnswer: "Otra estrofa" };
  await screen.poll(passed);
  assert.equal(screen.elements.get("#text-prompt").textContent, `Canta al Señor…\n${passed.revealedAnswer}`, "Pasar también completa los espacios");
  assert.equal(screen.elements.get("#public-reveal").hidden, true);

  const imageCard = {
    ...first, version: 4, cardType: "image", prompt: null,
    image: { src: "/media/personajes-marvel/asset-001.jpg", alt: "Tarjeta" },
  };
  await screen.poll(imageCard);
  assert.equal(screen.elements.get("#round-image").hidden, false);
  assert.equal(screen.elements.get("#public-reveal").hidden, true);
  const imageReveal = { ...imageCard, version: 5, phase: "revealing", revealedAnswer: "La respuesta" };
  await screen.poll(imageReveal);
  assert.equal(screen.elements.get("#round-image").hidden, false, "la imagen sigue siendo el contenido protagonista");
  assert.equal(screen.elements.get("#public-reveal-text").textContent, "La respuesta");
});

test("Por intentos muestra puntos e intentos públicos y anima una sola vez el círculo perdido", async () => {
  const screen = await createScreenHarness(waitingState());
  const first = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "attempts-public-game",
    gameMode: "attempts", mode: "attempts", categoryId: "personajes-marvel", category: "Personajes de Marvel",
    players: [
      { name: "Sebas", remainingSeconds: null, score: 4, attemptsRemaining: 3 },
      { name: "Josué", remainingSeconds: null, score: 5, attemptsRemaining: 3 },
    ],
    activePlayerIndex: 0, durationSeconds: 0, maxAttempts: 3, pointsToWin: 7,
    cardType: "image", image: { src: "/media/personajes-marvel/asset-001.jpg", alt: "Tarjeta" },
    revealedAnswer: null,
  };
  await screen.poll(first);
  const music = screen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
  const correctSound = screen.audio.find((audio) => audio.src.endsWith("correct_answer.mp3"));
  const wrongSound = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  assert.equal(music.playRequests, 1, "Por intentos también arranca la música de partida");
  assert.equal(screen.elements.get(".scoreboard").hidden, false);
  assert.equal(screen.elements.get("#player-one-card .timer").hidden, true);
  assert.equal(screen.elements.get("#player-two-card .timer").hidden, true);
  assert.equal(screen.elements.get("#player-one-score").textContent, "4");
  assert.equal(screen.elements.get("#player-two-score").textContent, "5");
  assert.equal(screen.elements.get("#attempts-goal-value").textContent, "7");
  assert.equal(screen.elements.get("#player-one-lives").textContent, "●●●");
  assert.equal(screen.elements.get("#player-two-lives").textContent, "●●●");
  assert.equal(screen.elements.get("#player-one-turn").hidden, false);
  assert.equal(screen.elements.get("#player-two-turn").hidden, true);

  const miss = {
    ...first, version: 2,
    players: [{ ...first.players[0], attemptsRemaining: 2 }, first.players[1]],
  };
  await screen.poll(miss);
  assert.equal(wrongSound.playRequests, 1, "cada intento fallido reproduce el efecto de error");
  const lostCircle = screen.elements.get("#player-one-lives").children[2];
  assert.equal(screen.elements.get("#player-one-lives").textContent, "●●○");
  assert.equal(lostCircle.classList.contains("is-breaking"), true, "solo se anima el círculo que se consumió");
  await screen.poll(miss);
  assert.equal(screen.elements.get("#player-one-lives").children[2], lostCircle, "un sondeo repetido no recrea ni repite la animación");
  const reloadedScreen = await createScreenHarness(miss);
  assert.ok(reloadedScreen.elements.get("#player-one-lives").children.every((marker) => !marker.classList.contains("is-breaking")), "recargar recupera los intentos sin animar una pérdida antigua");

  const turnChanged = {
    ...miss, version: 3, activePlayerIndex: 1,
    image: { src: "/media/personajes-marvel/asset-002.jpg", alt: "Otra tarjeta" },
    players: [
      { ...miss.players[0], attemptsRemaining: 0 },
      { ...miss.players[1], attemptsRemaining: 3 },
    ],
  };
  await screen.poll(turnChanged);
  assert.equal(screen.elements.get("#player-one-lives").textContent, "○○○");
  assert.equal(screen.elements.get("#player-two-lives").textContent, "●●●");
  assert.equal(screen.elements.get("#player-one-turn").hidden, true);
  assert.equal(screen.elements.get("#player-two-turn").hidden, false);

  const revealing = {
    ...turnChanged, version: 4, phase: "revealing", revealedAnswer: "Respuesta",
    players: [turnChanged.players[0], { ...turnChanged.players[1], score: 6 }],
  };
  await screen.poll(revealing);
  assert.equal(correctSound.playRequests, 1, "una respuesta correcta reproduce su efecto");
  assert.equal(screen.elements.get("#revealed-answer").textContent, "Respuesta");
  assert.equal(screen.elements.get("#player-two-score").textContent, "6");

  const finished = {
    ...revealing, version: 5, status: "finished", phase: "finished", winner: "Josué",
    revealedAnswer: null, cardType: null, image: null,
    players: [turnChanged.players[0], { ...turnChanged.players[1], score: 7 }],
  };
  await screen.poll(finished);
  assert.equal(screen.elements.get("#closing-attempt-result").hidden, false);
  assert.equal(screen.elements.get("#closing-winner").textContent, "Josué");
  assert.equal(screen.elements.get("#closing-player-one-score").textContent, "4");
  assert.equal(screen.elements.get("#closing-player-two-score").textContent, "7");
  const fade = [...screen.timers.entries()].find(([, timer]) => timer.delay === 350);
  fade[1].callback();
  assert.equal(screen.elements.get("#closing-view").hidden, false);
  assert.equal(screen.elements.get("#closing-view").classList.contains("is-final-score"), true);
  const hold = [...screen.timers.values()].find((timer) => timer.delay === 3_000);
  assert.ok(hold, "la puntuación permanece visible tres segundos completos");
  hold.callback();
  assert.equal(screen.elements.get("#closing-view").classList.contains("is-final-score-rising"), true, "después empieza a irse hacia arriba, sin desaparecer de golpe");
  assert.ok([...screen.timers.values()].some((timer) => timer.delay === 2_400), "la animación de salida tiene tiempo para completarse");
  assert.equal(music.paused, true, "la música ambiente se detiene al finalizar");
});

test("el cierre público de Todos contra todos es neutral y no inventa un ganador", async () => {
  const screen = await createScreenHarness(waitingState());
  await screen.poll({
    ...waitingState(), status: "finished", phase: "finished", version: 3, gameId: "ffa-ended",
    gameMode: "free-for-all", mode: "free-for-all", categoryId: "personajes-marvel", winner: null, players: [],
  });
  assert.equal(screen.elements.get("#closing-message").textContent, "Partida finalizada");
  assert.equal(screen.elements.get("#closing-message").classList.contains("is-neutral-finish"), true);
  assert.equal(screen.elements.get("#closing-attempt-result").hidden, true);
});

test("un bloqueo de autoplay conserva pausado el 1v1 y permite habilitar audio desde la pantalla", async () => {
  const screen = await createScreenHarness(waitingState());
  const clip = screen.audio[4];
  clip.rejectNextPlay = true;
  const playing = {
    ...waitingState(), status: "playing", phase: "listening", version: 1, gameId: "duel-autoplay-game",
    gameMode: "duel", mode: "normal", categoryId: "letra-de-canciones",
    players: [{ name: "Ada", score: null, attemptsRemaining: null, remainingSeconds: 30 }, { name: "Rui", score: null, attemptsRemaining: null, remainingSeconds: 30 }],
    durationSeconds: 30, cardType: "audio", audioUrl: "/audio/letra-de-canciones/track-001.mp3",
    audioPlaySequence: 1, audioPlaybackStatus: "pending", revealedAnswer: null,
  };
  await screen.poll(playing);
  assert.equal(clip.playRequests, 0, "el primer clip espera el intervalo de arranque");
  await screen.runTimers(350);
  await flush();
  await flush();
  assert.equal(clip.playRequests, 1);
  assert.equal(screen.elements.get("#enable-audio-clip").hidden, false, "la pantalla ofrece el gesto de desbloqueo");
  let events = screen.fetchRequests.filter((request) => request.url === "/api/audio-playback").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events.map((event) => event.event), ["error"]);
  await screen.poll({ ...playing, version: 2, audioPlaybackStatus: "error" });
  assert.equal(screen.elements.get("#enable-audio-clip").hidden, false, "el sondeo del error conserva el botón para reintentar");

  await screen.pointerDown();
  await flush();
  await flush();
  assert.equal(clip.playRequests, 2, "el gesto reintenta el clip actual");
  assert.equal(clip.paused, false);
  assert.equal(screen.elements.get("#enable-audio-clip").hidden, true);
  events = screen.fetchRequests.filter((request) => request.url === "/api/audio-playback").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events.map((event) => event.event), ["error", "started"]);
});

test("Todos contra todos conserva el control para volver a habilitar un audio bloqueado", async () => {
  const screen = await createScreenHarness(waitingState());
  const clip = screen.audio[4];
  clip.rejectNextPlay = true;
  const playing = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "ffa-autoplay-game",
    gameMode: "free-for-all", mode: "free-for-all", categoryId: "sonidos-populares", players: [],
    durationSeconds: 0, cardType: "audio", audioUrl: "/audio/sonidos-populares/track-001.mp3",
    audioPlaySequence: 1, audioPlaybackStatus: "pending", revealedAnswer: null,
  };
  await screen.poll(playing);
  await screen.runTimers(350);
  await flush();
  await flush();
  assert.equal(clip.playRequests, 1);
  await screen.poll({ ...playing, version: 2, audioPlaybackStatus: "error" });
  assert.equal(screen.elements.get("#enable-audio-clip").hidden, false, "el botón no desaparece al sincronizar el error del servidor");
  await screen.pointerDown();
  await flush();
  await flush();
  assert.equal(clip.playRequests, 2);
  assert.equal(clip.paused, false);
  const events = screen.fetchRequests.filter((request) => request.url === "/api/audio-playback").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events.map((event) => event.event), ["error", "started"]);
});

test("Por intentos reproduce automáticamente audio y sincroniza los eventos de inicio y fin", async () => {
  const screen = await createScreenHarness(waitingState());
  const playing = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "attempts-audio-game",
    gameMode: "attempts", mode: "attempts", categoryId: "sonidos-populares", players: [
      { name: "Ada", score: 0, attemptsRemaining: 2, remainingSeconds: null },
      { name: "Rui", score: 0, attemptsRemaining: 2, remainingSeconds: null },
    ],
    durationSeconds: 0, maxAttempts: 2, pointsToWin: 7, cardType: "audio",
    audioUrl: "/audio/sonidos-populares/track-001.mp3", audioPlaySequence: 1, revealedAnswer: null,
  };
  await screen.poll(playing);
  const clip = screen.audio[4];
  assert.equal(clip.playRequests, 0);
  await screen.runTimers(350);
  assert.equal(clip.playRequests, 1);
  assert.equal(screen.elements.get("#audio-stage").hidden, false);
  assert.equal(screen.elements.get(".scoreboard").hidden, false, "Por intentos mantiene visible el marcador público");
  await flush();
  const events = () => screen.fetchRequests.filter((request) => request.url === "/api/audio-playback").map((request) => JSON.parse(request.options.body));
  assert.deepEqual(events().map((event) => event.event), ["started"]);
  clip.emit("ended");
  await flush();
  assert.deepEqual(events().map((event) => event.event), ["started", "ended"]);
  await screen.poll(playing);
  assert.equal(clip.playRequests, 1, "el polling no reinicia el clip de Por intentos");
});

test("Pasar canciones y sonidos populares en 1v1 reproduce el efecto de error", async () => {
  for (const categoryId of ["letra-de-canciones", "sonidos-populares"]) {
    const screen = await createScreenHarness(waitingState());
    const listening = {
      ...waitingState(), status: "playing", phase: "listening", version: 1, gameId: `music-duel-pass-${categoryId}`,
      gameMode: "duel", mode: "duel", categoryId,
      players: [{ name: "Ada", remainingSeconds: 40 }, { name: "Rui", remainingSeconds: 40 }],
      cardType: "audio", audioUrl: `/audio/${categoryId}/track-001.mp3`, audioPlaySequence: 1,
      audioPlaybackStatus: "playing",
    };
    await screen.poll(listening);
    const wrong = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
    await screen.poll({ ...listening, version: 2, phase: "revealing", revealOutcome: "pass", revealedAnswer: "Canción — Artista" });
    assert.equal(wrong.playRequests, 1, `${categoryId}: Pasar reproduce el sonido de error`);
  }
});

test("Pasar en Todos contra todos revela la respuesta y reproduce el efecto de error", async () => {
  const screen = await createScreenHarness(waitingState());
  const playing = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "ffa-audio-pass",
    gameMode: "free-for-all", mode: "free-for-all", categoryId: "sonidos-populares", players: [],
    cardType: "audio", audioUrl: "/audio/sonidos-populares/track-001.mp3", audioPlaySequence: 1,
    audioPlaybackStatus: "complete",
  };
  await screen.poll(playing);
  const wrong = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  const revealed = { ...playing, version: 2, phase: "revealing", revealOutcome: "pass", revealedAnswer: "Moon Knight" };
  await screen.poll(revealed);
  assert.equal(wrong.playRequests, 1);
  assert.equal(screen.elements.get("#audio-stage-answer").hidden, false);
  assert.equal(screen.elements.get("#audio-stage-answer").textContent, "Moon Knight");
});

test("canciones y sonidos populares no tienen música ambiente, y sí reproducen los efectos de ronda", async () => {
  for (const gameMode of ["free-for-all", "attempts"]) {
    const screen = await createScreenHarness(waitingState());
    const state = {
      ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: `audio-serial-${gameMode}`,
      gameMode, mode: gameMode, categoryId: gameMode === "attempts" ? "sonidos-populares" : "letra-de-canciones",
      players: gameMode === "attempts" ? [
        { name: "Ada", score: 0, attemptsRemaining: 2 }, { name: "Rui", score: 0, attemptsRemaining: 2 },
      ] : [],
      cardType: "audio", audioUrl: "/audio/test/track-001.mp3", audioPlaySequence: 1,
      audioPlaybackStatus: "pending",
    };
    await screen.poll(state);
    const music = screen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
    const clip = screen.audio[4];
    assert.equal(clip.playRequests, 0, `${gameMode}: espera el intervalo antes de sonar`);
    await screen.runTimers(350);
    assert.equal(clip.paused, false, `${gameMode}: el clip empieza`);
    assert.equal(music.paused, true, `${gameMode}: no se reproduce música ambiente`);
    await screen.poll({ ...state, version: 2, audioPlaybackStatus: "playing" });
    assert.equal(clip.playRequests, 1, "el polling no reinicia el clip");
    await screen.poll({ ...state, version: 3, audioPlaybackStatus: "complete" });
    assert.equal(clip.paused, true, "el clip termina normalmente");
    assert.equal(music.paused, true, "no vuelve la música de fondo al acabar la tarjeta");
    assert.equal(music.playRequests, 0);
    const correct = { ...state, version: 4, phase: "revealing", revealOutcome: "correct", revealedAnswer: "Acierto" };
    await screen.poll(correct);
    assert.equal(screen.audio.find((audio) => audio.src.endsWith("correct_answer.mp3")).playRequests, 1, "se conserva el efecto al acertar");
    const wrongSound = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
    await screen.poll({ ...state, version: 5 });
    const failed = gameMode === "attempts"
      ? { ...state, version: 6, players: [{ ...state.players[0], attemptsRemaining: 1 }, state.players[1]] }
      : { ...state, version: 6, phase: "revealing", revealOutcome: "pass", revealedAnswer: "Fallo" };
    await screen.poll(failed);
    assert.equal(wrongSound.playRequests, 1, "Pasar o Incorrecto siempre reproduce el efecto de fallo");
    await screen.poll({ ...state, version: 7, status: "finished", phase: "finished" });
    assert.equal(screen.audio.find((audio) => audio.src.endsWith("end_round.mp3")).playRequests, 1, "el sonido de fin de ronda también se reproduce en audio");
  }
});

test("la música y los efectos también acompañan Todos contra todos, incluido el final", async () => {
  const screen = await createScreenHarness(waitingState());
  const first = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "ffa-sounds-game",
    gameMode: "free-for-all", mode: "free-for-all", categoryId: "personajes-marvel", players: [],
    cardType: "image", image: { src: "/media/asset-001.jpg", alt: "Tarjeta" },
  };
  await screen.poll(first);
  const music = screen.audio.find((audio) => audio.src.endsWith("duel_song.mp3"));
  const correct = screen.audio.find((audio) => audio.src.endsWith("correct_answer.mp3"));
  const wrong = screen.audio.find((audio) => audio.src.endsWith("wrong_answer.mp3"));
  const ending = screen.audio.find((audio) => audio.src.endsWith("end_round.mp3"));
  assert.equal(music.playRequests, 1);
  await screen.poll({ ...first, version: 2, phase: "revealing", revealOutcome: "correct", revealedAnswer: "Respuesta" });
  assert.equal(correct.playRequests, 1);
  await screen.poll({ ...first, version: 3 });
  await screen.poll({ ...first, version: 4, phase: "revealing", revealOutcome: "pass", revealedAnswer: "Otra" });
  assert.equal(wrong.playRequests, 1);
  await screen.poll({ ...first, version: 5, status: "finished", phase: "finished" });
  assert.equal(ending.playRequests, 1);
  assert.equal(music.paused, true);
});

test("el clip de sonidos populares espera a que desaparezca la animación de ¡YA!", async () => {
  const screen = await createScreenHarness(waitingState());
  const playing = {
    ...waitingState(), status: "playing", phase: "turn", version: 1, gameId: "audio-after-countdown",
    gameMode: "attempts", mode: "attempts", categoryId: "sonidos-populares",
    players: [{ name: "Ada", score: 0, attemptsRemaining: 2 }, { name: "Rui", score: 0, attemptsRemaining: 2 }],
    cardType: "audio", audioUrl: "/audio/sonidos-populares/track-001.mp3", audioPlaySequence: 1,
    audioPlaybackStatus: "pending", countdownValue: "¡YA!",
  };
  await screen.poll(playing);
  const clip = screen.audio[4];
  assert.equal(screen.elements.get("#screen-countdown").hidden, false);
  assert.equal(clip.playRequests, 0, "el clip no se monta bajo la animación de salida");
  await screen.poll({ ...playing, version: 2, countdownValue: null });
  assert.equal(screen.elements.get("#screen-countdown").hidden, true);
  assert.equal(clip.playRequests, 0, "el clip no suena junto a la animación del countdown");
  assert.equal(await screen.runTimers(350), 1);
  assert.equal(clip.playRequests, 1, "el clip empieza 350 ms después de que desaparezca el countdown");
});

test("el countdown visual y la percusión original suenan una sola vez por cue y terminan con ¡YA!", async () => {
  const screen = await createScreenHarness(waitingState());
  await screen.pointerDown();
  const base = { ...waitingState(), gameId: "countdown-game", categoryId: "personajes-marvel", countdownStartedAt: Date.now() };
  const three = { ...base, status: "countdown", phase: "countdown", version: 1, countdownValue: "3" };
  await screen.poll(three);
  assert.equal(screen.elements.get("#screen-countdown").hidden, false);
  assert.equal(screen.elements.get("#waiting-view").hidden, true, "se oculta la pantalla de espera durante el conteo");
  assert.equal(screen.elements.get("#game-view").hidden, true, "no se monta la pista antes de ¡YA!");
  assert.equal(screen.elements.get("#screen-countdown-value").textContent, "3");
  assert.equal(screen.elements.get("#enable-audio").hidden, true, "no aparece un control junto al contador");
  const stylesheet = fs.readFileSync(path.resolve(__dirname, "../public/styles.css"), "utf8");
  assert.match(stylesheet, /\.countdown-overlay \{[^}]*background: #080908; backdrop-filter: none;/s, "el overlay opaco evita mostrar imágenes o fondos detrás del contador");
  assert.equal(screen.countdownOscillators, 1);
  await screen.poll(three);
  assert.equal(screen.countdownOscillators, 1, "un sondeo idéntico no vuelve a reproducir el golpe");

  await screen.poll({ ...three, version: 2, countdownValue: "2" });
  await screen.poll({ ...three, version: 3, countdownValue: "1" });
  assert.equal(screen.countdownOscillators, 3, "cada número tiene un golpe");
  const go = { ...base, status: "playing", phase: "turn", version: 4, countdownValue: "¡YA!", cardType: "image", image: { src: "/media/asset-001.jpg", alt: "Tarjeta" }, players: [{ name: "Ada", remainingSeconds: 45 }, { name: "Rui", remainingSeconds: 45 }] };
  await screen.poll(go);
  assert.equal(screen.elements.get("#screen-countdown-value").textContent, "¡YA!");
  assert.equal(screen.elements.get("#round-image").hidden, false, "la tarjeta aparece bajo el cue de salida");
  assert.equal(screen.countdownOscillators, 5, "¡YA! usa el golpe final distinto de dos tonos");
  await screen.poll(go);
  assert.equal(screen.countdownOscillators, 5, "ni sondeos ni actualizaciones repiten el audio");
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
  const correct = screen.audio.filter((audio) => audio.src.endsWith("correct_answer.mp3")).at(0);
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
  const reloadedCorrect = reloadedScreen.audio.filter((audio) => audio.src.endsWith("correct_answer.mp3")).at(0);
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

test("December Arena muestra ronda y reloj, revela nombres en vertical y después publica la tabla final", async () => {
  const firstPlayer = { id: "p1", name: "Ana", score: 1000, active: true };
  const secondPlayer = { id: "p2", name: "Beto", score: 2000, active: true };
  const playing = {
    status: "waiting", phase: "waiting", version: 0, players: [],
    arena: {
      code: "ABCDE", version: 1, status: "playing", mode: "points", questionNumber: 1, questionCount: 10,
      questionSeconds: 30, secondsLeft: 30, prompt: "¿Quién soy?", options: ["Uno", "Dos", "Tres", "Cuatro"],
      revealed: false, results: null, players: [firstPlayer, secondPlayer],
    },
  };
  const screen = await createScreenHarness(playing);
  assert.equal(screen.elements.get("#arena-public-round-counter").textContent, "1/10");
  assert.equal(screen.elements.get("#arena-public-clock").textContent, "30");
  assert.equal(screen.elements.get("#arena-public-question").textContent, "¿Quién soy?");
  assert.equal(screen.elements.get("#arena-public-options").children.length, 4);

  const revealed = {
    ...playing,
    arena: {
      ...playing.arena, version: 2, status: "results", secondsLeft: 0, revealed: true, correctIndex: 1,
      results: { correct: ["p2"], incorrect: ["p1"], unanswered: [], correctCount: 1, incorrectCount: 1, unansweredCount: 0 },
      players: [firstPlayer, secondPlayer],
    },
  };
  await screen.poll(revealed);
  const options = screen.elements.get("#arena-public-options").children;
  const names = screen.elements.get("#arena-public-round-players").children;
  assert.equal(options.length, 1, "solo se queda la opción correcta");
  assert.equal(options[0].children[0].textContent, "B", "la opción conserva su letra original");
  assert.equal(names.length, 2);
  assert.deepEqual(names.map((row) => row.children[0].textContent), ["Ana", "Beto"]);
  assert.equal(names[0].className.includes("is-wrong"), true);
  assert.equal(names[1].className.includes("is-correct"), true);

  const finished = {
    ...revealed,
    arena: {
      ...revealed.arena, version: 3, status: "finished", winner: "Beto",
      players: [firstPlayer, secondPlayer],
    },
  };
  await screen.poll(finished);
  assert.equal(await screen.runTimers(3500), 1, "la pantalla cambia a la tabla tras la revelación final");
  assert.equal(screen.elements.get("#arena-public-finale").hidden, false);
  assert.equal(screen.elements.get("#arena-public-winner").textContent, "¡Beto ganó!");
  const rankings = screen.elements.get("#arena-public-rankings").children;
  assert.deepEqual(rankings.map((row) => row.children[1].textContent), ["Beto", "Ana"]);
  assert.deepEqual(rankings.map((row) => row.children[0].textContent), ["1.º", "2.º"]);
});
