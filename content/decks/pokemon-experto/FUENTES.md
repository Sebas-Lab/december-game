# Pokémon Experto — fuentes y verificación

Integradas exactamente 50 tarjetas según el listado definitivo del usuario, en el mismo orden. Se excluyeron Nidoran macho y hembra; Seel (tarjeta 17) y Goldeen (tarjeta 18) son sus reemplazos. Cada imagen corresponde al Pokémon inicial indicado por su archivo de origen; se revisó visualmente el lote completo, incluyendo etapas intermedias. Los originales se preservan en `assets/deck-source-originals/pokemon-experto/`; los recursos activos usan nombres neutrales.

## Verificación de evoluciones

El 2026-12-16 se consultaron en PokéAPI los endpoints de especie y cadena evolutiva para las tarjetas 001–050; se verificaron especie, destino y nivel. En las tarjetas 051–080 también se verificaron especie, destino y nivel. Las respuestas se conservan privadas y ahora muestran siempre el Pokémon, su evolución siguiente y el nivel o método comprobado.

No se encontraron discrepancias con el listado definitivo.

| # | Pokémon inicial | Evoluciona a | Nivel | Imagen pública neutral | Fuente PokéAPI |
|---:|---|---|---:|---|---|
| 01 | Bulbasaur | Ivysaur | 16 | `asset-001.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/1/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/1/) |
| 02 | Ivysaur | Venusaur | 32 | `asset-002.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/2/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/1/) |
| 03 | Charmander | Charmeleon | 16 | `asset-003.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/4/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/2/) |
| 04 | Charmeleon | Charizard | 36 | `asset-004.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/5/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/2/) |
| 05 | Squirtle | Wartortle | 16 | `asset-005.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/7/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/3/) |
| 06 | Wartortle | Blastoise | 36 | `asset-006.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/8/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/3/) |
| 07 | Caterpie | Metapod | 7 | `asset-007.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/10/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/4/) |
| 08 | Metapod | Butterfree | 10 | `asset-008.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/11/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/4/) |
| 09 | Weedle | Kakuna | 7 | `asset-009.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/13/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/5/) |
| 10 | Kakuna | Beedrill | 10 | `asset-010.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/14/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/5/) |
| 11 | Pidgey | Pidgeotto | 18 | `asset-011.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/16/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/6/) |
| 12 | Pidgeotto | Pidgeot | 36 | `asset-012.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/17/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/6/) |
| 13 | Rattata | Raticate | 20 | `asset-013.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/19/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/7/) |
| 14 | Spearow | Fearow | 20 | `asset-014.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/21/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/8/) |
| 15 | Ekans | Arbok | 22 | `asset-015.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/23/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/9/) |
| 16 | Sandshrew | Sandslash | 22 | `asset-016.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/27/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/11/) |
| 17 | Seel | Dewgong | 34 | `asset-017.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/86/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/37/) |
| 18 | Goldeen | Seaking | 33 | `asset-018.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/118/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/55/) |
| 19 | Zubat | Golbat | 22 | `asset-019.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/41/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/17/) |
| 20 | Oddish | Gloom | 21 | `asset-020.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/43/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/18/) |
| 21 | Paras | Parasect | 24 | `asset-021.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/46/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/19/) |
| 22 | Venonat | Venomoth | 31 | `asset-022.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/48/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/20/) |
| 23 | Diglett | Dugtrio | 26 | `asset-023.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/50/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/21/) |
| 24 | Meowth | Persian | 28 | `asset-024.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/52/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/22/) |
| 25 | Psyduck | Golduck | 33 | `asset-025.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/54/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/23/) |
| 26 | Mankey | Primeape | 28 | `asset-026.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/56/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/24/) |
| 27 | Poliwag | Poliwhirl | 25 | `asset-027.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/60/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/26/) |
| 28 | Abra | Kadabra | 16 | `asset-028.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/63/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/27/) |
| 29 | Machop | Machoke | 28 | `asset-029.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/66/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/28/) |
| 30 | Bellsprout | Weepinbell | 21 | `asset-030.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/69/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/29/) |
| 31 | Tentacool | Tentacruel | 30 | `asset-031.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/72/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/30/) |
| 32 | Geodude | Graveler | 25 | `asset-032.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/74/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/31/) |
| 33 | Ponyta | Rapidash | 40 | `asset-033.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/77/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/32/) |
| 34 | Slowpoke | Slowbro | 37 | `asset-034.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/79/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/33/) |
| 35 | Magnemite | Magneton | 30 | `asset-035.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/81/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/34/) |
| 36 | Doduo | Dodrio | 31 | `asset-036.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/84/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/36/) |
| 37 | Grimer | Muk | 38 | `asset-037.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/88/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/38/) |
| 38 | Gastly | Haunter | 25 | `asset-038.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/92/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/40/) |
| 39 | Drowzee | Hypno | 26 | `asset-039.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/96/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/42/) |
| 40 | Krabby | Kingler | 28 | `asset-040.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/98/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/43/) |
| 41 | Voltorb | Electrode | 30 | `asset-041.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/100/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/44/) |
| 42 | Cubone | Marowak | 28 | `asset-042.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/104/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/46/) |
| 43 | Koffing | Weezing | 35 | `asset-043.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/109/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/49/) |
| 44 | Rhyhorn | Rhydon | 42 | `asset-044.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/111/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/50/) |
| 45 | Horsea | Seadra | 32 | `asset-045.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/116/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/54/) |
| 46 | Magikarp | Gyarados | 20 | `asset-046.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/129/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/64/) |
| 47 | Omanyte | Omastar | 40 | `asset-047.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/138/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/69/) |
| 48 | Kabuto | Kabutops | 40 | `asset-048.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/140/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/70/) |
| 49 | Dratini | Dragonair | 30 | `asset-049.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/147/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/76/) |
| 50 | Dragonair | Dragonite | 55 | `asset-050.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/148/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/76/) |

## Permisos de imágenes

Las imágenes fueron proporcionadas por el usuario. Autoría y permisos/licencia de redistribución no están indicados ni verificados; no publicar el mazo hasta confirmar derechos.


## Integración de las tarjetas 051–080

Se conservaron las 50 tarjetas iniciales con sus IDs, especies e imágenes. Se añadieron 30 imágenes proporcionadas por el usuario y se conservaron sus originales en `assets/deck-source-originals/pokemon-experto/`; las rutas activas son neutrales. Las imágenes se revisaron visualmente: Wooper es la forma original de Johto y Zigzagoon la forma de Hoenn. Se consultó PokéAPI para verificar las especies, las cadenas y los niveles de evolución. Para Cyndaquil se usa nivel 14 (Pokémon Gold/Silver); PokéAPI también documenta 17 para juegos posteriores.

| # | Pokémon mostrado | Evoluciona a | Nivel | Imagen pública | Fuente PokéAPI |
|---:|---|---|---:|---|---|
| 051 | Chikorita | Bayleef | 16 | `asset-051.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/152/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/79/) |
| 052 | Bayleef | Meganium | 32 | `asset-052.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/153/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/79/) |
| 053 | Cyndaquil | Quilava | 14 | `asset-053.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/155/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/80/) |
| 054 | Quilava | Typhlosion | 36 | `asset-054.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/156/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/80/) |
| 055 | Totodile | Croconaw | 18 | `asset-055.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/158/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/81/) |
| 056 | Croconaw | Feraligatr | 30 | `asset-056.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/159/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/81/) |
| 057 | Sentret | Furret | 15 | `asset-057.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/161/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/82/) |
| 058 | Hoothoot | Noctowl | 20 | `asset-058.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/163/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/83/) |
| 059 | Ledyba | Ledian | 18 | `asset-059.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/165/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/84/) |
| 060 | Spinarak | Ariados | 22 | `asset-060.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/167/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/85/) |
| 061 | Mareep | Flaaffy | 15 | `asset-061.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/179/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/89/) |
| 062 | Flaaffy | Ampharos | 30 | `asset-062.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/180/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/89/) |
| 063 | Hoppip | Skiploom | 18 | `asset-063.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/187/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/92/) |
| 064 | Skiploom | Jumpluff | 27 | `asset-064.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/188/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/92/) |
| 065 | Wooper | Quagsire | 20 | `asset-065.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/194/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/96/) |
| 066 | Treecko | Grovyle | 16 | `asset-066.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/252/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/130/) |
| 067 | Grovyle | Sceptile | 36 | `asset-067.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/253/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/130/) |
| 068 | Torchic | Combusken | 16 | `asset-068.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/255/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/131/) |
| 069 | Combusken | Blaziken | 36 | `asset-069.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/256/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/131/) |
| 070 | Mudkip | Marshtomp | 16 | `asset-070.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/258/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/132/) |
| 071 | Marshtomp | Swampert | 36 | `asset-071.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/259/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/132/) |
| 072 | Poochyena | Mightyena | 18 | `asset-072.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/261/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/133/) |
| 073 | Zigzagoon | Linoone | 20 | `asset-073.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/263/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/134/) |
| 074 | Silcoon | Beautifly | 10 | `asset-074.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/266/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/135/) |
| 075 | Cascoon | Dustox | 10 | `asset-075.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/268/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/135/) |
| 076 | Lotad | Lombre | 14 | `asset-076.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/270/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/136/) |
| 077 | Seedot | Nuzleaf | 14 | `asset-077.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/273/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/137/) |
| 078 | Taillow | Swellow | 22 | `asset-078.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/276/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/138/) |
| 079 | Wingull | Pelipper | 25 | `asset-079.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/278/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/139/) |
| 080 | Ralts | Kirlia | 20 | `asset-080.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/280/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/140/) |

## Integración de las tarjetas 081–100

Se añadieron las 20 imágenes del usuario como originales en `assets/deck-source-originals/pokemon-experto/`; el mazo usa copias con rutas neutrales `asset-081.jpg`–`asset-100.jpg`. Se revisó visualmente cada imagen y coincide con el Pokémon indicado. PokéAPI confirmó cada especie, cadena y método/objeto. Las evoluciones por objeto o intercambio no tienen nivel. Para Vulpix se usa explícitamente la forma de Kanto y la Piedra Fuego; se excluye Ninetales de Alola. Clamperl admite las dos ramas indicadas: Huntail con Diente Marino o Gorebyss con Escama Marina.

| # | Pokémon mostrado | Evoluciona a | Método de evolución | Imagen pública neutral | Fuente PokéAPI |
|---:|---|---|---|---|---|
| 081 | Exeggcute | Exeggutor | Piedra Hoja | `asset-081.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/102/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/45/) |
| 082 | Staryu | Starmie | Piedra Agua | `asset-082.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/120/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/56/) |
| 083 | Shellder | Cloyster | Piedra Agua | `asset-083.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/90/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/39/) |
| 084 | Clefairy | Clefable | Piedra Lunar | `asset-084.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/35/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/14/) |
| 085 | Onix | Steelix | Intercambio con Revestimiento Metálico | `asset-085.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/95/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/41/) |
| 086 | Scyther | Scizor | Intercambio con Revestimiento Metálico | `asset-086.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/123/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/58/) |
| 087 | Porygon | Porygon2 | Intercambio con Mejora | `asset-087.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/137/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/68/) |
| 088 | Sunkern | Sunflora | Piedra Solar | `asset-088.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/191/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/94/) |
| 089 | Skitty | Delcatty | Piedra Lunar | `asset-089.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/300/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/148/) |
| 090 | Clamperl | Huntail; también Gorebyss | Intercambio con Diente Marino; para Gorebyss, Escama Marina | `asset-090.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/366/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/188/) |
| 091 | Vulpix (forma de Kanto) | Ninetales (forma de Kanto) | Piedra Fuego | `asset-091.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/37/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/15/) |
| 092 | Growlithe | Arcanine | Piedra Fuego | `asset-092.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/58/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/25/) |
| 093 | Jigglypuff | Wigglytuff | Piedra Lunar | `asset-093.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/39/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/16/) |
| 094 | Pikachu | Raichu | Piedra Trueno | `asset-094.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/25/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/10/) |
| 095 | Roselia | Roserade | Piedra Día | `asset-095.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/315/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/158/) |
| 096 | Misdreavus | Mismagius | Piedra Noche | `asset-096.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/200/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/98/) |
| 097 | Murkrow | Honchkrow | Piedra Noche | `asset-097.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/198/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/97/) |
| 098 | Electabuzz | Electivire | Intercambio con Electrizador | `asset-098.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/125/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/60/) |
| 099 | Magmar | Magmortar | Intercambio con Magmatizador | `asset-099.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/126/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/61/) |
| 100 | Dusclops | Dusknoir | Intercambio con Tela Terrible | `asset-100.jpg` | [especie](https://pokeapi.co/api/v2/pokemon-species/356/) · [cadena](https://pokeapi.co/api/v2/evolution-chain/182/) |
