# December Game

Juego web local con pantalla pública y panel del anfitrión; ofrece 1 vs 1, Batalla por equipos, Por intentos, Arena y una base local de DLE (LoLdle, PokémonDle y BibliaDle).

## Ejecutar

Requiere Node.js. Desde la raíz del proyecto:

```bash
npm start
```

El servidor muestra las URLs de la pantalla pública (`/principalscreen`) y del panel del anfitrión (`/host`). En ejecución local, el panel requiere el enlace con clave que imprime el servidor; esa clave cambia al reiniciarlo. Para abrir las vistas desde otros dispositivos, usa las direcciones LAN que aparecen en la consola. `/` y `/screen` siguen disponibles como alias de la pantalla pública.

## Contenido

- `content/catalog.json` es el catálogo estable de las 55 categorías activas, ordenadas por secciones visuales. Las tarjetas van en `content/decks/<id-de-categoría>/cards.json`; cada categoría tiene su plantilla de mazo.
- `content/sources/` guarda fuentes compartidas. Las dos direcciones bíblicas referencian el mismo registro RVR1960.
- `content/decks/<id-de-categoría>/` contiene `cards.json` y las imágenes exclusivas de esa categoría; las compartidas van en `public/media/`. El servidor sirve ambos tipos de ruta `/media/...` sin exponer los JSON.
- `npm run validate-content` comprueba IDs, respuestas, fuentes y archivos locales. `npm run generate:math` genera el lote matemático determinista en `content/decks/operaciones-matematicas/cards.json`; para ampliarlo a 80: `npm run generate:math -- --count=80`.
- `npm run generate:sheet -- personajes-marvel` genera una hoja SVG de miniaturas con respuestas para revisión interna; no la publiques junto al contenido público.
- El modo **Normal** requiere 40 tarjetas disponibles. Las categorías con contenido parcial conservan su disponibilidad según el recuento real; una marca de piloto no las vuelve exclusivas de **Prueba** si no son `pilotOnly`. Las categorías sin tarjetas muestran su estado y no se pueden iniciar en Normal.
- Los mazos graduales avanzan en orden estricto: primero agotan `easy`, luego `medium` y al final `hard`. Los mazos fijos conservan su orden aprobado o mezclan al inicio si `shuffleFixed` está habilitado; las etiquetas de dificultad no aparecen al público.
- **Ver mazos** abre una pantalla privada con total/usadas/disponibles, tarjetas y el reinicio individual.

## Uso de tarjetas y publicación

`data/deck-usage.json` conserva los IDs usados por categoría. Es un archivo local ignorado por Git: iniciar otro duelo, recargar una pantalla o reiniciar el servidor no lo limpia. Haz una copia de seguridad si se cambia de equipo; borrar ese archivo equivale a borrar el registro de uso. En **Ver mazos**, fuera de una partida activa, el anfitrión puede reiniciar solo la categoría seleccionada. El diálogo presenta nombre y recuentos, enfoca Cancelar primero y exige confirmación explícita.

El archivo `content/sources/versiculos-rvr1960.json` conserva el aviso: “Texto bíblico: Reina-Valera 1960 ® © Sociedades Bíblicas en América Latina, 1960.” Las condiciones oficiales para publicación pública siguen pendientes de verificación. La autoría y las licencias de redistribución de los lotes de imágenes de Marvel, DC y televisión/animación tampoco están verificadas; no publicar esos materiales hasta confirmar los permisos.

## DLE

DLE se controla desde `/dle` en el dispositivo del host. Los participantes dicen las respuestas en voz alta; el host organiza quién habla por fuera de la aplicación y registra cada intento. LoLdle y PokémonDle publican comparaciones de atributos; BibliaDle publica pistas progresivas. El primer acierto revela la solución y termina el reto. DLE no crea sala ni QR, y no guarda participantes, equipos, turnos o puntuación. `content/dle/datasets.json` contiene **tres registros de prueba por juego**, no las bases finales; las metas previstas son 60 para LoLdle/PokémonDle y 40 (ampliable a 60) para BibliaDle.

## Sonido

El servidor es la fuente de verdad para `gameMode`: `duel` (1 vs 1), `free-for-all` (Batalla por equipos) y `attempts` (Por intentos). Arena abre su flujo multijugador independiente desde el mismo selector y no modifica esos identificadores. El host conserva los valores de cada modo al cambiar la selección. Por intentos usa `maxAttempts` (predeterminado 2) y `pointsToWin` (predeterminado 7). `POST /api/action` admite `correct`, `pass`, `wrong`, `repeat-audio`, `retry-image` y `end-game`; las acciones críticas llevan `actionId` para hacer idempotentes los reintentos. La API mantiene compatibilidad con el campo heredado `mode` en clientes anteriores.

Los relojes y los cambios de turno se sincronizan desde el servidor. En 1 vs 1 el tiempo se pausa durante el countdown, mientras se escucha el audio y durante la carga/decodificación de imágenes; los eventos de medios se identifican por partida y tarjeta para descartar avisos atrasados. Si falla una imagen, el host puede reintentarla o pasar sin consumir tiempo de carga. Los clips de audio pueden repetirse sin perder el tiempo conservado, no se superponen entre tarjetas y usan `/api/audio-playback` para sincronizar la pantalla pública y el host.

La pantalla pública sirve `sounds/duel_song.mp3`, `sounds/correct_answer.mp3`, `sounds/wrong_answer.mp3` y `sounds/end_round.mp3` (MPEG Layer III, 44.1 kHz, estéreo). La música ambiente se pausa para Canciones y Sonidos Populares; se conservan los efectos de acierto, fallo y fin de partida. Las pistas, tarjetas y respuestas siguen ocultas en el servidor hasta el momento de su revelación.

## Despliegue temporal en Netlify Server

El proyecto está preparado para **Netlify Server** (no solo alojamiento estático). `netlify/server/index.mjs` exporta el servidor HTTP actual para conservar el estado en memoria y la comunicación por sondeo entre anfitrión y pantalla. `netlify.toml` publica el contenido estático desde `dist/netlify`, incluye el catálogo/mazos JSON y el sonido en el servidor, y limita la escala a un máximo de una instancia.

Antes de desplegar, el comando de compilación valida el contenido, ejecuta las pruebas y genera `dist/netlify` con copias estáticas de las imágenes referenciadas y los 150 clips actuales de Canciones/Sonidos Populares (MP3 y M4A) bajo rutas neutrales `/audio/<category-id>/track-NNN.<extensión>`. Los originales permanecen en `content/decks/`; los clips de las categorías se copian únicamente al sitio estático, no al paquete del servidor. Ejecuta `node scripts/prepare-netlify-deploy.js --check` para validar rutas y medios sin reconstruir ni copiar `dist/netlify`. `dist/` está ignorado por Git.

En el despliegue temporal, el enlace del anfitrión es público y el uso de tarjetas solo se conserva en memoria. No se lee ni se escribe `data/deck-usage.json`; la partida y las tarjetas usadas se pierden si Netlify detiene o reinicia la instancia. La configuración usa Node.js 24, una instancia `small`, `max = 1` y `min = 0`; durante Netlify Server Early Access, la instancia puede apagarse tras cinco minutos sin solicitudes.

Tras publicar, la pantalla es `https://<sitio>.netlify.app/principalscreen` y el panel público `https://<sitio>.netlify.app/host`. Ambas pestañas muestran “Juego diciembre” y usan `public/favicon.png`, generado desde `favicon_december_game.png`. Al terminar la prueba, elimina el sitio o el despliegue de Netlify. La configuración no toca dominios personalizados: Netlify asigna la URL `.netlify.app` del sitio.
