# Arquitectura de capas del SIG: catálogo y receta para agregar una capa nueva

> Documento vivo. Última actualización: 2026-10-26.
>
> **Este proyecto es open source** ([MIT](../LICENSE)) y se desarrolla
> públicamente en https://github.com/gabrielpantoja-cl/sig.gabrielpantoja.cl.
> Cualquier persona puede abrir un PR siguiendo la receta documentada aquí;
> el ruleset `Protect main` exige pasar el check `ESLint + TypeScript`.

Este SIG tiene cuatro familias de capas: las **capas desde Neon** (puntos CBR
vía `/api/points` y oficinas de Conservadores vía `/api/conservadores`), las
**capas derivadas de los propios puntos CBR** (agregadas en Neon por viewport —
hoy solo el mapa de calor de valor, `/api/hexbins`), las **capas temáticas
estáticas** (GeoJSON o PNG pre-construidos en `public/data/`, generados por
scripts ETL reproducibles desde fuentes oficiales) y las **capas dinámicas
remotas** (un PNG por viewport desde el servicio del organismo, o compuesto por
nuestro servidor desde COG públicos). Este documento cataloga las capas existentes y
fija la receta para agregar la próxima, de modo que cada capa nueva salga con
el mismo estándar: fuente oficial verificable, manifiesto de procedencia,
atribución visible y cita en el popup.

> **Capas como datos de análisis (2026-10-26).** Además de dibujarse, las
> capas con licencia redistribuible se cargan SIN SIMPLIFICAR en el esquema
> `capas` de PostGIS (`db/capas.sql`, `npm run data:load:postgis`) para la
> ficha del predio (`/api/analisis/predio`). Hoy: comunas, límite urbano y
> áreas protegidas. Una capa nueva que deba entrar en la ficha agrega su
> entrada al catálogo `CAPAS` de `scripts/load-postgis.mjs` (campos fuente →
> columna) y su sección en la ruta. Ver `design-notes.md` («Ficha del predio»).

## Catálogo de capas temáticas

| Capa | Fuente oficial | Vintage | Features | Peso | Script ETL |
|---|---|---|---|---|---|
| Áreas protegidas (RNAP) | MMA · Registro Nacional de Áreas Protegidas (CC0) | — | ~12 categorías legales | 6,0 MB | `scripts/build-protected-areas.mjs` |
| Límite urbano (PRC) | MINVU · IPT · geoide.minvu.cl (ArcGIS REST) | — | 601 polígonos | 0,9 MB | `scripts/build-urban-limit.mjs` |
| Límites comunales (DPA) | SUBDERE · DPA 2023 · geoportal.cl (Grupo DPA: SUBDERE/IGM/DIFROL/INE, 1:50.000) | 2023 | 345 comunas | 2,8 MB | `scripts/build-comunas.mjs` |
| Red caminera (MOP) | Dirección de Vialidad · mapasvialidad.mop.gob.cl (UGIT-DV, shapefile oficial) | 2026-06-30 | 14.085 tramos (5 grupos de clasificación) | 6,2 MB | `scripts/build-red-vial.mjs` |
| Red de drenaje (DGA) | DGA · Banco Nacional de Aguas · ArcGIS REST (`Ríos` + `Esteros` FeatureServer, paginado 1.000/request) | 2022-08 | ~35.500 tramos (ríos + esteros, BNA COD_CUEN/COD_SUBC/COD_SSUBC) | 13,9 MB | `scripts/build-red-drenaje.mjs` |
| Líneas de transmisión eléctrica | Ministerio de Energía · IDE Energía · geometría CEN (ArcGIS REST MapServer/10) | 2026-03-01 | 1.127 tramos dibujables (1 de 1.128 registros fuente sin coordenadas) | 3,1 MB | `scripts/build-lineas-transmision.mjs` |
| Red ferroviaria | BCN · SIIT · Mapas vectoriales (zip shapefile, UTM 19S; libre uso con atribución) | edición 2019; actividad 2016 | 1.244 tramos, Arica a Chiloé (`Activ_2016`: 890 SI, 37 NO, 317 sin dato) | 2,6 MB | `scripts/build-red-ferroviaria.mjs` |
| Bioclima (WorldClim 2.1) | WorldClim 2.1 · BIO1 y BIO12 (CC BY 4.0) | climatología 1970–2000 | Dos PNG reproyectados a Web Mercator (temperatura, precipitación) | 75 KB | `scripts/build-bioclima.mjs` |
| Suelos agrológicos (CIREN) | CIREN · Estudios Agrológicos · esri.ciren.cl (MapServer, 12 regiones) | 2010–2024 según región | Clases I–VIII + N.C. | **0 MB (capa dinámica remota)** | — (sin ETL; ver sección siguiente) |
| Catastro frutícola (CIREN) | CIREN · IDE Minagri · esri.ciren.cl (MapServer `IDEMINAGRI/CATASTRO_FRUTICOLA`, 14 sublayers) | 2019–2025 según región | ~95k productores (especie_01 + ROL + códigos SUBDERE) | **41,5 MB** ⚠ (5,3 MB gzip) | `scripts/build-catastro-fruticola.mjs` |
| Recursos vegetacionales (CONAF) | CONAF · IDE Minagri · ArcGIS MapServer | 2014–2024 según región | Render oficial + consulta puntual de uso, subuso, estructura, cobertura y especies dominantes | **0 MB (capa dinámica remota)** | — (sin ETL; ver sección siguiente) |
| Zonificación IPT (PRC · PRI/PRM) | MINVU · `geoide.minvu.cl/server/rest/services/IPT` | sin fecha de corte declarada | 518 subcapas (índice 2026-12-03) | **0 MB (remota)**; índice 90 KB | `scripts/build-ipt-indice.mjs` |
| Humedales (MMA) | Ministerio del Medio Ambiente · SIMBIO · `SIMBIO/SIMBIO_HUMEDALES` MapServer (arcgis.mma.gob.cl), CC0 | inventario sin fecha de corte declarada; urbanos declarados con su resolución (2021→) | ~118k polígonos del Inventario Nacional + 137 humedales urbanos (Ley 21.202) | **0 MB (capa dinámica remota)** | — (sin ETL; `/api/humedales/*`) |
| Propiedades rurales (CIREN) | CIREN · IDE Minagri · `IDEMINAGRI/PROPIEDADES_RURALES` (14 sublayers regionales) | 2004–2023 según región | Polígonos prediales referenciales + ROL SII publicado por la fuente | **0 MB (capa dinámica remota)** | — (sin ETL; ver sección siguiente) |
| NDVI Visual (Sentinel-2) | Copernicus Sentinel-2 L2A · Element 84 Earth Search / AWS Open Data (COG) | escenas de los últimos 45 días, seleccionadas por grilla MGRS | Raster continuo de NDVI por viewport, enmascarado con SCL; rampa compartida leyenda↔pintor | **0 MB (capa dinámica remota)** | — (sin ETL; `/api/ndvi/export` + `lib/ndvi-raster.ts`) |
| Paisajes en el tiempo | Copernicus Sentinel-2 L2A · Element 84 Earth Search / AWS Open Data | 2019–2026 (caso Mapocho) | Un marcador por caso con video; cuadros WebP medidos y serie de nieve NDSI | 4,9 MB en cuadros, bajo demanda; JSON 84 KB | `scripts/build-mapocho.mjs` |
| Relieve (Copernicus GLO-30) | Copernicus DEM GLO-30 Public · AWS Open Data (`s3://copernicus-dem-30m`, COG 1° × 1°, licencia libre con aviso obligatorio) | TanDEM-X 2011–2015 (release 2021) | Sombreado, pendiente (clases SAG A–I) y exposición por viewport; cota/pendiente/exposición por punto a 30 m | **0 MB (capa dinámica remota, calculada por nosotros)** | — (sin ETL; `/api/relieve/{export,punto}` + `lib/relieve-raster.ts`) |
| Conservadores de Bienes Raíces | Tabla en Neon (oficinas ubicadas) + jurisdicción desde los polígonos DPA por `CUT_COM` | — | Un marcador por oficina; resalta su jurisdicción al abrir el popup | **0 MB (Neon, `/api/conservadores`)** | — |
| Mapa de calor de valor ($/m²) | Elaboración propia a partir de registros públicos del Servicio de Impuestos Internos (SII) y de los Conservadores de Bienes Raíces (CBR) | igual que los puntos CBR (97 % de 2025) | Raster continuo interpolado desde centroides `ST_HexagonGrid` de 60 m–4 km según zoom (máx. 4.000 muestras por respuesta) | **0 MB (agregada en Neon + rasterizada en el cliente)** | — (sin ETL; `/api/hexbins` + `lib/heat-surface.ts`) |

Cada GeoJSON va acompañado de un `*.meta.json` (manifiesto de procedencia:
fuente, URL, licencia, fecha de descarga, campos, cadena de procesamiento,
versión de mapshaper). El manifiesto se versiona en git junto al GeoJSON; los
crudos (zips, shapefiles) quedan en `scripts/.cache/` (gitignoreado).

La capa de transmisión contiene **ejes cartográficos**, nombres oficiales de
tramo, circuito, tensión, estado y propietario de la infraestructura. No es un
catastro de servidumbres: IDE Energía y SEC no publican una cobertura vectorial
nacional de fajas legales. Nunca se deben inferir servidumbres aplicando buffers
por tensión; su geometría y vigencia dependen de los planos especiales, títulos
y antecedentes de cada concesión o proyecto.

La red ferroviaria tiene la misma doctrina: ejes referenciales de la BCN, sin
nombre de línea ni operador, cuyo único atributo temático es si el tramo estaba
activo en 2016. No representan la faja vía ni el dominio de EFE: nunca derivar
fajas con buffers. El ETL baja el zip original de la BCN; el espejo de
geoportal.cl trae las mismas coordenadas UTM 19S con un `.prj` que declara
WGS84, y reproyectarlo según ese `.prj` deja la red fuera de Chile.

### Capas dinámicas remotas

El catastro CONAF se consume como **capa dinámica remota**. `MapView` solicita
un PNG por viewport mediante el proxy validado `/api/vegetacional/export` y
consulta atributos puntuales con `/api/vegetacional/identify`; no existe un
GeoJSON local ni un ETL vegetacional. El año es el de actualización regional y
no representa vigencia legal ni fecha de observación de cada polígono. La
fuente y los campos deben revisarse nuevamente cuando CONAF publique una
actualización; IDE Minagri no garantiza un vintage nacional homogéneo.

La capa de suelos CIREN inauguró esta familia: cuando el dataset oficial es
demasiado pesado para GeoJSON estático (el de CIREN supera los 500 MB; una sola
región pesa ~40 MB), se consume el servicio del organismo en vivo. Las cuatro
capas ArcGIS (suelos, CONAF, humedales, propiedades rurales) comparten un solo
ciclo de vida, `src/components/map/useViewportRaster.ts`:

- **Un `L.ImageOverlay` refrescado en `moveend`** (debounce de 250 ms y
  petición ajustada a una grilla de 128 px en Web Mercator, así un paneo
  pequeño no pide nada y dos usuarios en la misma celda comparten la caché de
  la CDN) contra `/api/suelos/export`,
  proxy validado del endpoint `export` del MapServer (UN PNG por viewport).
  El proxy fija el servicio, limita parámetros y tamaño, aplica timeout y
  normaliza respuestas HTTP/HTML de ArcGIS. **No usar el WMS teselado**: Leaflet
  dispara ~40 GetMap simultáneos por vista y los servidores estatales colapsan
  (CIREN pasó de 1,2 s por imagen a 400/timeout de 60 s bajo esa ráfaga).
- La respuesta se valida y la imagen nueva se **pre-carga** antes de instalarla;
  al mover el mapa se limpia el raster anterior para no presentar cobertura
  desfasada. Un `AbortController` y un contador de secuencia cancelan o descartan
  respuestas fuera de orden.
- `layers=show:<ids>` es obligatorio si las capas del servicio tienen
  `defaultVisibility: false` (CIREN lo tiene: sin eso el export devuelve un
  PNG transparente).
- **Zoom mínimo obligatorio** (`SUELOS_MIN_ZOOM = 9`): un export de extensión
  nacional obliga al servidor a rasterizar las 12 regiones completas — tarda
  minutos, monopoliza el servicio (las consultas siguientes pasan de ~1 s a
  60 s / HTTP 400). El proxy rechaza el HTML de error que ArcGIS devuelve en
  esas fallas. Bajo el zoom mínimo la capa no emite peticiones (pixel
  transparente) y la leyenda indica «acerca el mapa».
- La consulta puntual va por `/api/suelos/identify` al hacer clic. Ojo: el
  identify devuelve los atributos bajo el **alias** del campo (texto largo,
  encoding inestable), no bajo su nombre: el proxy extrae la clase por
  validación (`/^(I|II|...|N\.C\.)$/`) y no expone los demás atributos.
- Trade-off aceptado: requiere el servidor del organismo en línea, no funciona
  offline y la simbología es la del servicio (se replica en la leyenda local
  con los colores extraídos de `/MapServer/legend?f=json`).
- Si CIREN falla, el panel y el mapa identifican explícitamente
  `CIREN · ESTUDIO_AGROLOGICO_SUELOS · ArcGIS MapServer` y la operación
  afectada (`export` o `identify`). Una caída nunca debe presentarse como
  «sin clase de suelo»; ese mensaje queda reservado a respuestas válidas sin
  cobertura puntual.

La capa de **humedales (MMA)** usa el mismo patrón que suelos, con las dos
subcapas del servicio `SIMBIO_HUMEDALES` en un solo PNG: el Inventario Nacional
(subcapa 0, ~118 mil polígonos) y los humedales urbanos declarados por la Ley
21.202 (subcapa 1, 137 polígonos). Zoom mínimo 8. El `identify` del MMA entrega
los atributos por **alias** («Hectáreas, ha»), con números en formato chileno
(«124,13») y el texto literal «Null»; `src/lib/humedales-proxy.ts` los traduce
con una lista cerrada de alias, de modo que un campo nuevo del servicio no
llega a la UI sin revisión, y devuelve primero la declaración (es la que tiene
efecto legal). Verificado el 2026-10-10 sobre el humedal Angachilla (Valdivia):
el raster calza con la costa de Corral e Isla del Rey, y el clic devuelve la
resolución RE N° 1337/2021 junto al polígono del inventario. Como las demás
capas remotas, informa su estado a la leyenda; su sección de «¿Qué hay aquí?»
vive en `map-popups.ts`.

La capa de **propiedades rurales CIREN** usa el mismo patrón, mediante
`/api/propiedades-rurales/export` e `/api/propiedades-rurales/identify`. Se
mantiene remota porque la consulta pública no confirma permiso para
redistribuir un GeoJSON completo. El mapa solo solicita un PNG por viewport
desde zoom 11 y el proxy devuelve únicamente `rol`, comuna, región y códigos
territoriales permitidos. La cobertura incluye 14 regiones, desde Arica y
Parinacota hasta Aysén; no incluye Antofagasta ni Magallanes y sus vintages no
son homogéneos (Aysén: 2004; Metropolitana y Araucanía: 2023). El ROL es un
identificador predial referencial: no acredita dominio, propietario actual,
deslinde legal, mensura, gravamen ni vigencia registral. Nunca se debe
enriquecer con propietarios, RUT, domicilios personales u otros datos
restringidos.

El buscador de ROL conserva dos semánticas explícitamente separadas: el campo
continúa filtrando las compraventas por coincidencia parcial, mientras el
botón **«Ubicar predio CIREN»** ejecuta una consulta exacta y voluntaria contra
`/api/propiedades-rurales/search`. El proxy construye internamente una igualdad
sobre `rol`, consulta las 14 subcapas con concurrencia limitada y devuelve solo
identidad de capa, comuna, códigos territoriales y vintage. Si existe más de
una coincidencia, el usuario debe elegir una; nunca se toma el primer registro
silenciosamente. La geometría se solicita recién entonces mediante
`/api/propiedades-rurales/feature`, con capa/OID/ROL validados, límite de 1 MB y
presupuesto máximo de 50.000 coordenadas. `MapView` la mantiene como un
`L.GeoJSON` independiente del raster para poder resaltarla y limpiarla sin
reconstruir la cobertura remota.

El **NDVI Visual (Sentinel-2)** es un raster continuo de vigor vegetal que el servidor compone desde cero por
viewport (`/api/ndvi/export` + `src/lib/ndvi-raster.ts`, server-only). El
cliente solo manda `bbox` y `size`; el servidor busca escenas en Element 84
Earth Search (45 días, una por cuadrícula MGRS: primero las despejadas ≤ 15 %
—de ahí la más reciente—, si no la de menos nube de las aceptables ≤ 40 %),
elige el overview del COG cuyo píxel quede a ≤ 2× la resolución del viewport
(`geotiff` no lo selecciona solo: `readRasters({width,height})` no ahorra
bytes), interpola red/nir con SCL como máscara y pinta la rampa de
`ndvi-ramp.json`, el mismo JSON que lee la leyenda. Decisiones que carga la
implementación:

- **Grilla de salida lineal en EPSG:3857** (la inversa de Mercator da la
  latitud de cada fila): `L.ImageOverlay` estira la imagen linealmente en el
  plano proyectado, no en lat/lng; rasterear en grados desplaza el borde sur
  cientos de metros en un bbox de 1°.
- **Zoom mínimo 10** y span acotado server-side (~360 × 340 km): bajo el
  mínimo no se emite peticiones y la leyenda lo dice; presupuesto de 20 s con
  504 honesto (nunca un PNG a medio pintar). Todas las bandas de todas las
  escenas se leen **en paralelo** (en serie costaba ~1,6 s por escena).
- **Debounce de 250 ms en `moveend` + parámetros cuantizados** (bbox a 4
  decimales, tamaño múltiplo de 64) para que la CDN reutilice claves entre
  micro-paneos; las bounds del overlay usan la misma caja cuantizada.
- **La leyenda distingue estados**: `zoom-required`, `loading`, `ready` con
  la fecha de la escena (`X-Ndvi-Fecha`), `ready` sin escenas (capa
  transparente, NO es falla) y `error` con banner — la doctrina de la leyenda
  de suelos: una caída nunca se presenta como «sin datos».
- La atribución Copernicus entra al PNG de export por la bandera
  `showNdviVisual`; los píxeles entran solos (es un `<img>` del
  `overlayPane` que `drawOverlayPaneToCanvas` compositea con su opacidad).

El **Relieve (Copernicus GLO-30)** sigue el patrón de NDVI (lo calcula nuestro
servidor desde COG públicos) pero entra por `useViewportRaster`. Su diseño
(mosaico en la grilla de Copernicus, gradiente de Horn antes de remuestrear,
clases de pendiente SAG, PNG indexado, aviso de licencia obligatorio) está en
`docs/design-notes.md` y en `src/lib/relieve-raster.ts`.

Además existen las **capas KML del usuario** (subidas en el panel Capas,
parseadas 100 % en el navegador — `src/lib/kml.ts` — nunca suben a un
servidor) y el **geocoder** (`/api/geocode`, proxy cacheado de Nominatim/OSM
restringido a Chile), que no es una capa sino navegación espacial.

## Receta: agregar una capa temática nueva

### Lectura multicapa (2026-09-07)

`LayersControl` presenta un único catálogo en dos modos dentro de un mismo
inspector: selección de capas y lectura activa (`ActiveLegendContext`). En
escritorio son dos columnas de una sola tarjeta; en móvil son dos pestañas.
Cada `LayerRow` activo publica sus controles, escala y fuente en la segunda
vista; no copiar sus rampas en otro componente.

Las opacidades viven en `page.tsx`; sus defaults están en
`src/lib/layer-opacity.ts`. `MapView` aplica cambios en un efecto de estilo
separado y mantiene una ref para cargas que terminan después del ajuste:
`setOpacity()` para imágenes y `setStyle({ fillOpacity })` para rellenos
vectoriales. No añadir opacidad a dependencias de efectos de descarga.
El alfa del mapa de calor conserva su semántica de cobertura de datos.

El PNG compone imágenes y canvas de `overlayPane` en orden DOM y con su alfa
efectivo, incluido cero. Bioclima incluye atribución y variable climática en
el cajetín. El canvas vectorial compartido sigue siendo una unidad indivisible
de apilado, tanto en pantalla como en exportación.

Prueba manual tras tocar opacidad, leyendas o el export (verificada así el
2026-09-07 con Playwright): con Bioclima + comunas encendidas, mover los sliders
entre 0, 60 y 100 % no debe crear nodos nuevos en `overlayPane` ni pedir nada
nuevo a `/data/`; la opacidad elegida sobrevive al apagar y encender la capa;
el PNG exportado con alfa 0 omite el raster y con 0,6 lo dibuja antes del canvas
vectorial, con la atribución WorldClim en el cajetín; a 390 px no hay
desbordamiento horizontal.

### Checklist de nueva capa

Checklist en orden. La capa de límites comunales (commit correspondiente) es
el ejemplo más reciente y completo de cada paso.

1. **Elegir la fuente canónica, no un espejo.** Buscar primero el organismo
   productor del dato (MMA, MINVU, SUBDERE, SII…) en geoportal.cl / IDE Chile.
   Los espejos institucionales (SUBPESCA, CIREN, hubs de ArcGIS de
   municipalidades o universidades) solo se aceptan si la fuente primaria es
   inviable, y documentando el porqué. Verificar en vivo: número de features,
   campos, CRS, límite de registros por consulta (ArcGIS REST suele limitar a
   1000–2000) y licencia/condiciones de circulación.

2. **Escribir el ETL en `scripts/build-<capa>.mjs`** siguiendo el patrón de
   los existentes: descarga a `scripts/.cache/` (idempotente: si el crudo
   ya está, no re-descarga) → `mapshaper` con `-filter-fields` (solo atributos
   públicos útiles, nombres originales de la fuente sin renombrar),
   `-simplify visvalingam weighted N% keep-shapes` y `precision=0.00001` →
   escribe `public/data/<capa>.geojson` + `<capa>.meta.json`.
   - Elegir `N%` según el zoom de consumo: 1,5 % para capas de contexto
     nacional (áreas protegidas, comunas), 5 % para líneas que se miran a zoom
     alto (límite urbano). Presupuesto de peso: **< 3 MB ideal, < 6 MB máximo**.
   - Para MUCHOS polígonos chicos (catastros prediales, cuarteles) NO usar un
     porcentaje global: reparte el presupuesto de vértices entre todo el país y
     los polígonos simples quedan en los 3 vértices de `keep-shapes` (el
     catastro frutícola al 3 % mostraba un 25 % de triángulos falsos). Usar una
     tolerancia fija en metros, `-simplify dp interval=<m> keep-shapes`.
   - Si la fuente es ArcGIS REST, pedir GeoJSON reproyectado server-side
     (`outSR=4326&f=geojson`) y abortar si `exceededTransferLimit`.
   - Si la fuente es zip/shapefile, reproyectar con `-proj wgs84` y localizar
     el .shp dinámicamente (no hardcodear rutas internas del zip).
   - No pre-generalizar en el servidor (`maxAllowableOffset`): rompe la
     coincidencia de vértices entre polígonos vecinos y mapshaper ya no puede
     preservar topología (aparecen huecos/astillas entre comunas).

3. **Registrar el script en `package.json`**: `data:build:<capa>` y añadirlo a
   la cadena `data:build`.

4. **Crear `src/lib/<capa>.ts`**: interfaz de propiedades (nombres de la
   fuente), constantes de estilo (`<CAPA>_STYLE`, `<CAPA>_COLOR`) y
   `<CAPA>_ATTRIBUTION`. Elegir color que no colisione con los existentes:
   carmesí = puntos CBR, verdes/azules = RNAP, ámbar = límite urbano, gris
   pizarra discontinuo = comunas.

5. **Agregar la capa en `MapView.tsx`**: prop `show<Capa>`, ref propia y una
   llamada a `useStaticGeoJsonLayer` (aborta la descarga si la capa se apaga a
   medio camino; para una capa remota, `useViewportRaster`), con el popup
   armado en `src/lib/map-popups.ts` (`esc()` para el texto, `safeHref()` para
   enlaces, con tests), y registrar la ref en `reorderOverlays()` en la posición correcta del apilado (contexto al
   fondo, puntos CBR siempre al frente). El popup **siempre cierra citando la
   fuente** y, si el límite es referencial, diciéndolo.
   **Desde 2026-10-10, según la geometría:** una capa de **líneas o puntos**
   conserva su `bindPopup` (el clic sobre un camino o un río es deliberado);
   una capa de **polígonos** o una **capa remota** NO abre popup propio: se
   agrega como sección de la consulta integrada en
   `src/components/map/usePointQuery.ts` (punto en polígono para las
   estáticas, `identify` para las remotas), así un clic responde por todas
   las capas activas en un solo popup.

6. **Agregar la fila en `LayersControl.tsx`** con `LayerRow`: checkbox +
   swatch + nombre, y los detalles (leyenda si hay categorías, atribución,
   enlace «Ver fuente oficial →») detrás del triángulo de despliegue,
   colapsados por defecto. Cablear el estado en `page.tsx`.

7. **Verificar y documentar**: `npm run data:build:<capa>` (revisar conteo y
   peso), probar en `localhost:3000` (activar la capa junto a las demás,
   popups clicables, orden de apilado, modo claro y oscuro), `npm run lint`,
   y actualizar la tabla de este documento + AGENTS.md (comandos) + design-notes.md (key files,
   bullet de arquitectura). Si la capa debe ir en el enlace compartido,
   agregarla a `src/lib/permalink.ts` (el tipo `layerFlags` de `page.tsx`
   obliga a hacerlo).

## Reglas de datos que ninguna capa puede romper

- Solo datos **públicos y oficiales**; nada de PII (Ley 19.628 — ver HARD
  RULES en AGENTS.md).
- La geometría publicada es **solo para visualización**: el `meta.json` y el
  popup deben remitir a la fuente original para análisis o uso normativo.
  Para límites administrativos, los límites oficiales son los de
  DIFROL/SUBDERE; para límites urbanos, el instrumento publicado en el Diario
  Oficial.
- Atribución visible en tres lugares: panel de capas (detalle desplegable),
  popup de cada feature y `meta.json`.

## Lecciones operativas (para no re-aprenderlas)

- **Preferir la descarga directa (zip/shapefile) sobre el API ArcGIS REST
  cuando la fuente ofrece ambas.** El servidor REST del MOP
  (rest-sit.mop.gob.cl, ArcGIS 10.21) no soporta `f=geojson` ni paginación,
  limita a 1.000 registros por consulta y **se degrada bajo descarga sostenida**:
  tras ~15 consultas de ~10 MB empezó a responder 500 («Error performing query
  operation») a TODA consulta —incluso `returnCountOnly`— durante más de 30
  minutos. La misma Vialidad publica el shapefile completo con vintage
  explícito en mapasvialidad.mop.gob.cl/descargas/ (Gdb/Kmz/Shp): una sola
  descarga HTTP robusta. Ver `docs/fuentes-gis-chile.md`.
- **El DBF de un shapefile trunca los nombres de campo a 10 caracteres**
  (NOMBRE_CAMINO → NOMBRE_CAM). Cuando la misma fuente expone un esquema REST
  con nombres completos, renombrar en el ETL (`-rename-fields`) al esquema
  canónico de la fuente y documentarlo en el meta.json — así la app consume
  los nombres oficiales y no el artefacto del formato.
- **En capas de líneas con muchos features, las propiedades pesan tanto como
  la geometría.** En la red vial (14k tramos), los atributos eran ~2,7 MB
  contra ~3,3 MB de coordenadas: recortar campos redundantes (REGION se ve en
  el mapa; KM_I/KM_F secundarios) compra presupuesto para calidad de trazado.
  La simplificación por porcentaje (`visvalingam weighted N% keep-shapes`)
  rindió mejor peso/calidad que `interval=N` en esta capa.

- **geoportal.cl** sirve las descargas del catálogo con velocidad errática:
  puede cortar conexiones largas y **no soporta reanudación** (`curl -C -` →
  exit 33). Reintentar la descarga completa suele bastar; el ETL cachea el
  zip así que solo duele una vez por actualización de la fuente.
- **leaflet.markercluster** no expone cancelación del `addLayers` chunked: si
  el efecto se limpia a mitad de carga (StrictMode, cambio de filtros), su
  `setTimeout` interno sigue corriendo con `_map` null y revienta en
  `_addLayer` (`getMinZoom`). El cleanup del efecto de clúster en
  `MapView.tsx` lo neutraliza (flag `cancelled` + no-op de `_addLayer`).
- Con `preferCanvas: true` todos los overlays comparten pane: el orden de
  apilado **debe** re-imponerse tras cada mutación de capa vía
  `reorderOverlays()` — es idempotente y converge sin importar qué `fetch`
  resuelva último.
- El loader de arranque se alimenta de progreso real en dos fases: bytes
  descargados de `/api/points` (header `X-Total-Bytes`, porque el gzip de la
  CDN invalida `Content-Length`) y `chunkProgress` de markercluster. Si se
  agrega peso significativo al arranque, mantener ese contrato: el 100 % debe
  coincidir con el mapa pintado.
