const MATH_PROMPT = /^\s*(\d+)\s*([+−×÷])\s*(\d+)(?:\s*=\s*\?)?\s*$/u;

function evaluateMathPrompt(prompt) {
  if (typeof prompt !== "string") return null;
  const match = prompt.match(MATH_PROMPT);
  if (!match) return null;
  const left = Number(match[1]);
  const operator = match[2];
  const right = Number(match[3]);
  if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right)) return null;

  let answer;
  if (operator === "+") answer = left + right;
  else if (operator === "−") {
    if (right > left) return null;
    answer = left - right;
  } else if (operator === "×") answer = left * right;
  else {
    if (right === 0 || left % right !== 0) return null;
    answer = left / right;
  }
  return Number.isFinite(answer) ? answer : null;
}

function validateMathCard(card) {
  const expected = evaluateMathPrompt(card?.prompt);
  if (expected === null) return "el enunciado matemático no respeta el formato de una operación válida";
  if (typeof card.answer !== "string" || card.answer.trim() !== String(expected)) {
    return `la respuesta matemática no coincide con la operación (se esperaba ${expected})`;
  }
  return null;
}

module.exports = { evaluateMathPrompt, validateMathCard };
