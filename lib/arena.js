const { randomBytes, randomInt } = require("node:crypto");

const COLORS = ["#ff657a", "#5bd4ff", "#ffd35a", "#a68bff", "#5be09b", "#ff9f55", "#f47be7", "#a8db5c", "#6e91ff", "#ff7fbd"];
const DEFAULT_SECONDS = 30;
const DEFAULT_QUESTIONS = 10;
const DEFAULT_CAPACITY = 10;
const SUPPORTED_MODES = new Set(["points", "sudden"]);
const APPROVED_CATEGORY_IDS = new Set(["hazanas-biblicas", "libros-de-la-biblia", "numeros-romanos", "operaciones-matematicas"]);

function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").replace(/[^a-z0-9]/g, "");
}

function aliases(card) {
  return [...new Set([card.answer, ...(Array.isArray(card.acceptedAnswers) ? card.acceptedAnswers : [])].map(normalize).filter(Boolean))];
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function buildOptions(deckCards, card) {
  const correctAliases = new Set(aliases(card));
  const answerKey = normalize(card.answer);
  if (!answerKey) return null;
  const pool = new Map();
  for (const candidate of deckCards) {
    if (candidate.id === card.id || candidate.type !== "text" || typeof candidate.answer !== "string") continue;
    const key = normalize(candidate.answer);
    const candidateAliases = aliases(candidate);
    if (!key || candidateAliases.some((alias) => correctAliases.has(alias))) continue;
    if (!pool.has(key)) pool.set(key, { answer: candidate.answer, aliases: new Set(candidateAliases) });
  }
  const distractors = [];
  for (const candidate of shuffle([...pool.values()])) {
    if (distractors.some((picked) => [...candidate.aliases].some((alias) => picked.aliases.has(alias)))) continue;
    distractors.push(candidate);
    if (distractors.length === 3) break;
  }
  if (distractors.length !== 3) return null;
  return shuffle([card.answer, ...distractors.map((candidate) => candidate.answer)]);
}

function error(message, status = 400) {
  const result = new Error(message);
  result.status = status;
  return result;
}

class ArenaService {
  constructor(content, { now = () => Date.now() } = {}) {
    this.content = content;
    this.now = now;
    this.categories = [];
    this.deckByCategory = new Map();
    for (const category of content.categories) {
      const deck = content.decksById.get(category.id);
      if (!APPROVED_CATEGORY_IDS.has(category.id) || category.mode !== "text" || !deck || content.invalidCategoryIds.has(category.id)) continue;
      const cards = deck.cards.filter((card) => card.type === "text" && typeof card.prompt === "string" && card.prompt.trim() && typeof card.answer === "string" && card.answer.trim());
      const playable = cards.filter((card) => buildOptions(cards, card));
      // Conservador: solo anunciar mazos cuyas tarjetas reales produzcan cuatro respuestas distintas.
      if (playable.length < 10) continue;
      const compatible = { id: category.id, name: category.name, cards: playable };
      this.categories.push({ id: compatible.id, name: compatible.name, questionCount: playable.length });
      this.deckByCategory.set(category.id, compatible);
    }
    this.room = null;
  }

  listDecks() {
    return this.categories;
  }

  publicSnapshot() {
    if (!this.room || this.room.manuallyEnded) return null;
    return this.state({ code: this.room.code, role: "tv", token: "" });
  }

  create(payload = {}) {
    const categoryId = String(payload.categoryId || "hazanas-biblicas");
    const deck = this.deckByCategory.get(categoryId);
    if (!deck) throw error("Selecciona un mazo de texto habilitado.");
    const mode = String(payload.mode || "points");
    if (!SUPPORTED_MODES.has(mode)) throw error("Selecciona Por puntos o Muerte súbita.");
    const questionSeconds = payload.questionSeconds === undefined ? DEFAULT_SECONDS : Number(payload.questionSeconds);
    const questionCount = mode === "points" ? (payload.questionCount === undefined ? DEFAULT_QUESTIONS : Number(payload.questionCount)) : DEFAULT_QUESTIONS;
    const capacity = payload.capacity === undefined ? DEFAULT_CAPACITY : Number(payload.capacity);
    if (!Number.isInteger(questionSeconds) || questionSeconds < 5 || questionSeconds > 120) throw error("El tiempo por pregunta debe ser de 5 a 120 segundos.");
    if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > deck.cards.length) throw error(`El número de preguntas debe estar entre 1 y ${deck.cards.length} para este mazo.`);
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > 10) throw error("El máximo de participantes debe estar entre 2 y 10.");
    const hostToken = randomBytes(24).toString("hex");
    let inviteOrigin = "http://localhost";
    try {
      const parsedOrigin = new URL(String(payload.inviteOrigin || inviteOrigin));
      if (!["http:", "https:"].includes(parsedOrigin.protocol) || parsedOrigin.username || parsedOrigin.password) throw new Error();
      inviteOrigin = parsedOrigin.origin;
    } catch { throw error("No se pudo calcular un origen seguro para el enlace de invitación."); }
    this.room = {
      code: randomBytes(3).toString("hex").toUpperCase().slice(0, 5), hostToken, inviteOrigin,
      status: "lobby", version: 1, categoryId, mode, questionSeconds, questionCount, capacity,
      players: [], questionNumber: 0, questionsPlayed: 0, overtime: false,
      usedCardIds: new Set(), card: null, options: [], correctIndex: -1,
      deadline: null, lastSeconds: null, results: null, revealed: false,
      tieBreakPending: false, winnerId: null, manuallyEnded: false,
    };
    return { code: this.room.code, hostToken, config: this.config(this.room) };
  }

  config(room) {
    const category = this.content.categoriesById.get(room.categoryId);
    return { categoryId: room.categoryId, category: category?.name || room.categoryId, mode: room.mode, questionSeconds: room.questionSeconds, questionCount: room.questionCount, capacity: room.capacity };
  }

  getRoom(code) {
    if (!this.room || this.room.code !== String(code || "").toUpperCase()) throw error("No existe esa sala o el código ya cambió.", 404);
    return this.room;
  }

  join(payload = {}) {
    const room = this.getRoom(payload.code);
    const name = String(payload.name || "").trim().slice(0, 24);
    const returningToken = String(payload.playerToken || "");
    const returningPlayer = room.players.find((player) => returningToken && player.token === returningToken);
    if (returningPlayer) return { code: room.code, playerToken: returningPlayer.token, playerId: returningPlayer.id, reconnected: true };
    if (!name) throw error("Escribe tu apodo.");
    if (room.status !== "lobby") throw error("La partida ya comenzó. Puedes mirar desde la pantalla pública, pero no entrar como participante.", 409);
    if (room.players.length >= room.capacity) throw error("La sala está llena.", 409);
    const player = {
      id: randomBytes(8).toString("hex"), token: randomBytes(24).toString("hex"),
      name, color: COLORS[room.players.length], score: 0, active: true, answerIndex: null,
      lastSeenAt: this.now(), connected: true,
    };
    room.players.push(player);
    room.version++;
    return { code: room.code, playerToken: player.token, playerId: player.id, reconnected: false };
  }

  openQuestion(room, { tieBreak = false } = {}) {
    const deck = this.deckByCategory.get(room.categoryId);
    const candidates = shuffle(deck.cards.filter((card) => !room.usedCardIds.has(card.id)));
    let choice = null;
    for (const card of candidates) {
      const options = buildOptions(deck.cards, card);
      if (options) { choice = { card, options }; break; }
    }
    if (!choice) throw error("No quedan suficientes preguntas válidas en este mazo.", 409);
    room.usedCardIds.add(choice.card.id);
    room.card = choice.card;
    room.options = choice.options;
    room.correctIndex = choice.options.findIndex((option) => normalize(option) === normalize(choice.card.answer));
    room.questionNumber++;
    room.tieBreakQuestion = tieBreak;
    for (const player of room.players) player.answerIndex = null;
    room.deadline = this.now() + room.questionSeconds * 1000;
    room.lastSeconds = room.questionSeconds;
    room.results = null;
    room.revealed = false;
    room.status = "playing";
    room.version++;
  }

  finishQuestion(room, timedOut = false) {
    if (room.status !== "playing") return;
    const activePlayers = room.players.filter((player) => player.active);
    const correct = activePlayers.filter((player) => player.answerIndex === room.correctIndex);
    const incorrect = activePlayers.filter((player) => player.answerIndex !== null && player.answerIndex !== room.correctIndex);
    const unanswered = activePlayers.filter((player) => player.answerIndex === null);
    if (room.mode === "points") for (const player of correct) player.score += 1000;
    room.results = {
      correct: correct.map((player) => player.id),
      incorrect: incorrect.map((player) => player.id),
      unanswered: unanswered.map((player) => player.id),
      correctCount: correct.length,
      incorrectCount: incorrect.length,
      unansweredCount: unanswered.length,
      timedOut,
    };
    room.revealed = true;
    room.deadline = null;
    room.lastSeconds = null;
    room.questionsPlayed += room.tieBreakQuestion ? 0 : 1;

    if (room.mode === "sudden") {
      if (correct.length === 0) {
        room.tieBreakPending = true;
        room.status = "tie";
      } else {
        for (const player of [...incorrect, ...unanswered]) player.active = false;
        const survivors = room.players.filter((player) => player.active);
        if (survivors.length === 1) { room.winnerId = survivors[0].id; room.status = "finished"; }
        else room.status = "results";
      }
    } else if (room.questionsPlayed >= room.questionCount) {
      const leaders = this.leaders(room);
      if (leaders.length === 1) { room.winnerId = leaders[0].id; room.status = "finished"; }
      else { room.status = "tie"; room.tieBreakPending = true; }
    } else {
      room.status = "results";
    }
    room.version++;
  }

  leaders(room) {
    const highest = Math.max(...room.players.map((player) => player.score));
    return room.players.filter((player) => player.score === highest);
  }

  update(room) {
    if (room.status !== "playing") return;
    const active = room.players.filter((player) => player.active);
    const allAnswered = active.length > 0 && active.every((player) => player.answerIndex !== null);
    const timedOut = this.now() >= room.deadline;
    if (allAnswered || timedOut) this.finishQuestion(room, timedOut);
    else {
      const seconds = Math.max(0, Math.ceil((room.deadline - this.now()) / 1000));
      if (seconds !== room.lastSeconds) { room.lastSeconds = seconds; room.version++; }
    }
  }

  state({ code, role, token }) {
    const room = this.getRoom(code);
    this.update(room);
    const isHost = role === "host" && token === room.hostToken;
    const self = room.players.find((player) => role === "player" && player.token === token);
    if (!isHost && role !== "tv" && !self) throw error("Rol o acceso inválido.", 403);
    const now = this.now();
    if (self) self.lastSeenAt = now;
    for (const player of room.players) {
      const connected = now - player.lastSeenAt <= 3_000;
      if (player.connected !== connected) { player.connected = connected; room.version++; }
    }
    const showRound = ["playing", "results", "tie", "finished"].includes(room.status) && room.card;
    const publicPlayers = room.players.map((player) => {
      let answerStatus = player.active ? (player.answerIndex === null ? "waiting" : "locked") : "eliminated";
      if (room.revealed && room.results) {
        if (room.results.correct.includes(player.id)) answerStatus = "correct";
        else if (room.results.incorrect.includes(player.id)) answerStatus = "incorrect";
        else if (room.results.unanswered.includes(player.id)) answerStatus = "unanswered";
        else if (!player.active) answerStatus = "eliminated";
      }
      return { id: player.id, name: player.name, color: player.color, score: player.score, active: player.active, connected: player.connected, answerStatus };
    });
    const publicState = {
      code: room.code, status: room.status, version: room.version,
      ...this.config(room), deckQuestionCount: this.deckByCategory.get(room.categoryId).cards.length,
      questionNumber: room.questionNumber, questionsPlayed: room.questionsPlayed,
      isTieBreakQuestion: Boolean(room.tieBreakQuestion), overtime: room.overtime,
      prompt: showRound && role !== "player" ? room.card.prompt : null,
      options: showRound ? room.options : [],
      correctAnswer: room.revealed ? room.card?.answer || null : isHost ? room.card?.answer || null : null,
      correctIndex: room.revealed ? room.correctIndex : isHost ? room.correctIndex : null,
      revealed: room.revealed,
      secondsLeft: room.status === "playing" ? Math.max(0, Math.ceil((room.deadline - this.now()) / 1000)) : 0,
      players: publicPlayers, activeCount: room.players.filter((player) => player.active).length,
      connectedCount: room.players.filter((player) => player.connected).length,
      answeredCount: room.players.filter((player) => player.active && player.answerIndex !== null).length,
      selfId: self?.id || null,
      selfLocked: Boolean(self && self.answerIndex !== null),
      selfAnswerIndex: room.revealed && self ? self.answerIndex : null,
      results: room.revealed ? room.results : null,
      manuallyEnded: room.manuallyEnded,
      winner: room.winnerId ? room.players.find((player) => player.id === room.winnerId)?.name || null : null,
      tieBreakPending: room.tieBreakPending,
      invitePath: `/arena?join=${encodeURIComponent(room.code)}`,
      inviteUrl: new URL(`/arena?join=${encodeURIComponent(room.code)}`, room.inviteOrigin).toString(),
    };
    return publicState;
  }

  action({ code, token, payload = {} }) {
    const room = this.getRoom(code);
    this.update(room);
    const isHost = token === room.hostToken;
    const player = room.players.find((candidate) => candidate.token === token);
    if (payload.action === "answer") {
      if (!player) throw error("No se reconoce a este jugador.", 403);
      if (room.status !== "playing" || !player.active || player.answerIndex !== null || this.now() >= room.deadline) throw error("La respuesta ya está bloqueada o la pregunta terminó.", 409);
      if (!Number.isInteger(payload.index) || payload.index < 0 || payload.index > 3) throw error("Selecciona una opción válida.");
      player.answerIndex = payload.index;
      room.version++;
      this.update(room); // Cierra inmediatamente cuando ya respondió todo participante activo.
      return { accepted: true };
    }
    if (!isHost) throw error("Solo el anfitrión puede controlar la partida.", 403);
    if (payload.action === "start") {
      if (room.status !== "lobby") throw error("La sala no está en espera.", 409);
      if (room.players.filter((candidate) => candidate.active && candidate.connected).length < 2) throw error("Se necesitan al menos dos participantes conectados para iniciar.", 409);
      room.questionNumber = 0; room.questionsPlayed = 0; room.usedCardIds.clear(); room.overtime = false; room.tieBreakPending = false; room.winnerId = null;
      this.openQuestion(room);
      return { accepted: true };
    }
    if (payload.action === "next") {
      if (room.status !== "results") throw error("Todavía no hay un resultado que avanzar.", 409);
      this.openQuestion(room);
      return { accepted: true };
    }
    if (payload.action === "tiebreak") {
      if (room.status !== "tie" || !room.tieBreakPending) throw error("No hay un desempate pendiente.", 409);
      room.overtime = room.mode === "points";
      room.tieBreakPending = false;
      this.openQuestion(room, { tieBreak: true });
      return { accepted: true };
    }
    if (payload.action === "end") {
      if (["lobby", "finished"].includes(room.status)) throw error("No hay una partida activa que finalizar.", 409);
      room.status = "finished"; room.deadline = null; room.revealed = false; room.results = null; room.manuallyEnded = true; room.winnerId = null; room.version++;
      return { accepted: true };
    }
    if (payload.action === "close") {
      this.room = null;
      return { closed: true };
    }
    if (payload.action === "rematch") {
      if (room.status !== "finished") throw error("La revancha solo está disponible al terminar la partida.", 409);
      room.players.forEach((candidate) => { candidate.score = 0; candidate.active = true; candidate.answerIndex = null; });
      room.status = "lobby"; room.questionNumber = 0; room.questionsPlayed = 0; room.usedCardIds.clear(); room.results = null; room.revealed = false; room.winnerId = null; room.tieBreakPending = false; room.overtime = false; room.manuallyEnded = false; room.version++;
      return { accepted: true };
    }
    throw error("Acción de Arena desconocida.");
  }
}

module.exports = { ArenaService, buildOptions, normalize, DEFAULT_SECONDS, DEFAULT_QUESTIONS, DEFAULT_CAPACITY, APPROVED_CATEGORY_IDS };
