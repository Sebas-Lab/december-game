const fs = require("node:fs");
const path = require("node:path");
const { PUBLIC_DIR, loadContent } = require("../lib/content");

const categoryId = process.argv[2] || "personajes-marvel";
const content = loadContent();
const category = content.categoriesById.get(categoryId);
const deck = content.decksById.get(categoryId);
if (!category || !deck) {
  console.error(`No hay un mazo válido para ${categoryId}.`);
  process.exit(1);
}
const cards = deck.cards.filter((card) => card.type === "image");
if (!cards.length) {
  console.error(`El mazo ${categoryId} no contiene tarjetas de imagen.`);
  process.exit(1);
}

const columns = 2;
const cardWidth = 580;
const cardHeight = 370;
const gap = 24;
const headerHeight = 100;
const rows = Math.ceil(cards.length / columns);
const width = columns * cardWidth + (columns + 1) * gap;
const height = headerHeight + rows * (cardHeight + gap) + gap;
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
const imageData = (imagePath) => {
  const localPath = path.resolve(PUBLIC_DIR, `.${imagePath}`);
  const extension = path.extname(localPath).toLowerCase();
  const mime = extension === ".png" ? "image/png" : extension === ".webp" ? "image/webp" : "image/jpeg";
  return `data:${mime};base64,${fs.readFileSync(localPath).toString("base64")}`;
};

const contentCards = cards.map((card, index) => {
  const column = index % columns;
  const row = Math.floor(index / columns);
  const x = gap + column * (cardWidth + gap);
  const y = headerHeight + gap + row * (cardHeight + gap);
  const thumbnailHeight = 285;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="18" fill="#1b1f1c" stroke="#5d685f" />
      <image x="${x + 12}" y="${y + 12}" width="${cardWidth - 24}" height="${thumbnailHeight}" href="${imageData(card.image)}" preserveAspectRatio="xMidYMid meet" />
      <text x="${x + 20}" y="${y + 335}" fill="#f5f4ef" font-family="Arial, sans-serif" font-size="25" font-weight="700">${escapeXml(card.answer)}</text>
      <text x="${x + cardWidth - 18}" y="${y + 335}" fill="#a4aaa2" font-family="Arial, sans-serif" font-size="15" text-anchor="end">${escapeXml(card.id)}</text>
    </g>`;
}).join("\n");

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#080908" />
  <text x="${gap}" y="48" fill="#f5f4ef" font-family="Arial, sans-serif" font-size="28" font-weight="700">${escapeXml(category.name)} — hoja de revisión</text>
  <text x="${gap}" y="78" fill="#a4aaa2" font-family="Arial, sans-serif" font-size="16">Mazo piloto: ${cards.length}/${category.targetCards || content.catalog.targetCards}. Las respuestas se incluyen solo para revisión interna.</text>
  ${contentCards}
</svg>
`;

const outputDir = path.join(__dirname, "..", "artifacts", "revision-contenido");
fs.mkdirSync(outputDir, { recursive: true });
const outputPath = path.join(outputDir, `${categoryId}-contact-sheet.svg`);
fs.writeFileSync(outputPath, svg, "utf8");
console.log(`Hoja de revisión generada: ${outputPath}`);
