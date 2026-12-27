# Teselas de transacciones (`.pmtiles`)

Contrato entre el publicador del conjunto de transacciones y la capa del mapa
(`src/lib/transacciones-tiles.ts`, lógica pura en `src/lib/transacciones-grupos.ts`).
El mapa no descarga el conjunto completo: pide solo las teselas de la vista
desde un PMTiles público.

## `tiles.json`

Junto al `.pmtiles`, con caché corta (el cliente lo pide con `cache: 'no-cache'`):

```json
{
  "version": 1,
  "token": "462093.202612110243",
  "count": 462093,
  "file": "transacciones-462093.202612110243.pmtiles",
  "bytes": 98650814,
  "generatedAt": "2026-12-11T02:46:15Z"
}
```

- `file` lleva el mismo `token` (`transacciones-<token>.pmtiles`) y no cambia nunca
  de contenido: una publicación nueva es un archivo nuevo. Por eso se puede
  cachear sin fecha de vencimiento.
- `count` es el total del conjunto; el mapa lo muestra como total y sirve
  para validar la publicación (ver abajo).

## Capas

| Capa | Zooms | Qué trae |
|---|---|---|
| `grupos` | 4–11 | Conteos ya agrupados por (comuna, celda): **ningún punto suelto** |
| `alta` | 12–14 | **Todas** las transacciones, una feature por transacción, sin adelgazar |

Sobre z14 el mapa reutiliza la z14 que contiene la vista. Extensión de tesela
4096 (la de tippecanoe). Puede haber buffer: el mapa descarta lo que cae fuera
de `[0, extent)` y deduplica por `id`.

### `grupos` (z4–11)

Una feature `Point` por cada par **(comuna, celda)** con al menos una
transacción, en cada zoom de 4 a 11 (la feature existe SOLO en su zoom).

- **Celda**: cuadrado de 32 px de la grilla Web Mercator de ese zoom
  (`floor(x_px / 32)`, `floor(y_px / 32)` con `x_px = lon→X · 256 · 2^z`). 32
  divide a 256, así cada celda cae en una sola tesela. El mapa vuelve a agrupar
  en celdas de 128 px.
- **Posición**: centroide de las transacciones del grupo (promedio de sus
  coordenadas en Web Mercator), no el centro de la celda.
- **No mezclar comunas**: dos comunas en la misma celda son dos features. Así
  el filtro por comuna es exacto en todos los zooms.

| Atributo | Tipo | Contenido |
|---|---|---|
| `n` | entero > 0 | Transacciones del grupo |
| `comuna` | texto | Nombre de la comuna, igual al campo `comuna` de `alta` y de `/api/*` |
| `pares` | texto | Conteo conjunto por (destino, año): `"A:2024:12,H:2025:4,:2023:1,W::2"` |
| `paresf` | texto | Desde 2026-12-14. Conteo conjunto por (fuente, destino, año): `"c:H:2024:12,s::2025:3"` |

`pares`:

- Cada trozo es `destino:año:conteo`, separados por coma, sin espacios.
- `destino` es el código SII de una letra mayúscula, o vacío si la transacción
  no lo tiene.
- `año` es el de la **fecha efectiva**: la de escritura y, si falta, la de
  inscripción (la misma regla de los filtros de `/api/*`). Vacío si no hay
  ninguna de las dos.
- `conteo` entero > 0. Un par (destino, año) aparece una vez.
- La suma de los conteos de `pares` es exactamente `n`.

`paresf`:

- Cada trozo es `fuente:destino:año:conteo`, separados por coma, sin espacios.
- `fuente` es `c` (curada) o `s` (venta del SII), en minúscula: la misma regla
  que el atributo `fuente` de `alta`.
- `destino`, `año` y `conteo` siguen las reglas de `pares`.
- Un trío (fuente, destino, año) aparece una vez, y la suma de los conteos es
  exactamente `n`.
- Al sumar los trozos que solo difieren en la fuente se obtiene exactamente
  `pares`.

Con esto el mapa cuenta exacto cualquier combinación de comuna, destinos,
rango de años y, si lee `paresf`, fuente. Los filtros de monto, superficie, fecha exacta, predio y ROL no
se pueden aplicar bajo z12: el mapa cuenta sin ellos y avisa «Acerca el mapa
(zoom 12+) para aplicar el filtro exacto de …».

### `alta` (z12–14)

Una feature por transacción, con los mismos atributos de hoy: `id`, `fuente`,
`calidad`, `monto`, `montoUf`, `anio`, `comuna`, `predio`, `superficie`, `rol`,
`destino`, `fechaEscritura`, `fechaInscripcion`, `fojas`, `numero`,
`conservador`, `corregida` y `ct`. `ct` (tipo de coordenada) vale `e` si el
punto es el del edificio y no viene en los demás casos: así solo pesa donde hace
falta. Es opcional; un cliente que no la conoce la ignora. `fuente` es `c` (curada) o `s` (SII); `calidad`
solo viene en las del SII y `corregida` solo cuando es `true`. Los atributos sin
valor no vienen (no llegan como `null`). Nunca columnas personales (ver `AGENTS.md`, HARD RULES): el
`.pmtiles` es público.

## Compatibilidad

Un `.pmtiles` sin la capa `grupos` (el de antes, con `baja`/`media`
adelgazadas) sigue funcionando: bajo z12 el mapa dibuja esa muestra como puntos,
sin tooltip de cantidad, y avisa que es una muestra cuando hay filtros. El
mapa detecta el esquema por feature (`n` + `pares` + `comuna`), así que no hace
falta cambiar `tiles.json`.

`paresf` se agregó al lado de `pares` sin tocarlo: un cliente que no lo conoce
lo ignora y sigue contando con `pares` (el visor del SIG detecta el grupo solo
por `n`, `pares` y `comuna`). Un cliente que lo usa debe tratarlo como opcional:
si falta o viene mal formado, cuenta con `pares` y avisa que el filtro de fuente
no es exacto bajo z12. Los `.pmtiles` publicados antes del 2026-12-14 no lo traen.

## Validación antes de publicar

El publicador no debe escribir `tiles.json` si falla alguna:

1. Para **cada** zoom de 4 a 11: la suma de `n` de todas las features de
   `grupos` es igual a `count`.
2. En cada feature de `grupos`: la suma de los conteos de `pares` es `n`, y
   `pares` respeta el formato (el mapa descarta entera una feature con `pares`
   mal formado).
3. En z12, z13 y z14: el número de features de `alta` sin contar el buffer
   (coordenadas en `[0, extent)`) es `count`, sin `id` repetidos. tippecanoe
   puede dejar un punto en `-1` de una tesela y en `extent` de la vecina: el
   mapa lo descarta en ambas. Corre hacia adentro (1 unidad, menos de 2,5 m en
   z12) toda coordenada a menos de una unidad de un borde.
4. Ninguna celda de `grupos` mezcla dos comunas.
5. En cada feature de `grupos`: `paresf` existe y respeta el formato, sin tríos
   (fuente, destino, año) repetidos; la suma de sus conteos es `n`, y colapsando
   la fuente es igual a `pares`. En cada zoom de 4 a 11, el total por fuente es
   igual al número de features de `alta` de z12 con esa fuente.

## Generación de referencia

Cualquier herramienta sirve si cumple el contrato. Con tippecanoe:

1. Calcular los grupos de z4 a z11 en la base o en un script (agrupar por zoom,
   comuna y celda; sumar `n`; armar `pares` y `paresf`; centroide) y escribirlos como
   GeoJSON por líneas, con `"tippecanoe": {"minzoom": z, "maxzoom": z}` en cada
   feature.
2. `grupos`: `tippecanoe -l grupos -Z4 -z11 -r1 --no-feature-limit --no-tile-size-limit`.
   `-r1` y los dos `--no-*` son obligatorios: sin ellos tippecanoe descarta
   features y los conteos dejan de cuadrar.
3. `alta`: `tippecanoe -l alta -Z12 -z14 -r1 --no-feature-limit --no-tile-size-limit`
   sobre las transacciones con sus atributos.
4. Unir con `tile-join` en un solo `.pmtiles` (o `pmtiles convert` desde
   `.mbtiles`), validar y recién entonces subir el `.pmtiles` y después
   `tiles.json`.

## Caché

`.pmtiles` con `Cache-Control: public, max-age=31536000, immutable` (el nombre
cambia con cada publicación); `tiles.json` con caché corta. El cliente pide
rangos (`Range`) del archivo: la CDN delante del almacenamiento debe
cachearlos. La extensión `.pmtiles` no se cachea por defecto en Cloudflare:
hace falta una Cache Rule (host del bucket y ruta que termina en `.pmtiles`,
elegible para caché, TTL del `Cache-Control` de origen), con `tiles.json`
fuera de ella. La primera petición en cada centro de datos sale `MISS` y trae
el archivo completo; las siguientes, `HIT`. El CORS del bucket expone
`ETag`, `Content-Range`, `Content-Length` y `Accept-Ranges` y responde con
`Vary: Origin`.

Verificación (la segunda petición debe dar `206` y `HIT`):

```sh
F=$(curl -s https://datos.gabrielpantoja.cl/sig/tiles.json | jq -r .file)
for i in 1 2; do curl -s -o /dev/null -D - -H 'Range: bytes=0-16383' \
  "https://datos.gabrielpantoja.cl/sig/$F" | grep -iE 'HTTP/|cf-cache-status'; done
```
