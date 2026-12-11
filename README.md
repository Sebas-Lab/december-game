# December Game

Juego web local para dos participantes, con pantalla pública y panel privado del anfitrión.

## Ejecutar

Requiere Node.js. Desde la raíz del proyecto:

```bash
npm start
```

El servidor muestra las URLs de la pantalla pública (`/principalscreen`) y del panel del anfitrión (`/host`). En ejecución local, el panel requiere el enlace con clave que imprime el servidor; esa clave cambia al reiniciarlo. Para abrir las vistas desde otros dispositivos, usa las direcciones LAN que aparecen en la consola. `/` y `/screen` siguen disponibles como alias de la pantalla pública.

## Contenido

- `content/catalog.json` es el catálogo estable de las 61 categorías. Las tarjetas van en `content/decks/<id-de-categoría>/cards.json`; ya están preparadas las 61 carpetas con sus plantillas vacías.
- `content/sources/` guarda fuentes compartidas. Las dos direcciones bíblicas referencian el mismo registro RVR1960.
- `content/decks/<id-de-categoría>/` contiene `cards.json` y las imágenes exclusivas de esa categoría; las compartidas van en `public/media/`. El servidor sirve ambos tipos de ruta `/media/...` sin exponer los JSON.
- `npm run validate-content` comprueba IDs, respuestas, fuentes y archivos locales. `npm run generate:math` genera el lote matemático determinista en `content/decks/operaciones-matematicas/cards.json`; para ampliarlo a 80: `npm run generate:math -- --count=80`.
- `npm run generate:sheet -- personajes-marvel` genera una hoja SVG de miniaturas con respuestas para revisión interna; no la publiques junto al contenido público.
- El modo **Normal** requiere 40 tarjetas disponibles; los mazos piloto actuales solo se inician desde **Prueba**, claramente marcada en el panel y la pantalla pública. Las categorías no listas muestran su estado y no se pueden iniciar en Normal.
- Todas las categorías avanzan por dificultad en orden estricto: primero agotan `easy`, luego `medium` y al final `hard`. Dentro de cada nivel, la tarjeta se elige al azar; las etiquetas no aparecen al público.
- **Ver mazos** abre una pantalla privada con total/usadas/disponibles, tarjetas y el reinicio individual.

## Uso de tarjetas y publicación

`data/deck-usage.json` conserva los IDs usados por categoría. Es un archivo local ignorado por Git: iniciar otro duelo, recargar una pantalla o reiniciar el servidor no lo limpia. Haz una copia de seguridad si se cambia de equipo; borrar ese archivo equivale a borrar el registro de uso. En **Ver mazos**, fuera de una partida activa, el anfitrión puede reiniciar solo la categoría seleccionada. El diálogo presenta nombre y recuentos, enfoca Cancelar primero y exige confirmación explícita.

El archivo `content/sources/versiculos-rvr1960.json` conserva el aviso: “Texto bíblico: Reina-Valera 1960 ® © Sociedades Bíblicas en América Latina, 1960.” Las condiciones oficiales para publicación pública siguen pendientes de verificación. Las imágenes Marvel actuales también tienen licencia/procedencia sin verificar; no publicar el contenido hasta revisarlas.

## Sonido

La pantalla pública sirve `sounds/duel_song.mp3`, `sounds/correct_answer.mp3`, `sounds/wrong_answer.mp3` y `sounds/end_round.mp3` (MPEG Layer III, 44.1 kHz, estéreo). `duel_song` hace loop durante el duelo; `correct_answer` suena al revelar una respuesta correcta, `wrong_answer` al pulsar **Pasar** y `end_round` al terminar por tiempo. Hay un control discreto de altavoz en espera para desbloquear audio con un toque; si Chrome bloquea la reproducción, se expande a **Activar sonido**. El juego sigue funcionando sin audio.

## Despliegue temporal en Netlify Server

El proyecto está preparado para **Netlify Server** (no solo alojamiento estático). `netlify/server/index.mjs` exporta el servidor HTTP actual para conservar el estado en memoria y la comunicación por sondeo entre anfitrión y pantalla. `netlify.toml` publica el contenido estático desde `dist/netlify`, incluye el catálogo/mazos JSON y el sonido en el servidor, y limita la escala a un máximo de una instancia.

Antes de desplegar, el comando de compilación valida el contenido, ejecuta las pruebas y genera `dist/netlify` con copias estáticas de todas las imágenes referenciadas por las tarjetas. Las imágenes fuente permanecen en `content/decks/`; no se copian al paquete del servidor. `dist/` está ignorado por Git.

En el despliegue temporal, el enlace del anfitrión es público y el uso de tarjetas solo se conserva en memoria. No se lee ni se escribe `data/deck-usage.json`; la partida y las tarjetas usadas se pierden si Netlify detiene o reinicia la instancia. La configuración usa Node.js 24, una instancia `small`, `max = 1` y `min = 0`; durante Netlify Server Early Access, la instancia puede apagarse tras cinco minutos sin solicitudes.

Tras publicar, la pantalla es `https://<sitio>.netlify.app/principalscreen` y el panel público `https://<sitio>.netlify.app/host`. Ambas pestañas muestran “Juego diciembre” y usan `public/favicon.png`, generado desde `favicon_december_game.png`. Al terminar la prueba, elimina el sitio o el despliegue de Netlify. La configuración no toca dominios personalizados: Netlify asigna la URL `.netlify.app` del sitio.
