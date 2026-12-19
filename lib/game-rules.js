const MIN_TEST_CARDS = 1;
const DIFFICULTY_LEVELS = Object.freeze(["easy", "medium", "hard"]);

function cardsAtCurrentDifficulty(availableCards, { totalCards, usedCount, difficultyMode, progressionStyle, allowUnratedTail = false, shuffleAllCards = false }) {
  if (!Array.isArray(availableCards) || !availableCards.length) return [];
  if (shuffleAllCards || difficultyMode !== "gradual") return availableCards;

  if (progressionStyle === "stepped") {
    const currentLevel = DIFFICULTY_LEVELS.find((level) => availableCards.some((card) => card.difficulty === level));
    if (currentLevel) return availableCards.filter((card) => card.difficulty === currentLevel);
    return allowUnratedTail ? availableCards.filter((card) => !card.difficulty) : [];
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

function shuffleCards(cards, random = Math.random) {
  const shuffled = [...cards];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function shuffledCardsByDifficulty(cards, { difficultyMode, progressionStyle, allowUnratedTail = false, shuffleFixed = false, shuffleAllCards = false, previousOrder = [], random = Math.random } = {}) {
  if (shuffleAllCards) return shuffleCards(cards, random);
  if (difficultyMode === "fixed") return shuffleFixed ? shuffleCards(cards, random) : [...cards];
  if (difficultyMode === "gradual" && progressionStyle === "stepped" && allowUnratedTail) {
    const graded = cards.filter((card) => DIFFICULTY_LEVELS.includes(card.difficulty));
    const unrated = cards.filter((card) => !card.difficulty);
    const shuffledGraded = shuffledCardsByDifficulty(graded, { difficultyMode, progressionStyle, previousOrder, random });
    return [...shuffledGraded, ...unrated];
  }
  const grouped = difficultyMode === "gradual" && progressionStyle === "stepped"
    ? DIFFICULTY_LEVELS.map((level) => cards.filter((card) => card.difficulty === level)).filter((group) => group.length)
    : [cards];
  const availableIds = new Set(cards.map((card) => card.id));
  const previous = previousOrder.filter((id) => availableIds.has(id));
  const prefixLength = Math.min(5, cards.length, previous.length);
  const differsEnough = (order) => {
    if (prefixLength < 2) return true;
    const matchingPositions = order.slice(0, prefixLength).reduce((count, card, index) => count + Number(card.id === previous[index]), 0);
    return matchingPositions < Math.max(2, prefixLength - 1);
  };

  let shuffledGroups;
  for (let attempt = 0; attempt < 8; attempt++) {
    shuffledGroups = grouped.map((group) => shuffleCards(group, random));
    if (differsEnough(shuffledGroups.flat())) break;
  }
  if (!differsEnough(shuffledGroups.flat())) {
    const groupIndex = shuffledGroups.findIndex((group) => group.length > 1);
    if (groupIndex >= 0) [shuffledGroups[groupIndex][0], shuffledGroups[groupIndex][1]] = [shuffledGroups[groupIndex][1], shuffledGroups[groupIndex][0]];
  }
  return shuffledGroups.flat();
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

module.exports = { DIFFICULTY_LEVELS, MIN_TEST_CARDS, cardsAtCurrentDifficulty, isDeckPlayable, shuffledCardsByDifficulty };
