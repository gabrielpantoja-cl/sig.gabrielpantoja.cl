# Changelog

Todas las novedades destacables de este proyecto se anotan aquí.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el versionado es [SemVer](https://semver.org/lang/es/) `MAYOR.MENOR.PARCHE`.

## Sobre el `1.` mayor

Desde la `1.0.0` **el contrato público de `/api/*` está congelado**
([`docs/api-contrato.md`](./docs/api-contrato.md), especificación en
[`docs/openapi.yaml`](./docs/openapi.yaml)): un cambio incompatible solo sale
en una versión MAYOR, con al menos 90 días de aviso. La serie `0.x` (hasta la
`0.9.0`) no tenía ese compromiso. Ver `src/lib/version.ts` para la política
completa de qué mueve cada número.

`v0.1.0` es el **primer release etiquetado**. Todo lo construido antes es
prehistoria sin versionar (ver más abajo): el número no resume cuánto hay
hecho — para eso está este archivo — sino dónde empieza la disciplina de
versionado.

---

## No publicado

### Privacidad

- **Descarga de compraventas en pausa.** Se retiran los botones CSV y GeoJSON de los filtros y `/api/export`
  responde 503 (`UNAVAILABLE`) mientras se define cómo anonimizar el archivo. Sale sin aviso previo por la excepción
  de privacidad de `docs/api-contrato.md` § 5. El mapa, los filtros y las estadísticas no cambian.
- Los archivos estáticos de descarga completa (`referenciales-<token>.{csv,geojson}.gz`) también quedan en pausa: ya no
  se generan ni figuran en `manifest.json`.

### Añadido

- **Mediana por destino en Estadísticas**, con el número de ventas de cada uno y el valor por m²: por superficie
  construida en edificios, bodegas y estacionamientos, por terreno en los demás. Con menos de 10 ventas dice «Pocas
  ventas» en vez de dar la cifra. Ruta nueva: `/api/stats/destinos`.
- **Edificios con muchas ventas.** La lista que se abre al tocar un punto con varias transacciones se puede filtrar por
  destino y año, y conserva el filtro y la página al volver de una ficha. Si el punto es el del edificio y no el de la
  unidad, la ficha dice «Ubicación: edificio».
- **Capítulo «El corredor verde del Mapocho»** (`/ecoinformatica/mapocho/humedal`): página estática con un vuelo que
  sigue el río desde la cordillera hasta Padre Hurtado y un mapa de calor por kilómetro y mes. El hallazgo: 33 km
  seguidos, entre los kilómetros 10 y 43, con menos del 40 % de la franja de 150 m a cada lado del cauce con
  vegetación activa en un mes típico de 2026. Mide NDVI > 0,4 de Sentinel-2 a 20 m: cuenta parques, cultivos y
  maleza igual que la vegetación nativa. El eje es el de la DGA centrado en el trazado que propusieron los municipios
  en 2022 (732 ha), usado solo como guía: el humedal declarado mide 647 ha y su cartografía oficial no estaba
  disponible; no representa el límite legal. Trae 11 meses despejados de 2026 (el último, el 13 de noviembre), tabla,
  CSV, método y límites. También entra a la capa «Paisajes en el tiempo» con marcador propio.
- **Capa «Paisajes en el tiempo»** (Medio ambiente): un marcador por caso, con miniatura. Al tocarlo se ve el mismo mes
  de cada año en un video corto y la fecha de la última imagen clara; «Ver en el mapa» reproduce 2026 sobre el terreno,
  con barra de fechas, y se le pueden encender otras capas encima. El PNG exportado lleva la fecha del cuadro. Casos: la
  nieve de la cuenca alta del Mapocho y el corredor verde del mismo río (Copernicus Sentinel-2).
- **Página «¿Cuánta nieve cubría la cuenca alta?»** (`/ecoinformatica/mapocho`): video a pantalla fija que avanza
  solo por las 40 fechas despejadas de 2026 y por cada noviembre desde 2019, comparador con cortina de fines de
  noviembre, 2019 a 2026, y curva del año completo en 400 fechas despejadas de Sentinel-2, con CSV, método y límites
  del dato. No consulta la base ni Copernicus al abrirse.
- **Los lotes de un KML se leen en el mapa.** El nombre de cada pin aparece a su lado, como en Google Earth, y por
  defecto reducido al número del lote: «Lote 53-B (84 m²)» se ve «53-B». Los nombres que no identifican un solo lote
  («Lote 4 y 5», «Servidumbre Lote 4») se muestran completos. Un polígono con nombre se rotula si no tiene un pin
  dentro. Las etiquetas que se pisan se ocultan hasta acercarse, salen en el PNG y en el anexo PDF, y se apagan por
  capa con «Aa» en «Mis capas». Los puntos KML pasan a dibujarse como pines y el mapa se acerca más al cargar un archivo.
- **Preferencias del mapa**, junto al selector de mapa base: texto, tamaño y solape de las etiquetas, símbolo de los
  puntos KML, nombres de lugares sobre el satélite y formato de las coordenadas del cursor. Quedan en el navegador.
- **Arrastrar y soltar KML/KMZ sobre el mapa.** Basta con soltar uno o varios archivos desde el equipo en
  cualquier parte del SIG: se marca la zona de soltar, se importan en el navegador (no se suben a ningún
  servidor), el mapa vuela a la capa nueva y un aviso dice qué entró (con su número de entidades) y qué archivos
  se rechazaron. El botón «+ Subir archivo KML / KMZ» sigue igual.
- **Capa «Red ferroviaria (BCN)»**: las vías férreas de Arica a Chiloé según la Biblioteca del Congreso Nacional
  (edición 2019), con trazo continuo si el tramo estaba activo en 2016 y discontinuo si no. Ejes referenciales:
  no representan la faja vía ni el dominio de EFE. Va en el panel de capas, el enlace compartido
  (`capas=red_ferroviaria`) y el PNG exportado.
- **El mapa muestra el universo completo de transacciones**, unas 460 mil (antes 215 mil): los registros curados
  más las compraventas del SII con punto exacto del predio. Lo hace en una sola vista de la base
  (`referenciales_todas`), que también leen `/api/points`, `/api/stats`, `/api/facets`, `/api/hexbins`,
  `/api/export` y el análisis del predio. El contrato de `/api/*` no cambia: mismas columnas y mismos tipos.
- **Origen y calidad en la ficha de cada punto:**
  - «Registro curado»;
  - «SII · precio contrastado con el avalúo fiscal»;
  - «SII · precio sin contraste con el avalúo»;
  - «con corrección», cuando un valor se corrigió. La nota de la corrección y los ROL de una venta conjunta
    vienen de la ruta interna `/api/transaccion`.

### Cambiado

- **Filtros y estadísticas cuentan las mismas ventas que el mapa** (27 de diciembre de 2026, 16:00 UTC): producción lee
  de la base de lectura. Para volver atrás, quitar `LECTURA_URL` y `LECTURA_KEY` de Production y volver a desplegar.
- **Los filtros cargan con un tercio del trabajo para la base:** `/api/facets` recorre las ventas una vez en vez de cuatro,
  con los mismos datos. Las comunas quedan en orden alfabético, también las que llevan ñ o tilde.
- **Estadísticas avisa cuando cuenta menos ventas que el mapa.** Se publican por separado; el aviso desaparece solo al
  quedar al día.
- **El mapa de calor deja fuera las ventas ubicadas en el punto de un edificio:** su valor por m² de terreno no describe
  la unidad, y cientos en un mismo punto fijarían solas el color de la zona.
- **Las compraventas pueden salir de una base de lectura propia** (`LECTURA_URL`), con la copia de respaldo detrás. Si
  esa base no contesta en 6 s, responde la copia. Las capas oficiales de la ficha del predio usan su propia conexión:
  si falla, solo esas secciones dicen «No disponible por ahora».
- **`/estado` parte por lo que importa al visitante:** si el mapa y las estadísticas funcionan. La verificación del
  respaldo pasa a una línea aparte con detalle desplegable, y el botón «i» del mapa sigue el mismo criterio.
- **Pantalla de carga renovada**: una sola tarjeta con el contador en grande, la barra de bloques, el porcentaje y la
  fuente. El botón para explorar el mapa mientras carga queda dentro, con fondo propio: antes era letra chica sobre el
  mapa y casi no se leía.
- **Panel de capas por tema y sin la pestaña «Activas».** El catálogo se agrupa por lo que muestra
  (Planificación territorial, Límites y predios, Medio ambiente, Suelo y agro, Infraestructura e hidrografía)
  y no por cómo se sirve: «Límite urbano», «Zonificación PRC» y «Planes intercomunales» quedan juntas. Al
  encender una capa su fila se despliega con opacidad, leyenda y fuente; el triángulo la pliega. La pestaña
  «Activas» pasa a ser el filtro «Solo activas (n)» junto al buscador. Buscar «estática» o «remota» sigue
  encontrando las mismas capas.
- **El estado de las capas remotas se ve sin abrir nada.** Carga, zoom insuficiente, pausa por límite y caída
  del servicio aparecen bajo la fila de la capa y en una pila de avisos sobre el mapa, con **Reintentar** en
  los errores (vuelve a pedir solo las capas que fallaron). Reemplaza los cinco avisos de error sueltos que se
  pisaban entre sí. Con la zonificación PRC bajo zoom 12, el aviso sugiere encender el límite urbano.

- **Vuelven los anillos con conteo en la capa de transacciones.** Las teselas se dibujan como el clúster de
  antes: anillos carmesí cuyo tamaño crece con la cantidad, tooltip «N transacciones» al pasar el puntero, clic
  que acerca el mapa y, desde el zoom 18, cada transacción suelta con su ficha. Sin bajar el conjunto completo
  al navegador: un solo canvas por vista, ~15 MB de memoria y sin bloqueos del hilo principal en escritorio.
  Bajo el zoom 12 los conteos vienen precalculados por comuna, destino y año (`docs/teselas-transacciones.md`),
  exactos con esos filtros; con filtros de monto o superficie el mapa avisa que el filtro exacto se aplica
  desde el zoom 12. El PNG exportado incluye los anillos.
  Medido en producción (2026-12-11, escritorio): vista lista en ~4–5 s, 1–7 MB descargados, ≤ 75 ms de tareas
  largas y 8–67 MB de memoria, contra 5,8 s, 10,7 MB, 2,4 s y 386 MB del clúster.
- **Teselas regeneradas con conteos** (`462093.202612111323`, 76 MB, antes 99 MB): capa `grupos` (z4–11) y
  `alta` completa (z12–14) en lugar de la muestra adelgazada, validadas contra la vista de la base. El
  `.pmtiles` ahora se sirve desde la caché de la CDN (`HIT`).
- **Teselas por defecto.** La capa de transacciones sale del `.pmtiles` publicado y ya no se descarga el conjunto
  de puntos al navegador (con 460 mil serían ~130 MB). `?teselas=0` vuelve al clúster en la pestaña y
  `NEXT_PUBLIC_TRANSACCIONES_TESELAS=0` lo hace en todo el despliegue. Si `tiles.json` falla, el mapa vuelve solo
  al clúster.
- **`/api/dataset` toma el token de la publicación de teselas** (`tiles.json`) y no despierta la base. Si
  `tiles.json` no responde, cuenta sobre la vista.

- **Más zoom: hasta el nivel 22** (antes 19), como Gaia GPS o Google Earth.
  Un lote urbano de 15 m pasa de ocupar ~65 px a ~500 px en pantalla, lo
  necesario para ajustar sus vértices. Sobre z19 la ortoimagen se amplía (no
  hay más detalle en la fuente) y los polígonos siguen nítidos. El permalink
  acepta el mismo rango.
- **Volver al mapa es instantáneo.** Desde `/terminos`, `/privacidad` o
  `/estado`, el mapa reaparece sin pantalla de carga y en la misma vista
  (centro, zoom, capas y filtros): los datos ya descargados quedan en memoria
  y la última vista de la pestaña se recuerda. Antes la vista volvía a la de
  apertura y el loader cubría el mapa mientras se repintaban los marcadores.
- **Recargar la página no vuelve a descargar las compraventas** mientras la
  publicación del día siga vigente: el conjunto completo se guarda en el
  navegador (IndexedDB, comprimido) bajo el token de `/api/dataset` y se
  reemplaza con cada publicación. Si la copia quedó atrás, el mapa la muestra
  y ofrece «Hay datos nuevos». Sin IndexedDB (navegación privada, cuota) se
  descarga como siempre. El mapa de calor reutiliza en memoria las vistas ya
  consultadas. Ningún endpoint ni cabecera de la API cambia.

### Corregido

- **`/estado` vuelve a mostrar el total del mapa y si el sitio funciona.** Ahora lee `tiles.json` desde el navegador, igual
  que el mapa; el servidor tenía el acceso bloqueado y la página decía «Estado no disponible».
- **`/estado` y `/api/health` vuelven a decir qué base atiende.** Desde el 27 de diciembre la marca no se anotaba y
  quedaba fija en «respaldo».
- **Filtros y estadísticas ya no mezclan dos conjuntos.** Un corte de un instante mandaba las consultas a la copia, más
  chica, por 5 minutos, y la respuesta podía quedar guardada un día. Ahora se reintenta de inmediato, la espera es de 1
  minuto y lo que responde la copia se guarda solo 30 segundos.
- **Si falla el archivo del mapa, el sitio ya no pide todas las compraventas a la base.** Reintenta, usa el último mapa
  que cargó en ese navegador y, si tampoco se puede, lo avisa con un botón «Reintentar». Las estadísticas, los filtros y
  las demás capas siguen funcionando.
- **Consultas que quedaban esperando para siempre.** Con la copia de respaldo activa, algunas estadísticas, filtros o
  puntos no llegaban nunca: el cliente encadenaba consultas en una misma conexión compartida. Ahora va una a la vez, y
  si la copia no contesta en 12 s se reintenta una vez en una conexión nueva.
- **`/estado` ya no confunde el mapa con la copia de respaldo.** Cada total va por separado y con su fecha. Una
  verificación fallida dice «no se pudo verificar», sin dar a entender que el respaldo está dañado, y los gráficos por
  año y región aclaran que muestran la cobertura de los datos, no el tamaño del mercado. En el celular ya no se corta
  la primera etiqueta del gráfico por año.
- El botón «Buscar y filtrar» del celular ya no muestra el conteo de transacciones: con la base de respaldo activa no coincidía
  con lo que dibuja el mapa.
- **El PNG ya no corta las fuentes de atribución**: con muchas capas encendidas los créditos se reparten en varias
  líneas en vez de salirse del borde, y el cajetín de trazabilidad y la barra de escala suben lo necesario para
  dejarles espacio. Probado con nueve capas activas.
- **El PNG exportado ya no sale con el mapa base de otro lugar.** Desde el 2026-11-09 la rueda del ratón deja el zoom
  en niveles intermedios, y con ellos el PNG pedía teselas que no correspondían: bajo las capas correctas aparecía otro
  sitio, o un fondo vacío. El anexo PDF de la ficha no estaba afectado.
- **El NDVI ya no deja grandes zonas en blanco**: las escenas del satélite
  Sentinel-2C no se reconocían, cada una contaba como una cuadrícula aparte y
  llenaban el cupo de la vista. En una vista de Santiago se pintaba el 13 % y
  ahora el 70 % (el resto es sobre todo nieve, que la capa no pinta); en
  Antofagasta, del 22 % al 98 %. Además se prefiere la pasada que cubre la
  cuadrícula completa y, si no hay, se rellena con la de la órbita vecina.
- **Superficie de las áreas protegidas**: 574 de 583 registros mostraban km²
  rotulados como hectáreas (Yerba Loca decía 438,7 ha y son unas 43.873). El
  registro oficial mezcla ambas unidades; ahora todo queda en hectáreas.
- **Los cuarteles del catastro frutícola ya no salen como triángulos**: el ETL
  simplificaba conservando el 3 % de los vértices de todo el país, y uno de
  cada cuatro polígonos (23.854 de 94.722) quedaba con 3 vértices aunque en
  terreno es un cuadrilátero. Ahora se simplifica con una tolerancia fija de
  3 m: quedan 311 triángulos (la fuente CIREN tiene 123). El archivo sube de
  2,6 a 5,3 MB con gzip (41,5 MB sin comprimir).
- **Un enlace con «Compraventas» apagada ya no congela el navegador** (~35 s
  con la barra en 3 %): con el grupo de marcadores fuera del mapa,
  markercluster los agregaba sin dividir el trabajo y comparando cada uno
  contra toda la lista. Ahora quedan en espera y se cargan por partes al
  encender la capa.
- **Vista previa `?teselas=1`: la pantalla de carga cuenta los puntos que se
  dibujan.** El total sale de `tiles.json` (las teselas) y no de
  `/api/dataset`; mientras llega, el contador queda neutro en vez de saltar de
  una cifra a otra, y si `tiles.json` falla vuelve al total de siempre. El
  modo normal y la API no cambian; las estadísticas siguen calculadas sobre el
  conjunto de `/api/dataset`.

## [1.0.0] — 2026-12-06

El contrato público de `/api/*` queda congelado.

### Añadido

- **`/openapi.yaml`**: la especificación OpenAPI vigente, publicada en el
  sitio (generada en el build desde `docs/openapi.yaml`) y enlazada desde
  `/terminos` y el README. Declara la licencia de los datos y las condiciones
  de uso (`license`, `termsOfService`).

### Cambiado

- **Contrato estable** (`docs/api-contrato.md`): las rutas de datos
  (`points`, `stats`, `facets`, `export`, `hexbins`, `conservadores`,
  `dataset`) no se rompen sin una versión MAYOR. Antes de retirar una ruta,
  parámetro o campo, la ruta responde con `Deprecation` y `Sunset` durante al
  menos 90 días.
- `stats`, `facets` y los filtros de `points` siguen en el contrato aunque la
  interfaz llegue a filtrar en el navegador (hallazgo 6). CORS sigue limitado
  a los dominios del sitio: la API es para scripts y herramientas (hallazgo 1).
- La licencia CC BY-NC 4.0 de los datos, la fórmula de atribución, el campo
  `fuente` y las cabeceras `Link` y `X-Attribution` de `/api/export` son parte
  del compromiso estable.

## [0.9.0] — 2026-12-06

Descarga del conjunto completo, fuente de los datos unificada, términos de
uso y licencia de los datos.

### Añadido

- **Descarga del conjunto completo.** Sin filtros, «Exportar» CSV o GeoJSON
  entrega el conjunto entero desde un archivo estático diario
  (`referenciales-<token>.{csv,geojson}.gz`, nombrado en `manifest.json`), en el
  mismo formato que `/api/export`. Antes la descarga se cortaba sin aviso en
  120.000 filas de 215.402 (`docs/api-contrato.md`, hallazgo 9). Si el archivo
  no está publicado, la interfaz avisa que trae las 120.000 más recientes.
- `db/exportar-csv.sql` y `db/exportar-geojson.sql`, publicados por
  `scripts/publicar-puntos.sh`; un test exige que calcen con `/api/export` y
  que no nombren columnas con datos personales.
- **Fuente de los datos unificada.** Una sola fórmula, «Elaboración propia a
  partir de registros públicos del Servicio de Impuestos Internos (SII) y de
  los Conservadores de Bienes Raíces (CBR)» (`src/lib/fuente-datos.ts`), en la
  interfaz, las leyendas, el PNG, la ficha en PDF, el GeoJSON (miembro
  `fuente`), `/api/dataset` (campo `fuente`), el OpenAPI, el README y
  `CITATION.cff`. El PNG ahora también atribuye la capa de puntos.
- **`/terminos`** (aviso legal y términos de uso), enlazado desde el panel de
  información y desde `/privacidad`: finalidad, datos referenciales, sin
  garantía, corrección o retiro de un registro, licencia y condiciones de uso
  de la API y las descargas.
- `/api/export` envía `Link: </terminos>; rel="terms-of-service"` y la
  atribución en `X-Attribution` (sin tildes); el CSV no lleva filas extra.
- `/privacidad` incluye a Cloudflare R2, que sirve los archivos de datos.

### Cambiado

- **Licencia de los datos: CC BY-NC 4.0** (`LICENSE-DATA.md`). El conjunto de
  transacciones se publica como datos de consulta pública, con atribución
  obligatoria y sin uso comercial sin autorización escrita; el código sigue
  bajo MIT. Se retira «datos abiertos» de los textos del sitio, el README y
  `CITATION.cff`.
- La capa «Transacciones CBR» pasa a llamarse **«Compraventas»**, y el título
  del sitio y de la app instalable, «Compraventas de suelo».
- `docs/codigos-destino-sii.md` reemplaza a la documentación catastral
  anterior y conserva solo la tabla de códigos de destino.

## [0.8.0] — 2026-12-06

Primer paso del contrato público de `/api/*` rumbo a `1.0.0`
(inventario y hallazgos en [`docs/api-contrato.md`](./docs/api-contrato.md)).

### Cambiado (incompatible, aún en `0.x`)

- **Errores unificados.** Todo error de `points`, `stats`, `facets`, `export`,
  `hexbins`, `conservadores` y `dataset` (y el 403 de origen no permitido) es
  `{ error: { code, message, service, operation } }`, la misma forma que ya
  tenía el 429. Antes eran `{ error: 'Failed to …' }`.
- **`/api/export` iguala a `/api/points`.** CSV y GeoJSON traen los mismos 15
  campos y nombres que `MapPoint`: se agregan `montoUf`, `fojas`, `numero` y
  `conservador`, y `fechaescritura` pasa a `fechaEscritura`. En el CSV `lat` y
  `lng` conservan su lugar.

### Añadido

- Cabecera `X-Truncated: true|false` en `/api/points` y `/api/export`: avisa
  cuando el resultado superó las 120.000 filas y se cortó.
- Test que exige que `/api/export` tenga las mismas columnas que `MapPoint` y
  ninguna columna con datos personales.
- `docs/openapi.yaml`: especificación OpenAPI 3.1 de los datos CBR (`points`,
  `stats`, `facets`, `export`, `hexbins`, `conservadores`, `dataset`) y de
  `version` y `health`.
- Test de contrato (`src/app/api/contrato.test.ts`): ejecuta cada handler con
  la base simulada y valida la respuesta contra el OpenAPI; falla en CI si una
  respuesta se aparta de la especificación.

## [0.7.3] — 2026-12-06

### Cambiado

- Cimientos del rediseño de la interfaz (Fase 0 de `docs/planes/ux-ui-shadcn.md`):
  tokens de diseño en `globals.css` (verde suelo como `primary`, neutros, radio,
  `warning`, `chart-*`), tipografía Geist en todo el sitio (antes caía a Arial),
  escala de z-index con nombre (`--z-*`) y clases `border-border`/`bg-muted`/
  `bg-primary` en lugar de colores y opacidades sueltas. Sin cambios de
  comportamiento; en modo oscuro el verde de acento se aclara.

## [0.7.2] — 2026-12-04

### Corregido

- Un error de la propia consulta (por ejemplo, una capa aún no cargada) ya no
  se toma como caída de la base: la ficha del predio dejó de pasar el sitio a la
  copia de respaldo, y las capas pendientes aparecen como «aún no cargada».

## [0.7.1] — 2026-12-03

### Corregido

- La sección «Plan regulador» de la ficha del predio fallaba cuando la
  consulta caía en la base de respaldo.

## [0.7.0] — 2026-12-03

### Añadido

- **Zonificación del plan regulador (MINVU).** Capa «Zonificación PRC»
  nacional, servida en vivo, y capa «Planes intercomunales (PRI/PRM)». «¿Qué
  hay aquí?» responde zona, usos permitidos y prohibidos, y áreas de riesgo o
  protección.
- **Normas urbanísticas de Temuco** (27 zonas, Ordenanza Local actualizada a
  noviembre de 2015): subdivisión predial mínima, altura, agrupamiento,
  coeficientes y densidad, con la página de la ordenanza.
- **Plan regulador en la ficha del predio**: superficie por zona y máximo
  aritmético de lotes donde hay norma; también en el anexo PDF y el GeoJSON.
- `npm run data:build:ipt` y `data:check:ipt` (índice de servicios del MINVU y
  aviso de cambios).

## [0.6.0] — 2026-12-01

### Añadido

- **Anexo PDF de la ficha del predio.** El botón «Anexo PDF» descarga un
  documento A4 para el informe de tasación: mapa del predio y sus
  comparables, resumen por sección, clases de pendiente, estadísticas por
  destino SII, detalle de las transacciones más cercanas (apaisado), fuentes y
  avisos de licencia. Se genera en el navegador (jsPDF + autotable, cargados
  al hacer clic): ni el polígono ni el PDF salen del dispositivo. Las
  secciones que no se pudieron consultar aparecen como tales, y si la captura
  del mapa falla el documento sale igual, sin él.

### Cambiado

- **Clústeres CBR como anillos monocromáticos sin conteo.** Se retiró
  `MarkerCluster.Default.css` (burbujas verde/amarillo/naranjo con número) y
  cada agrupación ahora se dibuja como un anillo carmesí sin halo blanco, con
  velo interior al 12 % y radio logarítmico de 6 a 28 px entre 2 y 5.000
  transacciones. El agrupamiento usa un radio de 65 px para fragmentar menos
  el mapa. El número queda solo en `title`/`aria-label`, y el PNG exportado
  replica el mismo anillo desde `src/lib/cbr-points.ts`.

### Eliminado

- **Consulta NDVI por punto** (botón «Consultar NDVI en el mapa», panel con la
  serie mensual de 36 meses, ruta `/api/ndvi/serie` y la tarjeta NDVI del PNG
  exportado). La capa **NDVI Visual** del catálogo la reemplazó en la práctica.
  La búsqueda de escenas que comparte esa capa pasó a `src/lib/sentinel-stac.ts`.

## [0.5.0] — 2026-11-15

### Añadido

- **Las capas KML conservan los colores de Google Earth.** Si el archivo trae
  estilos (`<Style>`/`<StyleMap>` con `LineStyle`, `PolyStyle` o
  `IconStyle`), cada polígono se dibuja con su borde, relleno, opacidad y
  grosor originales. El dado y el selector siguen disponibles, y el botón
  «Original» vuelve a los colores del archivo. Los KML sin estilos siguen con
  un color por polígono.

## [0.4.0] — 2026-11-15

### Añadido

- **Capas KML con un color por polígono.** Al subir un KML/KMZ con más de una
  entidad, cada una se dibuja de un color distinto (tonos separados por el
  ángulo áureo, relleno más visible), para diferenciar lotes vecinos. El dado
  junto a la capa baraja otra combinación, y la muestra de color abre un
  selector para pintar toda la capa de un color elegido.
- **Las capas KML se guardan en tu navegador.** Siguen ahí al recargar o
  volver otro día (IndexedDB, en este equipo); se borran con ✕. Nada se sube
  a un servidor ni requiere cuenta.

### Corregido

- Renombrar una capa KML ahora actualiza también el rótulo de sus popups.

## [0.3.7] — 2026-11-13

### Cambiado

- **El panel «Acerca de» resume el estado en una línea.** Punto de color y dos
  o tres palabras, al estilo del pie de una página de estado: «Todo funciona»,
  «Funcionamiento parcial» (el mapa usa la copia de respaldo), «Respaldo en
  revisión» o «Ver estado». El detalle vive solo en `/estado`.

## [0.3.6] — 2026-11-13

### Corregido

- **El aviso «Funcionando con la copia de respaldo» ya no se apaga solo.**
  Antes se quitaba si nadie había usado la copia en 15 minutos, y como la CDN
  puede atender todas las visitas, llegó a decir «principal» con la base
  principal todavía caída. Ahora cada servidor anota también el último éxito
  de la base principal y manda el evento más reciente: el aviso se quita recién
  cuando la principal vuelve a responder. `/api/health` agrega
  `servicio_desde`.
- `scripts/publicar-puntos.sh`: la limpieza de versiones viejas usa `--filter`
  con orden explícito; mezclar `--include` y `--exclude` dejaba el orden
  indeterminado y podía borrar el archivo vigente.

### Añadido

- **La carga del mapa sin filtros puede salir de un archivo estático.** Con
  `NEXT_PUBLIC_PUNTOS_URL` configurada, el mapa lee primero un archivo con el
  conjunto completo (mismas columnas que `/api/points`), publicado una vez al
  día desde la copia restaurada del respaldo por `scripts/publicar-puntos.sh`
  (`db/exportar-puntos.sql`), y solo si falla vuelve a `/api/points`. Así la
  carga que más pesa deja de gastar la cuota de transferencia de las bases.
  Los filtros siguen consultando la API.

## [0.3.5] — 2026-11-13

### Corregido

- **El mapa ya no se queda trabado cargando.** Si una de las 8 partes de las
  transacciones pasa 15 s sin recibir datos, se cancela y se vuelve a pedir
  (hasta 3 intentos, misma URL para no saltarse la caché). Antes, en la primera
  visita después de un deploy, algunas partes quedaban colgadas y la barra se
  detenía en 39–46 % sin terminar nunca.

## [0.3.4] — 2026-11-13

### Corregido

- **La ficha del predio con la copia de respaldo.** `/estado` decía que no
  estaba disponible, pero funciona en parte: superficie, comparables y relieve
  sí; comuna, límite urbano y áreas protegidas no, porque esas capas solo
  existen en la base principal. Esas secciones decían «Capa aún no cargada»;
  ahora dicen «No se pudo consultar esta capa».

## [0.3.3] — 2026-11-13

### Añadido

- **`/estado` dice qué base atiende el mapa.** Si el sitio está funcionando con
  la copia de respaldo, la página, `/api/health` (`"servicio":"respaldo"`) y
  el panel «Acerca de» lo muestran en ámbar, y avisan que la ficha del predio
  no está disponible mientras tanto. El aviso se apaga solo cuando vuelve la
  base principal.

### Cambiado

- `/estado`: la grilla de 30 días marca con rayado los días anteriores al
  inicio de las verificaciones y trae una leyenda visible; las horas dicen
  «hora de Chile»; la barra del año en curso se marca como parcial. Se
  regenera cada 5 minutos en vez de 15.

## [0.3.2] — 2026-11-13

### Añadido

- **Acceso a `/estado` desde el panel «Acerca de».** Un indicador con punto de
  color muestra si los datos están respaldados y verificados, si falló la
  última verificación o si está atrasada, y enlaza a la página de estado. Lo
  lee de `/api/health`, que nunca consulta la base principal.

## [0.3.1] — 2026-11-13

### Corregido

- **Las transacciones no dependen solo de Neon.** Si una consulta a Neon falla
  —por ejemplo, porque se agotó su cuota mensual de transferencia y el mapa
  quedaría sin transacciones— las rutas CBR leen de una copia diaria de solo
  lectura de las mismas tablas (`FALLBACK_DATABASE_URL`), con a lo más un día
  de atraso, y vuelven a Neon solas cuando se recupera. La ficha del predio
  sigue dependiendo de Neon.

## [0.3.0] — 2026-11-13

### Añadido

- **Política de privacidad en `/privacidad`.** Cubre el deber de información
  del art. 14 ter de la Ley 19.628 en el texto de la Ley 21.719 (vigente desde
  el 1 de diciembre de 2026): responsable, contacto
  (`peritajes@gabrielpantoja.cl`), datos tratados, origen, finalidades, base de
  licitud (interés legítimo), destinatarios, conservación, seguridad y derechos
  del titular. Enlazada desde el panel «Acerca de este sitio». No cambia lo que
  muestra el mapa ni la API.
- **Aviso «Hay datos nuevos» con recarga en sitio.** Mientras la pestaña está
  visible, el mapa comprueba cada minuto si cambió el conjunto de
  transacciones y ofrece actualizarlo sin recargar la página: los filtros,
  el encuadre y las capas KML cargadas desde el equipo quedan intactos. Pensado
  para quien está ingresando datos y quiere verlos en producción al tiro.
  Nunca se actualiza solo — cambiar los puntos bajo el cursor en medio de una
  lectura sería peor que el retraso.

- **Página `/estado` y `/api/health`.** Muestra si el respaldo diario de las
  transacciones se pudo restaurar y verificar (historial de 30 días), el
  volumen, el período y el último ingreso, con gráficos por año y por región.
  `/api/health` entrega lo mismo en JSON para monitores externos. Ninguna de
  las dos consulta la base principal. Ver `docs/estado.md`.
- **Encuadre de la comuna elegida.** Al elegir una comuna en el filtro el
  mapa vuela a sus transacciones (antes quedaba en la vista de Chile).
- **Estadísticas en UF.** El panel abre en UF y un selector «UF | Pesos»
  cambia de unidad. El 92,7 % de la base trae UF y solo el 79,5 % trae pesos:
  en Coyhaique, 2012–2024 aparecía sin precio. `/api/stats` agrega los campos
  `*_uf` con sus propios denominadores; nunca convierte entre unidades.
  El filtro de monto también es en UF por defecto (`uf_min`/`uf_max` en la
  API y el permalink, selector UF/Pesos); los enlaces con `monto_min` siguen
  funcionando en pesos. El mapa de calor abre en UF/m² con selector UF/m² ·
  $/m² (`/api/hexbins?unidad=uf`; sin el parámetro sigue en pesos).
- **Filtro por destino SII** en el panel de filtros: selección múltiple con
  los destinos de la comuna elegida y su conteo (Agrícola, Habitacional, Sitio
  Eriazo…). Filtra puntos, estadísticas y exportación, viaja en el permalink
  como `destinos=H,W` y queda en el cajetín del PNG. La API acepta el mismo
  parámetro en `/api/points`, `/api/stats` y `/api/export`.
- **Ficha del predio, el primer geoproceso del SIG.** El usuario entrega un
  polígono y recibe lo que el SIG sabe de él.
  - Entradas: «Medir» → Superficie → «Analizar predio»; vértices UTM pegados
    desde un plano (Buscar → «Predio por coordenadas UTM», huso 18S/19S);
    «Analizar» junto a cada capa KML con polígonos; «Analizar este predio»
    tras ubicar un predio CIREN por ROL.
  - Cruce en PostGIS con comuna, límite urbano y áreas protegidas, sobre
    geometría oficial sin simplificar (`npm run data:load:postgis`). Hasta
    que se carguen, esas secciones dicen «capa aún no cargada».
  - Relieve calculado al vuelo sobre Copernicus GLO-30: pendiente media, %
    por clase SAG, % sobre 30 y 45 % y rango de cotas.
  - Comparables CBR en un radio de 1 a 20 km, con mediana y P25–P75 por
    destino; los 100 más cercanos se dibujan en el mapa. «Solo superficie
    similar» los acota a entre la mitad y el doble del predio.
  - Descarga en GeoJSON (polígono + resumen + comparables) y CSV de
    comparables para Excel.

- **Filtro de años «desde–hasta» con histograma.** El panel de filtros
  muestra cuántas transacciones hay cada año en la comuna elegida.
  - Clic en una barra deja solo ese año; otro clic lo quita, y Mayús+clic
    extiende el rango.
  - Dos selectores (desde y hasta), con el conteo de cada año, hacen lo mismo
    con el teclado.
  - El rango que se ofrece es el de la comuna: Coyhaique, por ejemplo, parte
    en 2012 y no en 1994.
  - Volver a «todos» quita el filtro del enlace. Antes quedaba `anio_min=1994`
    activo.
  - El permalink lleva `anio_max`, y las fechas exactas pasan a un
    desplegable.
- **«Limpiar filtros».** Aparece arriba del panel cuando hay algún filtro
  activo, dice cuántos son y vuelve comuna, años, fechas, monto y superficie a
  su valor por defecto. La búsqueda por predio o ROL no se toca.

- **Capa «Conservadores de Bienes Raíces».** Un punto por oficina en su
  dirección real (95 de 100 ya ubicadas), con dirección, contacto, sitio web y
  «Cómo llegar». Al hacer clic se resaltan las comunas de su jurisdicción,
  aunque la capa de límites comunales esté apagada. Va en el permalink
  (`capas=conservadores`).

### Cambiado

- **Volver al mapa ya no descarga de nuevo las transacciones.** Al ir a
  `/privacidad` o `/estado` y volver, el conjunto cargado (puntos,
  estadísticas y facetas de la versión vigente) se reutiliza desde memoria; el
  sondeo de `/api/dataset` sigue ofreciendo «Hay datos nuevos» si entró una
  carga mientras tanto.
- **Panel «Acerca de este sitio» breve.** Nombre, versión, una línea de
  propósito y enlaces (código, privacidad). El detalle de datos publicados y
  analítica vive solo en `/privacidad`.
- **Sin el botón «Consulta NDVI» en la barra superior.** Ocupaba espacio en
  la vista principal para una herramienta poco usada; la serie mensual de
  NDVI sigue en «Capas › Herramientas de consulta», y el NDVI del área se ve
  con la capa «NDVI Visual».
- **La pantalla de carga enfoca la atención.** Cubre toda la página con una
  viñeta: el recuadro de carga queda nítido al centro y los bordes (cabecera
  y controles incluidos) se desenfocan y oscurecen. Mientras carga, la página
  no responde a toques ni teclado, así nada parece usable antes de tiempo.
  Un enlace discreto, **«Saltar y explorar el mapa mientras carga»**, la
  cierra: las transacciones siguen cargando en segundo plano, una píldora
  muestra el avance y otra avisa «✓ N transacciones cargadas» al terminar.
  Con «reducir transparencia» del sistema, solo oscurece.
- **Menos consultas al mover el mapa.** Suelos, recursos vegetacionales,
  humedales y propiedades rurales esperan a que el mapa se detenga (250 ms) y
  piden la imagen con el centro ajustado a una grilla: un paneo pequeño
  reutiliza la imagen ya cargada y dos usuarios en la misma zona piden la
  misma URL, que la CDN sirve desde caché. Medido: 20 paneos con cuatro capas
  pasaron de ~21 a 9 peticiones por capa. Las cuatro capas comparten ahora un
  solo ciclo de vida (`useViewportRaster`).
- **El límite de consultas ya no se presenta como caída del organismo.**
  `/api/*` responde 429 con el contrato de error común (`code:
  RATE_LIMITED`) y la cabecera `Retry-After`; la leyenda muestra «pausa
  breve» en ámbar y la capa (y el NDVI y el mapa de calor) se recarga sola al
  cumplirse el plazo. **Cambio de contrato** para clientes externos: antes el
  cuerpo era `{ "error": "Rate limit exceeded…" }` (un texto).

### Corregido

- **El mapa sin filtros mostraba un conjunto anterior al último ingreso de
  datos.** `/api/points` se sirve cacheado en el borde (`s-maxage=3600` más
  un día de `stale-while-revalidate`) porque el conjunto completo pesa ~31 MB;
  tras una carga nueva, la ruta sin filtros seguía entregando la copia
  anterior mientras CUALQUIER filtro —otra clave de caché— consultaba la
  tabla viva. En Panguipulli eso eran 1.185 transacciones contra 9.456, y en
  un encuadre cualquiera 116 puntos de 2024-2026 contra 325 de 2012-2026: el
  mapa parecía esconder los años antiguos hasta que se filtraba por año.
  Ahora el cliente resuelve primero la huella del conjunto en `/api/dataset`
  y la adjunta como `?ds=<token>` a puntos, estadísticas, facetas y mapa de
  calor: mientras los datos no cambian todo se sigue sirviendo desde el
  borde, y una carga nueva mueve sola la clave de caché de las cuatro rutas.
  Sin purgas manuales y sin perder la caché.
- **`npm run lint` y el CI de `main` estaban en rojo** por el Leaflet
  vendorizado del espejo estático (`espejo/sitio/vendor/`) y por la salida
  local de `open-next`: código de terceros y artefactos de build, ahora
  ignorados por ESLint.
- **La capa CONAF informa su estado en la leyenda.** Era la única capa remota
  que callaba: si el servicio caía o faltaba zoom, quedaba vacía sin
  explicación. Ahora muestra «acerca el mapa», «consultando», «listo»,
  «pausa breve» o el error con servicio y operación, como suelos y humedales.
- **El cajetín del PNG parte las líneas largas.** Los descargos extensos
  (propiedades rurales, licencias) se salían del recuadro blanco.

- **La pantalla de carga ya no queda trabada** cuando un permalink abre con
  las transacciones apagadas o un filtro devuelve 0 resultados: el clúster
  nunca avisaba que terminó de pintar. Ahora el arranque se da por cumplido
  al recibir los datos.

### Añadido

- **Capa de relieve (Copernicus GLO-30)**, en tres modos: **sombreado**
  para leer el terreno, **pendiente** en las clases A–I de la Pauta para
  Estudio de Suelos del SAG (2011) y **exposición** de laderas. Al hacer
  clic, «¿Qué hay aquí?» informa la cota, la pendiente en % y en grados, la
  clase y hacia dónde mira la ladera, a 30 m; si la pendiente llega a 45 %,
  avisa que ese es el umbral del bosque nativo de conservación y protección
  (Ley 20.283). Funciona desde zoom 10, entra al PNG y al enlace compartido.
  Es un modelo de superficie: en bosques y ciudades mide el dosel o los
  techos, y la leyenda lo advierte.
- **Medir distancias y superficies.** Botón «Medir» (regla) sobre «Ir a mi
  ubicación»: se marcan puntos en el mapa y se lee la distancia (m/km) o la
  superficie (m², ha) con su perímetro. Tocar el último punto termina una
  distancia y tocar el primero cierra una superficie; también Enter, Escape
  y Retroceso. Las mediciones fijadas quedan en el mapa y salen en el PNG.
  Es una medición referencial: la superficie legal es la del plano o el
  título.
- **Escala numérica** (`1:6.900`) junto a la barra de escala, en pantalla y
  en el PNG exportado.
- **Consulta integrada del punto («¿Qué hay aquí?»)**: un clic en el mapa
  abre un solo popup con las coordenadas (decimal y UTM) y una sección por
  cada capa activa: humedales, suelos, recursos vegetacionales y propiedades
  rurales (consultados en paralelo a sus servicios), áreas protegidas, límite
  urbano, comunas y catastro frutícola (resueltos en el navegador) y la celda
  del mapa de calor. Antes cada capa abría su propio popup y el último pisaba
  a los demás; un clic dentro de una comuna anulaba la consulta de suelos o
  humedales. Cada sección distingue «sin dato en este punto», «acerca el
  mapa», «no responde el servicio» y «demasiadas consultas seguidas» (el
  límite propio del SIG, que antes se informaba como caída del organismo).
  Pines CBR, líneas (caminos, drenaje, transmisión) y KML conservan su popup.
- **Permalink: la URL describe la vista del SIG.** Encuadre, capas
  encendidas, mapa base, filtros (con los mismos nombres de la API: `comuna`,
  `anio_min`, `monto_min`…), variable de bioclima y opciones del mapa de calor
  se escriben solos en la dirección mientras se usa el mapa, sin llenar el
  historial. Abrir ese enlace reconstruye la vista. Botón **«Compartir
  vista»** en la cabecera: copia el enlace en escritorio y abre la hoja de
  compartir del sistema en el celular. Cada valor del enlace se valida y lo
  inválido cae al valor por defecto. No viajan en el enlace las opacidades,
  la consulta NDVI ni las capas KML propias (no salen del navegador). Un
  enlace con `fondo=` no cambia el fondo guardado de quien lo abre.

---

## [0.2.0] — 2026-10-10

Segundo release. Siete capacidades nuevas sobre `v0.1.0` (humedales, bioclima,
NDVI en dos formas, ubicación GPS, KMZ y coordenadas del cursor), la
plataforma pasa a Node 22 y hay **un cambio incompatible en la API**: el
cuerpo de error de `/api/ndvi/serie` (ver «Cambiado»). Mientras el proyecto
siga en `0.x`, un cambio así sube el número menor, no el mayor.

### Añadido

- **Bioclima (WorldClim 2.1)**: temperatura media anual y precipitación
  anual, climatología 1970–2000, como imagen estática recortada a Chile y
  reproyectada a Web Mercator (75 KB entre ambas), con selector de variable y
  leyenda que comparte la rampa con el ETL (2026-09-03).
- **Lectura multicapa**: inspector «Capas activas» con la leyenda de cada
  capa encendida y **opacidad por capa**; el PNG respeta el alfa elegido
  (2026-09-07).
- **Serie mensual de NDVI** (`/api/ndvi/serie`): 36 meses de mediana, P25/P75
  y fracción descartada para un punto o un polígono de hasta 3 km, desde
  Sentinel-2 L2A (2026-09-17).
- **NDVI Visual (Sentinel-2)**: raster de vigor vegetal compuesto en el
  servidor por cada vista del mapa, desde zoom 10, con la escena más despejada
  de los últimos 45 días (2026-09-27).
- **Nuevo panel de capas** (`LayerSidebar`): dock en escritorio y cajón
  inferior en móvil, con buscador y grupos (2026-09-27).
- **Coordenadas del cursor** al pie del mapa, como la barra de estado de
  Google Earth Pro: decimales, sexagesimales y UTM 18S/19S (2026-10-06).
- **«Ir a mi ubicación»**: botón abajo a la derecha del mapa que pide una
  posición al GPS del dispositivo, centra el mapa y deja el punto azul con su
  círculo de precisión. Siempre informa la precisión (y advierte si supera
  500 m, típico de una ubicación por IP o wifi) y explica cada falla: permiso
  denegado, sin señal, tiempo agotado o conexión no segura. La posición nunca
  sale del navegador.
- **Capa Humedales (MMA)**: Inventario Nacional de Humedales (~118 mil
  polígonos por tipo: continentales, artificiales, marinos y costeros) y los
  137 humedales urbanos declarados bajo la Ley 21.202, con su resolución
  exenta, enlace a la BCN y expediente. Capa dinámica remota (PNG por viewport
  desde zoom 8 + consulta por clic) contra el servicio oficial
  `SIMBIO_HUMEDALES`, licencia CC0. Informa su estado a la leyenda y entra al
  PNG exportado con su atribución.
- **Carga de archivos KMZ** en «Mis capas», además de KML. El ZIP se abre en
  el navegador (fflate): se toma `doc.kml` (o el primer `.kml` menos profundo)
  y se ignoran íconos e imágenes; tope de 150 MB descomprimido contra bombas ZIP.

### Cambiado

- **Neutro es el mapa base por defecto** (OpenStreetMap desaturado, oscuro o
  claro según el sistema): es el lienzo correcto para el mapa de calor
  (2026-10-06).
- **Node 22** en CI y en Vercel (`engines.node: 22.x`); Node 20 está fuera de
  soporte desde abril de 2026. El runner de CI queda fijo en `ubuntu-24.04`
  y la CI ahora también ejecuta `npm run build`.

### Seguridad

- **`sharp` 0.35.4 → 0.35.5** (dependencia de `next`). Cierra
  GHSA-wq5f-xc86-pv6w (alta, vía `librsvg`); `npm audit --omit=dev` vuelve
  a 0. El mismo cambio repone `fflate` en el `package-lock.json`: faltaba
  desde la carga de KMZ y `npm ci` fallaba en CI.
- **`POST /api/ndvi/serie` rechaza cuerpos de más de 1 MB** (413
  `BODY_TOO_LARGE`) antes de parsearlos; antes `req.json()` aceptaba
  cualquier tamaño y recién después contaba vértices.
- **Next.js 16.3.4 → 16.3.8.** Cierra GHSA-vcvr-r3jv-pc5j (crítica, RCE en
  `next/og`; el proyecto no usa `ImageResponse`, pero la versión vulnerable
  iba en producción). `npm audit --omit=dev` queda en 0.
- **Los rate limiters en memoria ya no crecen sin techo.** Guardaban una
  entrada por cada IP vista mientras la instancia siguiera caliente; ahora
  hay una sola implementación (`createRateLimiter` en `src/lib/security.ts`)
  que barre las IP inactivas, compartida por la API general, la analítica y
  las dos rutas NDVI.

### Corregido

- **Una falla de las transacciones CBR ya no bloquea el mapa.** El aviso «No
  se pudieron cargar los datos del mapa» cubría todo el mapa y se tragaba los
  clics, así que las demás capas (que sí funcionaban) quedaban inutilizables.
  Ahora es un aviso arriba del mapa y el resto sigue respondiendo.

- **Apagar una capa mientras descargaba la dejaba pegada en el mapa.** Seis
  de las siete capas GeoJSON estáticas no abortaban el `fetch`: al llegar el
  archivo se montaban igual, sin que ningún control pudiera quitarlas.
- **El cajetín del PNG describía mal el mapa de calor.** Decía «seis clases
  por cuantiles», el método de cuando se dibujaban hexágonos; hoy es una
  superficie interpolada y el texto lo dice. Es el anexo de un informe de
  tasación: tiene que describir el mapa que acompaña.
- **El link «Ver ficha oficial» de áreas protegidas solo acepta http(s).**
  `esc()` no impedía un `javascript:` en `url_fuente`.
- **`%` y `_` en los filtros de predio y ROL se buscan literalmente.** Antes
  actuaban como comodines de `ILIKE`: `?rol=_` devolvía toda la base. El
  término además queda acotado a 100 caracteres.

### Cambiado

- **Contrato de error único en la API.** `/api/ndvi/serie` respondía
  `{error:{codigo,mensaje}}` y `/api/ndvi/export` mezclaba códigos en español;
  ambas usan ahora `{error:{code,message,service,operation}}` con códigos en
  inglés (`INVALID_POINT`, `RATE_LIMITED`, `UPSTREAM_TIMEOUT`, …), igual que
  los proxies ArcGIS. El `message` sigue en español. Cambio incompatible
  para clientes externos que leyeran `codigo`/`mensaje`.
- El preflight CORS de `/api/ndvi/serie` y `/api/analytics` anuncia `POST`.

### Interno

- **Tests unitarios con Vitest** (`npm test`, también en CI): filtros,
  proxies ArcGIS, rate limiter, hexbins, superficie de calor, rampas y ROL.
- `@types/geojson` declarado explícitamente (llegaba de forma transitiva).
- **`MapView.tsx` de 2601 a ~1120 líneas.** Los popups pasan a
  `src/lib/map-popups.ts` (funciones puras con tests) y cada capa a su hook en
  `src/components/map/`. Las siete capas GeoJSON estáticas comparten
  `useStaticGeoJsonLayer`.
- **`page.tsx` de 1286 a ~810 líneas**: datos CBR, búsqueda por ROL, capas
  KML y consulta NDVI pasan a hooks en `src/hooks/`; el cajetín del PNG a
  `src/lib/export-metadata.ts` (con tests).

- `geotiff` y `pngjs` pasan a `dependencies`: los usa el renderer NDVI en
  runtime, no solo el ETL.
- Los helpers de los proxies ArcGIS (suelos, vegetacional, propiedades
  rurales) se consolidan en `src/lib/arcgis-proxy.ts` (`fetchArcGis`,
  `readIdentifyParams`, `readExportParams`, `isPngBody`, `pngResponse`); las
  rutas que estaban comprimidas en una línea vuelven a ser legibles. Sin
  cambios de contrato.

### Añadido

- **Registro de acceso a la API de datos.** Cada consulta a `/api/points` y
  `/api/export` queda registrada desde el proxy (antes de la caché de la CDN),
  incluidas las que no vienen del navegador (curl, scripts): origen
  (`site`/`external`), cliente, formato y nombres de filtros. Sección nueva en
  `npm run analytics:report` y vista `analytics.api_access`.
- **Exclusión del administrador.** Entrar con `?analytics=off` deja una cookie
  que excluye a ese navegador de toda la analítica (`?analytics=on` la borra).

- **Analítica interna sin cookies.** Registra visitas, ubicación general
  (país/región/ciudad), dispositivo, tiempo de carga del mapa, tiempo activo y
  qué funciones se usan (capas, filtros, exports, NDVI…), en un esquema propio
  de Neon con un rol de solo escritura. No guarda IP ni valores de filtros,
  respeta Do Not Track / GPC y purga a los 13 meses. Reporte con
  `npm run analytics:report`.

### Corregido

- **El export a PNG vuelve a funcionar.** Estaba roto por **tres** fallos
  encadenados, cada uno oculto tras el anterior — el segundo y el tercero solo
  aparecieron al arreglar el que tenían delante:
  1. `drawCbrMarkers` llamaba `cluster.getAllChildMarkers()` sobre el
     `MarkerClusterGroup`; ese método solo existe en `L.MarkerCluster`. Se usa
     `getLayers()`, que es el equivalente del grupo. Los tipos de
     `@types/leaflet.markercluster` declaran el método en el grupo, así que
     `tsc` nunca lo detectó.
  2. El sprite del pin no rasterizaba: un `.replace('<svg ', 'xmlns="…" ')`
     pensado para *insertar* el namespace en realidad **sustituía** la etiqueta
     de apertura y dejaba XML inválido. El `xmlns` ya venía en `cbrPinSvg()`,
     así que el `replace` sobraba entero.
  3. `getVisibleParent()` devuelve `null` cuando ningún ancestro del marcador
     tiene icono en el DOM — la norma con ~85k puntos, casi todos fuera del
     viewport. Faltaba el guard y el primer marcador fuera de pantalla tiraba
     `Cannot read properties of null (reading 'getLatLng')`.

  Los tres puntos quedan documentados en el código con la razón de ser del
  arreglo, para que nadie los revierta «simplificando».

### Añadido

- **Aviso visible cuando el export falla.** Antes el botón volvía a su estado
  normal y la excepción moría en la consola: el usuario pulsaba y no pasaba
  nada. Ahora aparece un banner descartable con el detalle del error, que es
  además lo que permitió encontrar los fallos 2 y 3.

### Problemas conocidos (nuevos)

- Las burbujas de clúster del PNG se pintan de un azul plano (`#5fb7e0`),
  mientras que en pantalla la librería las colorea por conteo (verde <10,
  amarillo <100, naranja ≥100). La lámina exportada no refleja la codificación
  visual de la pantalla.

---

## [0.1.0] — 2026-08-28

Primer release etiquetado.

### Añadido

- **Selector de mapa base** (`BasemapSwitcher`), al estilo de Google Maps: un
  control de miniaturas en la esquina inferior izquierda con cinco lienzos —
  **OpenStreetMap** (por defecto, a color), **Neutro** (los mismos tiles
  desaturados, el fondo correcto para el mapa de calor de valor), **Satélite**
  (ortoimagen Esri World Imagery con etiquetas), **Topográfico** (OpenTopoMap,
  curvas de nivel y sombreado SRTM) y **Sin fondo** (solo capas temáticas,
  para láminas limpias). Las miniaturas son tiles reales de cada proveedor
  sobre el mismo encuadre, así que la elección se hace mirando el resultado.
  La preferencia se recuerda entre sesiones.
- El PNG exportado sigue el mapa base elegido: el mismo filtro en pantalla y
  en el canvas, y la atribución obligatoria de cada proveedor (ODbL de OSM,
  CC-BY-SA de OpenTopoMap, la fórmula de Esri para la ortoimagen).
- **Monitor de actualizaciones** (`UpdateNotice`): avisa en el DOM cuando se
  despliega una versión nueva mientras el SIG está abierto, con botón
  **Actualizar**. Es descartable, nunca recarga solo y advierte que al
  recargar se pierden filtros, encuadre y capas KML cargadas.
- `GET /api/version` — identidad del despliegue (versión + build) que consume
  el monitor.
- Política de versionado documentada (`src/lib/version.ts`, `AGENTS.md`) y
  este `CHANGELOG.md`.

### Cambiado

- El mapa base ya no se decide por el tema del sistema. `prefers-color-scheme`
  sigue eligiendo la variante clara u oscura del lienzo **Neutro**, pero el
  lienzo lo elige el usuario.
- La rampa del mapa de calor pasa a `plasma` sobre la ortoimagen aunque el
  sistema esté en tema claro: la rampa clara de tasación se perdía sobre el
  satélite.
- `MAP_MAX_ZOOM` (19) con `maxNativeZoom` por proveedor: cambiar de un fondo
  con z19 a OpenTopoMap (z17) reescala el último nivel en vez de dejar el
  viewport en blanco.
- Se adopta versionado explícito. `package.json` conserva el `0.1.0` que dejó
  `create-next-app`, pero ahora el número significa algo: es el primer punto
  etiquetado y a partir de aquí se mueve según la política de
  `src/lib/version.ts`.

### Problemas conocidos

Se etiqueta declarándolos, no ocultándolos. Detalle, evidencia y causa raíz en
[`docs/auditoria-ux-2026-08.md`](./docs/historico/auditoria-ux-2026-08.md).

- **El export a PNG está roto.** `drawCbrMarkers` llama
  `cluster.getAllChildMarkers()` sobre el `MarkerClusterGroup`, método que solo
  existe en `L.MarkerCluster`. Pulsar «Exportar PNG» no descarga nada y no
  muestra error. Los tipos de `@types/leaflet.markercluster` lo declaran en el
  grupo, así que `tsc` no lo detecta.
- Faltan herramientas básicas de visor SIG: lectura de coordenadas (lat/lon y
  UTM 19S), escala numérica, medición y opacidad por capa.
- Las leyendas viven dentro del panel de capas y quedan cortadas con varias
  capas activas; el mapa de calor se dibuja sin su escala de color visible.

### Notas de proveedores

Verificado el 2026-08-28 (HTTP 200 + CORS `*`): `tile.openstreetmap.org`,
`tile.opentopomap.org`, `server.arcgisonline.com` (World_Imagery y
Reference/World_Boundaries_and_Places). Siguen descartados CARTO
(estampa «API KEY REQUIRED» en cada tile), Stadia/Stamen (401 sin API key) y
`tiles.wmflabs.org/hillshading` (servicio retirado).

---

## Prehistoria sin versionar — 2026-06-26 … 2026-08-27

Sin changelog ni tags: el proyecto se desarrolló entero contra el `0.1.0` por
defecto de `create-next-app`, y el historial de ese tramo vive en los commits
(68 al momento de etiquetar `v0.1.0`). A grandes rasgos, ahí se construyó el
mapa de transacciones CBR sobre Neon, el panel de filtros y estadísticas, el
buscador de direcciones, las capas de áreas protegidas (RNAP), límite urbano
(PRC), límites comunales (DPA), red caminera (MOP), red de drenaje (DGA),
líneas de transmisión, catastro frutícola (CIREN-ODEPA), suelos agrológicos
(CIREN), recursos vegetacionales (CONAF) y propiedades rurales (CIREN), el
mapa de calor de valor ($/m²) con `ST_HexagonGrid`, la carga de KML del
usuario y el export a PNG con cajetín de trazabilidad legal.
