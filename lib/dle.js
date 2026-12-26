function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").replace(/[^a-z0-9]/g, "");
}

function error(message, status = 400) {
  const result = new Error(message);
  result.status = status;
  return result;
}

function displayValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value);
}

class DleService {
  constructor(data, { now = () => Date.now(), random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.datasets = new Map();
    this.entriesByGuess = new Map();
    for (const dataset of data?.datasets || []) {
      if (!dataset.id || this.datasets.has(dataset.id) || !Array.isArray(dataset.entries) || !dataset.entries.length) {
        throw new Error(`Conjunto DLE inválido o vacío: ${dataset?.id || "sin id"}.`);
      }
      if (!Array.isArray(dataset.fields) || !["compare", "clues"].includes(dataset.feedbackMode)) {
        throw new Error(`Estructura de pistas DLE inválida: ${dataset.id}.`);
      }
      this.datasets.set(dataset.id, dataset);
      for (const entry of dataset.entries) {
        if (!entry.id || !entry.name || this.entriesByGuess.has(`${dataset.id}:${normalize(entry.name)}`)) {
          throw new Error(`Entrada DLE duplicada o incompleta en ${dataset.id}.`);
        }
        for (const alias of [entry.name, ...(Array.isArray(entry.aliases) ? entry.aliases : [])]) {
          const key = normalize(alias);
          if (key) this.entriesByGuess.set(`${dataset.id}:${key}`, entry);
        }
        if (dataset.feedbackMode === "compare" && dataset.fields.some((field) => entry.attributes?.[field.id] === undefined)) {
          throw new Error(`A ${entry.name} le faltan atributos para DLE ${dataset.id}.`);
        }
        if (dataset.feedbackMode === "clues" && !Array.isArray(entry.clues)) {
          throw new Error(`A ${entry.name} le faltan pistas para DLE ${dataset.id}.`);
        }
      }
    }
    this.room = null;
  }

  catalog() {
    return [...this.datasets.values()].map((dataset) => ({
      id: dataset.id,
      name: dataset.name,
      subtitle: dataset.subtitle,
      feedbackMode: dataset.feedbackMode,
      targetCount: dataset.targetCount,
      maximumCount: dataset.maximumCount,
      sampleCount: dataset.entries.length,
      sampleOnly: Boolean(dataset.sampleOnly),
      fields: dataset.fields.map(({ id, label, kind }) => ({ id, label, kind })),
    }));
  }

  dataset(gameId) {
    const dataset = this.datasets.get(String(gameId || ""));
    if (!dataset) throw error("Selecciona LoLdle, PokémonDle o BibliaDle.");
    return dataset;
  }

  select(gameId) {
    const dataset = this.dataset(gameId);
    if (this.room?.status === "playing") throw error("Finaliza el reto actual antes de cambiar de juego.", 409);
    this.room = {
      gameId: dataset.id,
      status: "ready",
      version: (this.room?.version || 0) + 1,
      targetId: null,
      guesses: [],
      revealedClues: 0,
      startedAt: null,
      finishedAt: null,
    };
    return this.snapshot();
  }

  start() {
    if (!this.room) throw error("Primero selecciona un juego DLE.", 409);
    if (this.room.status === "playing") throw error("El reto actual ya está en curso.", 409);
    const dataset = this.dataset(this.room.gameId);
    const candidates = dataset.entries.length > 1 && this.room.targetId
      ? dataset.entries.filter((entry) => entry.id !== this.room.targetId)
      : dataset.entries;
    const index = Math.min(candidates.length - 1, Math.max(0, Math.floor(this.random() * candidates.length)));
    const target = candidates[index];
    this.room.status = "playing";
    this.room.targetId = target.id;
    this.room.guesses = [];
    this.room.revealedClues = dataset.feedbackMode === "clues" && target.clues.length ? 1 : 0;
    this.room.startedAt = this.now();
    this.room.finishedAt = null;
    this.room.version++;
    return this.snapshot();
  }

  feedback(dataset, guess, target) {
    return dataset.fields.map((field) => {
      const guessValue = guess.attributes?.[field.id];
      const targetValue = target.attributes?.[field.id];
      let result = "wrong";
      let mark = "×";
      if (field.kind === "number" && Number.isFinite(Number(guessValue)) && Number.isFinite(Number(targetValue))) {
        if (Number(guessValue) === Number(targetValue)) { result = "correct"; mark = "✓"; }
        else if (Number(guessValue) < Number(targetValue)) { result = "higher"; mark = "↑"; }
        else { result = "lower"; mark = "↓"; }
      } else if (normalize(guessValue) === normalize(targetValue)) {
        result = "correct";
        mark = "✓";
      }
      return { fieldId: field.id, label: field.label, result, mark, value: displayValue(guessValue) };
    });
  }

  submitGuess(value) {
    if (!this.room || this.room.status !== "playing") throw error("No hay un reto DLE activo.", 409);
    const guessText = String(value || "").trim().slice(0, 80);
    if (!guessText) throw error("Escribe el intento que escuchó el host.");
    const dataset = this.dataset(this.room.gameId);
    const guess = this.entriesByGuess.get(`${dataset.id}:${normalize(guessText)}`);
    if (!guess) throw error("El intento no aparece en la base de prueba disponible.", 404);
    if (this.room.guesses.some((item) => item.entryId === guess.id)) throw error("Ese intento ya se registró en este reto.", 409);
    const target = dataset.entries.find((entry) => entry.id === this.room.targetId);
    if (!target) throw error("No se encontró la respuesta del reto.", 500);
    const correct = guess.id === target.id;
    const record = {
      number: this.room.guesses.length + 1,
      entryId: guess.id,
      name: guess.name,
      correct,
      feedback: dataset.feedbackMode === "compare" ? this.feedback(dataset, guess, target) : [],
      at: this.now(),
    };
    this.room.guesses.push(record);
    if (correct) {
      this.room.status = "finished";
      this.room.finishedAt = this.now();
    } else if (dataset.feedbackMode === "clues") {
      this.room.revealedClues = Math.min(target.clues.length, this.room.revealedClues + 1);
    }
    this.room.version++;
    return this.snapshot();
  }

  reveal() {
    if (!this.room || this.room.status !== "playing") throw error("No hay un reto activo para revelar.", 409);
    this.room.status = "finished";
    this.room.finishedAt = this.now();
    this.room.version++;
    return this.snapshot();
  }

  reset() {
    if (!this.room) return { status: "idle", gameId: null, version: 0 };
    const gameId = this.room.gameId;
    this.room = { gameId, status: "ready", version: this.room.version + 1, targetId: null, guesses: [], revealedClues: 0, startedAt: null, finishedAt: null };
    return this.snapshot();
  }

  clear() {
    this.room = null;
  }

  snapshot() {
    if (!this.room) return null;
    const dataset = this.dataset(this.room.gameId);
    const target = dataset.entries.find((entry) => entry.id === this.room.targetId);
    const finished = this.room.status === "finished";
    const revealedClues = dataset.feedbackMode === "clues" && target && (this.room.status === "playing" || finished)
      ? target.clues.slice(0, finished ? target.clues.length : this.room.revealedClues)
      : [];
    return {
      gameId: dataset.id,
      gameName: dataset.name,
      subtitle: dataset.subtitle,
      feedbackMode: dataset.feedbackMode,
      status: this.room.status,
      version: this.room.version,
      fields: dataset.fields.map(({ id, label, kind }) => ({ id, label, kind })),
      sampleOnly: Boolean(dataset.sampleOnly),
      targetCount: dataset.targetCount,
      sampleCount: dataset.entries.length,
      guesses: this.room.guesses.map(({ number, name, correct, feedback }) => ({ number, name, correct, feedback })),
      revealedClues,
      answer: finished ? target?.name || null : null,
      guessCount: this.room.guesses.length,
    };
  }
}

module.exports = { DleService, normalize };
