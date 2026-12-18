const { loadContent } = require("../lib/content");

let content;
try {
  content = loadContent();
} catch (error) {
  console.error(`No se pudo cargar el catálogo: ${error.message}`);
  process.exit(1);
}

const pilot = [];
const planned = [];
for (const category of content.categories) {
  const deck = content.decksById.get(category.id);
  if (deck && category.pilotAllowed && deck.cards.length < (category.targetCards || content.catalog.targetCards)) {
    pilot.push(`${category.name}: ${deck.cards.length}/${category.targetCards || content.catalog.targetCards}`);
  } else if (category.activationPending || !deck || deck.cards.length === 0) {
    planned.push(category.name);
  }
}

if (content.errors.length) {
  console.error(`Validación fallida (${content.errors.length} errores):`);
  for (const error of content.errors) console.error(`- ${error}`);
  process.exit(1);
}

const decksWithCards = [...content.decksById.values()].filter((deck) => deck.cards.length > 0).length;
const totalCards = [...content.decksById.values()].reduce((sum, deck) => sum + deck.cards.length, 0);
console.log(`Catálogo válido: ${content.categories.length} categorías; ${decksWithCards} mazos con tarjetas; ${totalCards} tarjetas de prueba.`);
console.log(`Mazos piloto: ${pilot.length}`);
for (const line of pilot) console.log(`- ${line}`);
console.log(`Categorías en preparación: ${planned.length}. No se ofrecen como listas para iniciar.`);
