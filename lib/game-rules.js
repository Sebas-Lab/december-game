const MIN_TEST_CARDS = 1;
const DIFFICULTY_LEVELS = Object.freeze(["easy", "medium", "hard"]);

function cardsAtCurrentDifficulty(availableCards, { totalCards, usedCount, difficultyMode, progressionStyle }) {
  if (!Array.isArray(availableCards) || !availableCards.length) return [];
  if (difficultyMode !== "gradual") return availableCards;

  if (progressionStyle === "stepped") {
    const currentLevel = DIFFICULTY_LEVELS.find((level) => availableCards.some((card) => card.difficulty === level));
    return currentLevel ? availableCards.filter((card) => card.difficulty === currentLevel) : [];
  }

  const levelIndex = new Map(DIFFICULTY_LEVELS.map((level, index) => [level, index]));
  const safeTotal = Number.isInteger(totalCards) && totalCards > 0 ? totalCards : availableCards.length;
  const progressBand = Math.min(DIFFICULTY_LEVELS.length - 1, Math.floor((usedCount / safeTotal) * DIFFICULTY_LEVELS.length));
  let eligible = availableCards.filter((card) => levelIndex.get(card.difficulty) <= progressBand);
  if (!eligible.length) {
    const nextLevel = DIFFICULTY_LEVELS.find((level) => availableCards.some((card) => card.difficulty === level));
    eligible = availableCards.filter((card) => card.difficulty === nextLevel);
  }

  const weighted = [];
  for (const candidate of eligible) {
    const rank = levelIndex.get(candidate.difficulty) ?? DIFFICULTY_LEVELS.length - 1;
    for (let weight = 0; weight < DIFFICULTY_LEVELS.length - rank; weight++) weighted.push(candidate);
  }
  return weighted;
}

function isDeckPlayable(category, { availableCards, minimumNormalCards, invalid = false, mode }) {
  if (invalid || !category || !Number.isInteger(availableCards) || availableCards < 0) return false;
  if (mode === "normal") {
    return !category.pilotOnly && Number.isInteger(minimumNormalCards) && availableCards >= minimumNormalCards;
  }
  if (mode === "test") {
    return Boolean(category.pilotAllowed) && availableCards >= MIN_TEST_CARDS;
  }
  return false;
}

module.exports = { DIFFICULTY_LEVELS, MIN_TEST_CARDS, cardsAtCurrentDifficulty, isDeckPlayable };
