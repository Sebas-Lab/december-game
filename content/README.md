# Esquema de contenido

`catalog.json` es el índice de las 55 categorías activas. Su campo `section` organiza el selector en encabezados visuales no seleccionables. El `deckFile` de cada categoría apunta a `cards.json`; algunas rutas de carpeta conservan nombres históricos distintos del ID. No cambies los IDs de categoría ni reutilices IDs de tarjetas: el registro local de uso los conserva entre duelos y reinicios. Las categorías retiradas siguen conservadas en archivos fuera del catálogo activo.

Las carpetas sin contenido incluyen un `cards.json` vacío listo para completar. Dentro de `cards.json`, agrega tarjetas al array `cards`; no crees un JSON distinto por tarjeta. Una categoría con `activationPending: true` conserva contenido preparado, pero el servidor la mantiene fuera de Normal y Prueba hasta que exista un modo compatible.

Ejemplo visual:

```json
{
  "id": "personajes-marvel-005",
  "type": "image",
  "image": "/media/personajes-marvel/asset-005.webp",
  "alt": "Imagen de un personaje de Marvel",
  "answer": "Respuesta que no se revela antes de pulsar Correcto",
  "acceptedAnswers": ["Otra respuesta oral aceptada"],
  "difficulty": "easy",
  "year": 1990,
  "yearContext": "Año de estreno de la adaptación representada",
  "source": { "origin": "URL o procedencia", "author": "Autor si se conoce", "license": "Licencia y atribución" }
}
```

Las tarjetas visuales pueden incluir un `prompt` público para explicar qué debe responder el jugador cuando la categoría tiene `imagePromptPublic: true`. El estado público recibe la imagen y esa pista, nunca `answer` ni `acceptedAnswers`; el panel privado del anfitrión conserva la respuesta completa.

Ejemplo de texto:

```json
{
  "id": "refranes-dichos-incompletos-001",
  "type": "text",
  "prompt": "A quien madruga…",
  "answer": "Dios le ayuda",
  "acceptedAnswers": ["Dios le ayuda"],
  "difficulty": "easy"
}
```

Las tarjetas de audio usan `type: "audio"`, `audioFile`, `title`, `answer` y, cuando corresponde, `artist`; pueden iniciar en cualquiera de los tres modos mediante `gameMode` (`duel`, `free-for-all` o `attempts`). El `gameMode` heredado en una categoría solo condiciona la compatibilidad con solicitudes antiguas que envían `mode`. Los MP3 y M4A se publican como archivos estáticos neutrales `/audio/<category-id>/track-NNN.<extensión>`, fuera del paquete del servidor. La pantalla espera la reproducción y los eventos identifican cada partida, clip y pestaña; Repetir conserva el tiempo restante en 1 vs 1.

Las tarjetas de Himnos usan `title` como dato privado, `prompt` como texto público y `answer` como continuación privada; el host recibe y muestra solo la estrofa que deben adivinar. La pantalla pública conserva los saltos de línea y, al revelar, sustituye los espacios por la continuación sin mostrar un popup. Las tarjetas de Versículos bíblicos usan `sourceId` y `direction`; el texto y la referencia viven en `sources/versiculos-rvr1960.json`. El texto original se conserva como pista y `answerScope: "book"` limita la respuesta al nombre del libro, sin capítulo ni número. No copies el versículo dentro del mazo.

Los mazos incompletos que permiten ensayos usan `pilotAllowed`; `pilotOnly` reserva una categoría exclusivamente para **Prueba**. En Normal se necesitan por defecto al menos 40 tarjetas disponibles. Una excepción explícita y poco común puede definir `minimumNormalCards` en la categoría y fijar `targetCards` al mismo valor; el mínimo global no cambia y la excepción solo afecta a esa categoría. Usa esta excepción únicamente cuando el mazo tenga un límite inherente de contenido. En `difficultyMode: "gradual"`, `difficulty` debe ser `easy`, `medium` o `hard`. En `stepped` se agota cada nivel antes del siguiente y se mezclan las tarjetas dentro del nivel. Una categoría `allowUnratedTail: true` puede conservar esas tarjetas graduadas y colocar al final una cola de tarjetas sin dificultad; el orden de esa cola se preserva y aparece solo después de hard, sin asignarles un nivel inventado. `difficultyMode: "fixed"` no asigna niveles; conserva el orden aprobado/documentado salvo que `shuffleFixed: true` solicite mezclar al iniciar. Ninguna dificultad se envía a la pantalla pública. `year` y `yearContext` son opcionales; registra si el año es de estreno, aparición, fabricación, etc.

Después de editar datos:

1. Guarda cada imagen de uso exclusivo dentro de `content/decks/<category-id>/` junto a `cards.json`. Usa nombres neutrales como `asset-001.png` que no revelen la respuesta; registra el mapeo entre nombre original, respuesta y procedencia en `FUENTES.md`. En `image`, usa `/media/<category-id>/<archivo>`. Si una imagen se comparte entre categorías, guárdala en `public/media/` y usa `/media/<archivo>`. El servidor decodifica la ruta de forma segura y entrega las imágenes sin publicar los JSON.
2. Ejecuta `npm run validate-content` para revisar esquema, IDs, referencias, dificultades, rutas y archivos locales.
3. No repitas el mismo archivo de imagen dentro de un mazo; el validador lo detecta por ruta real. Reutilizarlo entre categorías sí está permitido.
4. Para revisar imágenes, ejecuta `npm run generate:sheet -- <category-id>` y comprueba la hoja interna con respuestas.
5. Si se agrega una categoría, crea su `cards.json` en `content/decks/<id>/` y agrega una entrada con su ID estable, `deckFile`, modo de contenido, dificultad y `targetCards` a `content/catalog.json`. Conserva las fuentes/licencias en `FUENTES.md`; no inventes tarjetas para completar una meta.
6. Antes del commit, ejecuta `npm test` y `node scripts/prepare-netlify-deploy.js --check`. La comprobación de Netlify no reconstruye ni copia los medios a `dist/netlify`.
7. Solo aumenta `targetCards`/marca un mazo como listo cuando el recuento y la revisión sean suficientes. Las fuentes sin usar o pendientes se conservan fuera de las rutas servidas en `assets/deck-source-originals/`; su presencia allí no las convierte en tarjetas aprobadas.

El archivo ignorado `data/deck-usage.json` no se limpia al iniciar otro duelo. Para reiniciar, selecciona el mazo en el panel privado y usa su control de reinicio; el diálogo resume el cambio y la API solo admite el reinicio autenticado con el servidor en espera. Solo se vacía el historial de esa categoría.
