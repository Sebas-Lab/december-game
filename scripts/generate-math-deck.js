const fs = require("node:fs");
const path = require("node:path");

const outputPath = path.join(__dirname, "..", "content", "decks", "operaciones-matematicas", "cards.json");
const countArg = process.argv.find((arg) => arg.startsWith("--count="));
const seedArg = process.argv.find((arg) => arg.startsWith("--seed="));
const count = countArg ? Number(countArg.split("=")[1]) : 15;
const seed = seedArg ? seedArg.split("=")[1] : "math-pilot-v1";

if (!Number.isInteger(count) || count < 1 || count > 80) {
  console.error("Uso: node scripts/generate-math-deck.js [--count=1..80] [--seed=texto]");
  process.exit(1);
}

function seedNumber(value) {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function randomFor(value) {
  let state = seedNumber(value);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function shuffle(values, random) {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function candidate(left, operator, right, answer, difficulty) {
  return { prompt: `${left} ${operator} ${right} = ?`, answer: String(answer), difficulty };
}

function buildCandidates() {
  const easy = [];
  for (let left = 1; left <= 20; left++) {
    for (let right = left; right <= 20; right++) easy.push(candidate(left, "+", right, left + right, "easy"));
  }
  for (let left = 2; left <= 40; left++) {
    for (let right = 1; right < left; right++) easy.push(candidate(left, "−", right, left - right, "easy"));
  }

  const medium = [];
  for (let left = 21; left <= 99; left++) {
    for (let right = left; right <= 150 - left; right++) medium.push(candidate(left, "+", right, left + right, "medium"));
  }
  for (let left = 40; left <= 99; left++) {
    for (let right = 20; right < left; right++) medium.push(candidate(left, "−", right, left - right, "medium"));
  }

  const hard = [];
  for (let left = 100; left <= 150; left++) {
    for (let right = 1; right < left; right++) hard.push(candidate(left, "−", right, left - right, "hard"));
  }
  for (let left = 2; left <= 12; left++) {
    for (let right = left; right <= 12; right++) {
      if (left * right >= 48) hard.push(candidate(left, "×", right, left * right, "hard"));
    }
  }
  for (let divisor = 2; divisor <= 12; divisor++) {
    for (let quotient = 2; quotient <= 12; quotient++) {
      if (divisor * quotient >= 48) hard.push(candidate(divisor * quotient, "÷", divisor, quotient, "hard"));
    }
  }

  return { easy, medium, hard };
}

function distributionFor(total) {
  if (total === 15) return { easy: 5, medium: 5, hard: 5 };
  const easy = Math.ceil(total * 0.25);
  const medium = Math.floor(total * 0.5);
  return { easy, medium, hard: total - easy - medium };
}

const requiredExamples = {
  easy: candidate(1, "+", 5, 6, "easy"),
  medium: candidate(30, "+", 60, 90, "medium"),
  hard: candidate(150, "−", 125, 25, "hard"),
};
const candidates = buildCandidates();
const distribution = distributionFor(count);
const cards = [];

for (const difficulty of ["easy", "medium", "hard"]) {
  const required = requiredExamples[difficulty];
  const otherCandidates = candidates[difficulty].filter((card) => card.prompt !== required.prompt);
  const shuffled = shuffle(otherCandidates, randomFor(`${seed}:${difficulty}`));
  const requested = distribution[difficulty];
  const selected = requested > 0 ? [required, ...shuffled].slice(0, requested) : [];
  if (selected.length !== requested) throw new Error(`No hay suficientes operaciones ${difficulty}.`);
  selected.forEach((card, index) => {
    cards.push({
      id: `operaciones-matematicas-${difficulty}-${String(index + 1).padStart(3, "0")}`,
      type: "text",
      ...card,
      generator: "single-step-arithmetic-v2",
    });
  });
}

const promptSet = new Set();
for (const card of cards) {
  if (promptSet.has(card.prompt)) throw new Error(`Prompt duplicado: ${card.prompt}`);
  promptSet.add(card.prompt);
}

const deck = {
  schemaVersion: 1,
  id: "operaciones-matematicas",
  version: 2,
  generator: { script: "scripts/generate-math-deck.js", algorithm: "single-step-arithmetic-v2", seed, count, distribution },
  cards,
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(deck, null, 2)}\n`, "utf8");
console.log(`Generadas ${cards.length} tarjetas de una operación en ${outputPath}`);
