const MIN_TEST_CARDS = 1;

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

module.exports = { MIN_TEST_CARDS, isDeckPlayable };
