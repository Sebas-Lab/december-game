# Esquema de contenido

`catalog.json` es el índice de las 60 categorías. Cada carpeta usa el ID permanente como nombre: `content/decks/<category-id>/cards.json`. El `deckFile` del catálogo apunta a ese archivo. No cambies los IDs de categoría ni reutilices IDs de tarjetas: el registro local de uso los conserva entre duelos y reinicios.

Las 60 carpetas ya están creadas. Las que todavía no tienen contenido incluyen un `cards.json` vacío listo para completar. Dentro de `cards.json`, agrega tarjetas al array `cards`; no crees un JSON distinto por tarjeta.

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

Las tarjetas bíblicas usan `sourceId` y `direction` en sus dos mazos; el texto y la referencia viven una sola vez en `sources/versiculos-rvr1960.json`. No copies el versículo dentro de ambos mazos.

Los mazos incompletos que permiten ensayos usan `pilotAllowed`; `pilotOnly` reserva una categoría exclusivamente para **Prueba**. En Normal se necesitan por defecto al menos 40 tarjetas disponibles. Una excepción explícita y poco común puede definir `minimumNormalCards` en la categoría y fijar `targetCards` al mismo valor; el mínimo global no cambia y la excepción solo afecta a esa categoría. Usa esta excepción únicamente cuando el mazo tenga un límite inherente de contenido. `difficulty` debe ser `easy`, `medium` o `hard`. Todas las categorías activas están configuradas en `stepped`: se agotan todas las tarjetas fáciles antes de pasar a las medias, y todas las medias antes de las difíciles. Dentro del nivel actual, la tarjeta se elige al azar. `gentle` sigue disponible para configuraciones futuras, pero no está asignado en el catálogo actual. Ninguna dificultad se envía a la pantalla pública. `year` y `yearContext` son opcionales; registra si el año es de estreno, aparición, fabricación, etc.

Después de editar datos:

1. Guarda cada imagen de uso exclusivo dentro de `content/decks/<category-id>/` junto a `cards.json`. Usa nombres neutrales como `asset-001.png` que no revelen la respuesta; registra el mapeo entre nombre original, respuesta y procedencia en `FUENTES.md`. En `image`, usa `/media/<category-id>/<archivo>`. Si una imagen se comparte entre categorías, guárdala en `public/media/` y usa `/media/<archivo>`. El servidor decodifica la ruta de forma segura y entrega las imágenes sin publicar los JSON.
2. Ejecuta `npm run validate-content`.
3. No repitas el mismo archivo de imagen dentro de un mazo; el validador lo detecta por ruta real. Reutilizarlo entre categorías sí está permitido.
4. Para revisar imágenes, ejecuta `npm run generate:sheet -- <category-id>` y comprueba la hoja interna con respuestas.
5. Solo aumenta `targetCards`/marca un mazo como listo cuando el recuento y la revisión sean suficientes.

El archivo ignorado `data/deck-usage.json` no se limpia al iniciar otro duelo. Para reiniciar, selecciona el mazo en el panel privado y usa su control de reinicio; el diálogo resume el cambio y la API solo admite el reinicio autenticado con el servidor en espera. Solo se vacía el historial de esa categoría.
