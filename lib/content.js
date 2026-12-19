const fs = require("node:fs");
const path = require("node:path");

const SOURCE_ROOT = path.resolve(__dirname, "..");
const PACKAGED_SERVER_ROOT = path.resolve(__dirname, "../..");
// The source tree has lib/ beside content/. The production server archive places
// the bundled entry at netlify/server/index.mjs and included files at archive root.
const ROOT_DIR = fs.existsSync(path.join(SOURCE_ROOT, "content", "catalog.json")) ? SOURCE_ROOT : PACKAGED_SERVER_ROOT;
const CONTENT_DIR = path.join(ROOT_DIR, "content");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const SOUNDS_DIR = path.join(ROOT_DIR, "sounds");
const VALID_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NETLIFY_STATIC_MEDIA = process.env.NETLIFY_STATIC_MEDIA === "true";
const VALID_IMAGE = /^\/media\/(?:[a-zA-Z0-9_-]+\/)*(?:[a-zA-Z0-9_-]|%[0-9a-f]{2})+\.(?:jpe?g|png|webp)$/i;
const DIFFICULTIES = new Set(["easy", "medium", "hard"]);
const { validateMathCard } = require("./math");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function resolveVerseCard(card, sourcesById, options = {}) {
  const answerScope = options?.answerScope || null;
  if (!card.sourceId || !card.direction) return null;
  const verse = sourcesById.get(card.sourceId);
  if (!verse) return null;
  if (card.direction === "text-to-reference") {
    const book = verse.reference.replace(/\s+\d+.*$/, "");
    return { prompt: verse.text, answer: answerScope === "book" ? book : verse.reference, acceptedAnswers: answerScope === "book" ? [] : verse.acceptedReferences || [] };
  }
  if (card.direction === "reference-to-text") return { prompt: verse.reference, answer: verse.text, acceptedAnswers: verse.acceptedTextAnswers || [] };
  return null;
}

function loadContent() {
  const errors = [];
  const invalidCategoryIds = new Set();
  const report = (message, categoryId = null) => {
    errors.push(message);
    if (categoryId) invalidCategoryIds.add(categoryId);
  };
  const catalogPath = path.join(CONTENT_DIR, "catalog.json");
  const catalog = readJson(catalogPath);
  const categories = Array.isArray(catalog.categories) ? catalog.categories : [];
  const categoryIds = new Set();
  const categoriesById = new Map();
  const sourcesById = new Map();
  const sourceCollectionsById = new Map();
  const decksById = new Map();
  const globalCardIds = new Map();

  if (catalog.schemaVersion !== 1) report("content/catalog.json: schemaVersion debe ser 1.");
  if (!Number.isInteger(catalog.targetCards) || catalog.targetCards < 1) report("content/catalog.json: targetCards debe ser un entero positivo.");
  if (!Number.isInteger(catalog.minimumNormalCards) || catalog.minimumNormalCards < 1) report("content/catalog.json: minimumNormalCards debe ser un entero positivo.");

  const sourcesDir = path.join(CONTENT_DIR, "sources");
  if (fs.existsSync(sourcesDir)) {
    for (const filename of fs.readdirSync(sourcesDir).filter((name) => name.endsWith(".json")).sort()) {
      const filePath = path.join(sourcesDir, filename);
      try {
        const source = readJson(filePath);
        if (!isNonEmpty(source.id)) report(`${path.relative(ROOT_DIR, filePath)}: falta id.`);
        else if (sourceCollectionsById.has(source.id)) report(`ID de colección de fuentes duplicado: ${source.id}.`);
        else sourceCollectionsById.set(source.id, source);
        if (source.translation && !isNonEmpty(source.copyrightNotice)) report(`${path.relative(ROOT_DIR, filePath)}: falta copyrightNotice.`);
        for (const verse of Array.isArray(source.verses) ? source.verses : []) {
          if (!isNonEmpty(verse.id) || !isNonEmpty(verse.reference) || !isNonEmpty(verse.text)) {
            report(`${path.relative(ROOT_DIR, filePath)}: cada verso necesita id, reference y text.`);
            continue;
          }
          if (sourcesById.has(verse.id)) report(`ID de fuente duplicado: ${verse.id}.`);
          else sourcesById.set(verse.id, { ...verse, collectionId: source.id, translation: source.translation, copyrightNotice: source.copyrightNotice });
        }
      } catch (error) {
        report(`${path.relative(ROOT_DIR, filePath)}: ${error.message}`);
      }
    }
  }

  for (const category of categories) {
    const categoryId = category.id;
    const where = `categoría ${categoryId || "sin-id"}`;
    const categoryReport = (message) => report(message, categoryId);
    if (!isNonEmpty(categoryId) || !VALID_ID.test(categoryId)) categoryReport(`${where}: id debe ser un slug estable en minúsculas.`);
    if (!isNonEmpty(category.name)) categoryReport(`${where}: falta name.`);
    if (categoryIds.has(categoryId)) categoryReport(`ID de categoría duplicado: ${categoryId}.`);
    categoryIds.add(categoryId);
    categoriesById.set(categoryId, category);
    const categoryTarget = category.targetCards ?? catalog.targetCards;
    if (!Number.isInteger(categoryTarget) || categoryTarget < 1) {
      categoryReport(`${where}: targetCards no es válido.`);
    }
    if (category.minimumNormalCards !== undefined) {
      if (!Number.isInteger(category.minimumNormalCards) || category.minimumNormalCards < 1) {
        categoryReport(`${where}: minimumNormalCards debe ser un entero positivo.`);
      } else if (Number.isInteger(categoryTarget) && category.minimumNormalCards > categoryTarget) {
        categoryReport(`${where}: minimumNormalCards no puede superar targetCards.`);
      }
    }
    if (!["image", "text", "mixed"].includes(category.mode)) categoryReport(`${where}: mode debe ser image, text o mixed.`);
    if (!['gradual', 'fixed'].includes(category.difficultyMode)) categoryReport(`${where}: difficultyMode debe ser gradual o fixed.`);
    if (!["gentle", "stepped"].includes(category.progressionStyle)) categoryReport(`${where}: progressionStyle debe ser gentle o stepped.`);
    if (category.shuffleFixed !== undefined && typeof category.shuffleFixed !== "boolean") categoryReport(`${where}: shuffleFixed debe ser boolean.`);
    if (category.shuffleAllCards !== undefined && typeof category.shuffleAllCards !== "boolean") categoryReport(`${where}: shuffleAllCards debe ser boolean.`);
    if (category.activationPending !== undefined && typeof category.activationPending !== "boolean") categoryReport(`${where}: activationPending debe ser boolean.`);
    if (category.gameMode !== undefined && category.gameMode !== "free-for-all") categoryReport(`${where}: gameMode debe ser un identificador de modo válido.`);
    if (category.imagePromptPublic !== undefined && typeof category.imagePromptPublic !== "boolean") categoryReport(`${where}: imagePromptPublic debe ser boolean.`);
    if (category.imagePromptPublic && category.mode !== "image") categoryReport(`${where}: imagePromptPublic requiere mode=image.`);
    if (category.allowUnratedTail !== undefined && typeof category.allowUnratedTail !== "boolean") categoryReport(`${where}: allowUnratedTail debe ser boolean.`);
    if (category.allowUnratedTail && (category.difficultyMode !== "gradual" || category.progressionStyle !== "stepped")) categoryReport(`${where}: allowUnratedTail requiere dificultad gradual stepped.`);
    if (category.pilotOnly !== undefined && typeof category.pilotOnly !== "boolean") categoryReport(`${where}: pilotOnly debe ser boolean.`);
    if (category.sourceCollection && !sourceCollectionsById.has(category.sourceCollection)) {
      categoryReport(`${where}: no existe sourceCollection=${category.sourceCollection}.`);
    }

    if (!category.deckFile) continue;
    const deckPath = path.resolve(CONTENT_DIR, category.deckFile);
    const deckDirectory = path.dirname(deckPath);
    const deckRelative = path.relative(CONTENT_DIR, deckPath);
    if (deckRelative.startsWith("..") || path.isAbsolute(deckRelative)) {
      categoryReport(`${where}: deckFile debe permanecer dentro de content/.`);
      continue;
    }
    if (!fs.existsSync(deckPath)) {
      categoryReport(`${where}: no existe ${category.deckFile}.`);
      continue;
    }

    let deck;
    try {
      deck = readJson(deckPath);
    } catch (error) {
      categoryReport(`${category.deckFile}: ${error.message}`);
      continue;
    }
    if (deck.schemaVersion !== 1 || deck.id !== categoryId || !Array.isArray(deck.cards)) {
      categoryReport(`${category.deckFile}: esquema, id o cards no válido.`);
      continue;
    }

    const localIds = new Set();
    const localPrompts = new Set();
    const localMedia = new Set();
    const localAudio = new Set();
    let unratedTailStarted = false;
    for (const card of deck.cards) {
      const cardWhere = `${categoryId}/${card.id || "sin-id"}`;
      if (!isNonEmpty(card.id) || !VALID_ID.test(card.id)) categoryReport(`${cardWhere}: id de tarjeta no válido.`);
      if (localIds.has(card.id)) categoryReport(`ID de tarjeta duplicado en ${categoryId}: ${card.id}.`);
      localIds.add(card.id);
      if (globalCardIds.has(card.id)) {
        const previousCategoryId = globalCardIds.get(card.id);
        categoryReport(`ID de tarjeta duplicado: ${card.id}.`);
        invalidCategoryIds.add(previousCategoryId);
      } else {
        globalCardIds.set(card.id, categoryId);
      }
      if (!["image", "text", "audio"].includes(card.type)) categoryReport(`${cardWhere}: type debe ser image, text o audio.`);
      if (card.type !== "audio" && category.mode !== "mixed" && card.type !== category.mode) categoryReport(`${cardWhere}: type no coincide con mode=${category.mode}.`);

      let effectivePrompt = card.prompt;
      let effectiveAnswer = card.answer;
      let effectiveAcceptedAnswers = card.acceptedAnswers || [];
      if (card.sourceId) {
        const resolved = resolveVerseCard(card, sourcesById, { answerScope: category.answerScope || null });
        if (!resolved) categoryReport(`${cardWhere}: sourceId o direction no se puede resolver.`);
        else ({ prompt: effectivePrompt, answer: effectiveAnswer, acceptedAnswers: effectiveAcceptedAnswers } = resolved);
      }
      if (!isNonEmpty(effectiveAnswer)) categoryReport(`${cardWhere}: falta una respuesta.`);
      if (card.prompt !== undefined && !isNonEmpty(card.prompt)) categoryReport(`${cardWhere}: prompt debe ser texto no vacío.`);
      if (category.imagePromptPublic && card.type === "image" && !isNonEmpty(card.prompt)) categoryReport(`${cardWhere}: la categoría requiere una pista pública en cada imagen.`);
      if (card.reference !== undefined && (card.type !== "text" || !isNonEmpty(card.reference))) categoryReport(`${cardWhere}: reference solo se admite como texto privado en tarjetas de texto.`);
      if (!Array.isArray(effectiveAcceptedAnswers) || effectiveAcceptedAnswers.some((answer) => !isNonEmpty(answer))) {
        categoryReport(`${cardWhere}: acceptedAnswers debe ser una lista de respuestas alternativas no vacías.`);
      }
      if (card.type === "text") {
        if (!isNonEmpty(effectivePrompt)) categoryReport(`${cardWhere}: falta el prompt de texto.`);
        else {
          const promptKey = effectivePrompt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").replace(/\s+/g, " ").trim();
          if (localPrompts.has(promptKey)) categoryReport(`${cardWhere}: prompt duplicado dentro del mazo.`);
          localPrompts.add(promptKey);
          if (categoryId === "palabras-incompletas") {
            const promptLetters = Array.from(effectivePrompt);
            const answerLetters = Array.from(effectiveAnswer || "");
            const missing = promptLetters.reduce((positions, letter, index) => letter === "_" ? [...positions, index] : positions, []);
            const expectedMissing = card.difficulty === "easy" ? [1] : card.difficulty === "medium" ? [2] : [2, 3];
            if (!expectedMissing.includes(missing.length)) categoryReport(`${cardWhere}: la dificultad ${card.difficulty} no tiene el número de letras ocultas esperado.`);
            if (promptLetters.length !== answerLetters.length || promptLetters.some((letter, index) => letter !== "_" && letter !== answerLetters[index])) {
              categoryReport(`${cardWhere}: la máscara no corresponde exactamente con la respuesta.`);
            }
          }
          if (categoryId === "operaciones-matematicas") {
            const operators = effectivePrompt.match(/[+−×÷]/g) || [];
            const operands = (effectivePrompt.match(/\d+/g) || []).map(Number);
            if (operators.length !== 1 || /[()]/.test(effectivePrompt)) categoryReport(`${cardWhere}: las operaciones piloto deben tener una sola etapa y no usar paréntesis.`);
            if (operands.some((operand) => operand > 2000)) categoryReport(`${cardWhere}: los operandos matemáticos deben ser menores o iguales a 2000.`);
            const mathError = validateMathCard({ prompt: effectivePrompt, answer: effectiveAnswer });
            if (mathError) categoryReport(`${cardWhere}: ${mathError}.`);
          }
        }
      }
      if (card.type === "audio") {
        const filename = card.audioFile;
        const audioPath = typeof filename === "string" ? path.resolve(deckDirectory, filename) : "";
        const audioRelative = audioPath ? path.relative(deckDirectory, audioPath) : "";
        const safeAudioName = isNonEmpty(filename) && filename === path.basename(filename) && !audioRelative.startsWith("..") && !path.isAbsolute(audioRelative) && /\.(?:mp3|wav|ogg|m4a)$/i.test(filename);
        const audioExistsLocally = Boolean(safeAudioName && audioPath && fs.existsSync(audioPath) && fs.statSync(audioPath).isFile());
        if (!safeAudioName || (!audioExistsLocally && !NETLIFY_STATIC_MEDIA)) {
          categoryReport(`${cardWhere}: audioFile debe ser un archivo de audio local dentro del mazo.`);
        } else if (audioExistsLocally) {
          const canonicalAudioPath = fs.realpathSync(audioPath).toLocaleLowerCase("en");
          if (localAudio.has(canonicalAudioPath)) categoryReport(`${cardWhere}: el mismo archivo de audio aparece más de una vez en este mazo.`);
          localAudio.add(canonicalAudioPath);
        }
        if (!isNonEmpty(card.title)) categoryReport(`${cardWhere}: las tarjetas de audio requieren title.`);
        if (card.artist !== undefined && typeof card.artist !== "string") categoryReport(`${cardWhere}: artist debe ser texto.`);
      }
      if (card.type === "image") {
        if (!isNonEmpty(card.image) || !VALID_IMAGE.test(card.image)) {
          categoryReport(`${cardWhere}: image debe ser una ruta local /media/... con nombre neutro.`);
        } else {
          const encodedImageParts = card.image.slice("/media/".length).split("/");
          let imageParts;
          try {
            imageParts = encodedImageParts.map((part) => decodeURIComponent(part));
          } catch {
            imageParts = [];
          }
          const categoryScoped = imageParts.length > 1;
          const unsafeImagePart = imageParts.length === 0 || imageParts.some((part) => !part || part === "." || part === ".." || /[\\/\0]/.test(part));
          const imagePath = categoryScoped
            ? path.resolve(deckDirectory, ...imageParts.slice(1))
            : path.resolve(PUBLIC_DIR, "media", ...imageParts);
          const allowedRoot = categoryScoped
            ? deckDirectory
            : path.resolve(PUBLIC_DIR, "media");
          const imageRelative = path.relative(allowedRoot, imagePath);
          const imageExistsLocally = fs.existsSync(imagePath);
          if (unsafeImagePart || (categoryScoped && imageParts[0] !== categoryId) || imageRelative.startsWith("..") || path.isAbsolute(imageRelative) || (!imageExistsLocally && !NETLIFY_STATIC_MEDIA)) {
            categoryReport(`${cardWhere}: no existe el archivo local ${card.image}.`);
          } else {
            const canonicalImagePath = imageExistsLocally
              ? fs.realpathSync(imagePath).toLocaleLowerCase("en")
              : imagePath.toLocaleLowerCase("en");
            if (localMedia.has(canonicalImagePath)) categoryReport(`${cardWhere}: el mismo archivo de imagen aparece más de una vez en este mazo.`);
            localMedia.add(canonicalImagePath);
          }
        }
      }
      if (category.difficultyMode === "gradual") {
        if (DIFFICULTIES.has(card.difficulty)) {
          if (category.allowUnratedTail && unratedTailStarted) categoryReport(`${cardWhere}: las tarjetas con dificultad deben preceder a la cola sin nivel.`);
        } else if (category.allowUnratedTail && card.difficulty === undefined) {
          unratedTailStarted = true;
        } else {
          categoryReport(`${cardWhere}: difficulty debe ser easy, medium o hard en un mazo gradual.`);
        }
      }
      if (card.year !== undefined && !Number.isInteger(card.year)) categoryReport(`${cardWhere}: year debe ser un entero.`);
      if (card.yearContext !== undefined && !isNonEmpty(card.yearContext)) categoryReport(`${cardWhere}: yearContext debe explicar qué fecha representa.`);
    }

    const target = category.targetCards ?? catalog.targetCards;
    if (deck.cards.length > 0 && deck.cards.length < target && !category.pilotAllowed) {
      categoryReport(`${category.deckFile}: tiene ${deck.cards.length}/${target}; marque pilotAllowed o complete el mazo.`);
    }
    if (category.pilotAllowed && categoryId === "operaciones-matematicas" && !isNonEmpty(deck.generator?.seed)) {
      categoryReport(`${category.deckFile}: el piloto matemático debe conservar la semilla del generador.`);
    }
    decksById.set(categoryId, deck);
  }

  return { catalog, categories, categoriesById, decksById, sourcesById, errors, invalidCategoryIds };
}

module.exports = { CONTENT_DIR, PUBLIC_DIR, SOUNDS_DIR, loadContent, resolveVerseCard };
