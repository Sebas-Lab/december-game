const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = path.resolve(__dirname, "..");
const CONTENT_DIR = path.join(ROOT_DIR, "content");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const PUBLISH_DIR = path.join(ROOT_DIR, "dist", "netlify");
const CHECK_ONLY = process.argv.includes("--check");
const catalog = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, "catalog.json"), "utf8"));
const faviconPath = path.join(PUBLIC_DIR, "favicon.png");
const faviconBytes = fs.existsSync(faviconPath) ? fs.readFileSync(faviconPath) : Buffer.alloc(0);
if (faviconBytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" || faviconBytes.readUInt32BE(16) !== 128 || faviconBytes.readUInt32BE(20) !== 128) {
  throw new Error("public/favicon.png debe ser un PNG válido de 128 × 128 px.");
}
const copiedImages = new Set();
let copiedBytes = 0;

function decodedRouteParts(image, categoryId) {
  if (typeof image !== "string" || !image.startsWith("/media/")) {
    throw new Error(`${categoryId}: ruta de imagen inválida: ${image}`);
  }
  const parts = image.slice("/media/".length).split("/").map((part) => decodeURIComponent(part));
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\/\0]/.test(part))) {
    throw new Error(`${categoryId}: ruta de imagen insegura: ${image}`);
  }
  return parts;
}

function copyImage(category, image) {
  const parts = decodedRouteParts(image, category.id);
  const isDeckImage = parts.length > 1;
  if (isDeckImage && parts[0] !== category.id) {
    throw new Error(`${category.id}: la ruta ${image} apunta a otro mazo.`);
  }

  const source = isDeckImage
    ? path.resolve(CONTENT_DIR, "decks", category.id, ...parts.slice(1))
    : path.resolve(PUBLIC_DIR, "media", ...parts);
  const expectedRoot = isDeckImage
    ? path.resolve(CONTENT_DIR, "decks", category.id)
    : path.resolve(PUBLIC_DIR, "media");
  const relative = path.relative(expectedRoot, source);
  if (relative.startsWith("..") || path.isAbsolute(relative) || !fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error(`${category.id}: no se encontró la imagen de tarjeta ${image}.`);
  }

  const destination = path.resolve(PUBLISH_DIR, "media", ...parts);
  const destinationRelative = path.relative(path.join(PUBLISH_DIR, "media"), destination);
  if (destinationRelative.startsWith("..") || path.isAbsolute(destinationRelative)) {
    throw new Error(`${category.id}: el destino de ${image} queda fuera del directorio publicado.`);
  }
  if (copiedImages.has(destination)) return;

  const sourceSize = fs.statSync(source).size;
  if (!CHECK_ONLY && !fs.existsSync(destination)) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
  copiedImages.add(destination);
  copiedBytes += sourceSize;
}

if (!CHECK_ONLY) {
  fs.rmSync(PUBLISH_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(PUBLISH_DIR), { recursive: true });
  fs.cpSync(PUBLIC_DIR, PUBLISH_DIR, { recursive: true });
}

for (const category of catalog.categories) {
  if (!category.deckFile) continue;
  const deckPath = path.resolve(CONTENT_DIR, category.deckFile);
  const relativeDeck = path.relative(CONTENT_DIR, deckPath);
  if (relativeDeck.startsWith("..") || path.isAbsolute(relativeDeck)) {
    throw new Error(`${category.id}: deckFile queda fuera de content/.`);
  }
  const deck = JSON.parse(fs.readFileSync(deckPath, "utf8"));
  for (const card of deck.cards || []) {
    if (card.type === "image" || card.image) copyImage(category, card.image);
  }
}

console.log(CHECK_ONLY
  ? `Comprobación de medios Netlify correcta; destino previsto: ${path.relative(ROOT_DIR, PUBLISH_DIR)}`
  : `Sitio Netlify preparado: ${path.relative(ROOT_DIR, PUBLISH_DIR)}`);
console.log(`Imágenes de tarjeta ${CHECK_ONLY ? "verificadas" : "copiadas/verificadas"}: ${copiedImages.size}`);
console.log(`Tamaño de imágenes de tarjeta: ${(copiedBytes / 1024 / 1024).toFixed(1)} MiB`);
