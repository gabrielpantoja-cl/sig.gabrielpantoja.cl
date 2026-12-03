# Roadmap del SIG de suelo — `sig.gabrielpantoja.cl`

> Documento vivo. Última actualización: 2026-11-22.
> Próxima revisión sugerida: trimestral o cuando se cierre una fase.
>
> **¿Retomas el proyecto?** Lee primero [«Por dónde retomar»](#por-dónde-retomar):
> la cola ordenada de lo siguiente que conviene hacer. El horizonte largo está
> en [«Ruta GIS de largo plazo»](#ruta-gis-de-largo-plazo-horizontes-h1h5).
>
> **Este proyecto es open source** ([MIT](../LICENSE)) y se desarrolla
> públicamente en https://github.com/gabrielpantoja-cl/sig.gabrielpantoja.cl.
> Este documento contiene exclusivamente decisiones y prioridades publicables.

## Visión

Convertir el SIG en una plataforma **geoespacial integrada** que sirva tres públicos
simultáneamente en una sola vista: **tasación rural, ecoinformática y conservación**.

### Para tasadores / peritos rurales:
Visualizar, en una sola vista, qué es cada predio, qué se puede hacer en él, qué 
restricciones tiene y cuánto paga el mercado por predios comparables. Tres direcciones:

1. **Datos del predio**: capas rurales (Catastro Frutícola, deslindes prediales, ROL
   validado contra CIREN).
2. **Restricciones del predio**: derechos de agua, áreas protegidas, zonas de riesgo,
   erosión, bosque nativo, planes reguladores.
3. **Inteligencia de mercado**: comparador de transacciones, estadísticas con cuartiles
   (no solo promedio), series de tiempo, exportación a DXF. — *En producción: el
   mapa de calor de valor ($/m², `/api/hexbins`); fases pendientes en
   [`plan-mapa-de-calor.md`](./plan-mapa-de-calor.md).*

### Para ecoinformáticos / investigadores en conservación:
Acceder a capas de **biodiversidad, hidrología, vegetación y clima** con series temporales
para análisis de paisaje, nichos ecológicos, cambio climático y fragmentación de hábitats.
Cuatro direcciones:

1. **Bioclima e hidrología**: temperatura, precipitación, índices de aridez, ciclo del agua.
2. **Cobertura y cambios**: NDVI dinámico, uso de suelo, bosque nativo, monitoreo temporal.
3. **Eventos naturales**: incendios, inundaciones, glaciares como indicadores.
4. **Análisis espacial**: corredores biológicos, conectividad, fragmentación derivada de
   capas base.

**Las cuatro direcciones se sirven en la misma vista**, con la misma UX ya probada
(paneles flotantes, capas estáticas + dinámicas, atribución obligatoria, selectors de
rango temporal para series).

## Estado actual (al 2026-10-26)

**Diecisiete capas en producción** (detalle técnico en
[`arquitectura-capas.md`](./arquitectura-capas.md)):

| # | Capa | Tipo | Peso |
|---|---|---|---|
| 1 | Transacciones CBR (~215k puntos) | Sin filtros: archivo estático diario (`NEXT_PUBLIC_PUNTOS_URL`); con filtros: Neon vía `/api/points` (8 partes cacheables) | ~61 MB JSON sin comprimir |
| 2 | Mapa de calor de valor ($/m²) | Derivada (PostGIS `ST_HexagonGrid` + interpolación) | — |
| 3 | Propiedades rurales (CIREN) | Dinámica remota (PNG por viewport + `identify`) | — |
| 4 | Áreas protegidas (RNAP) | Estática | 6,0 MB |
| 5 | Límite urbano (PRC) | Estática | 0,9 MB |
| 6 | Límites comunales (DPA) | Estática | 2,8 MB |
| 7 | Red caminera (MOP) | Estática | 6,2 MB |
| 8 | Red de drenaje (DGA) | Estática | 13,9 MB |
| 9 | Catastro frutícola (CIREN) | Estática | 31,5 MB |
| 10 | Líneas de transmisión eléctrica | Estática | 3,1 MB |
| 11 | Recursos vegetacionales (CONAF) | Dinámica remota (PNG por viewport + `identify`) | — |
| 12 | Suelos agrológicos (CIREN) | Dinámica remota (PNG por viewport + `identify`) | — |
| 13 | Bioclima (WorldClim) | Estática, PNG reproyectado | 75 KB |
| 14 | NDVI Visual (Sentinel-2) | Dinámica remota (PNG compuesto en el servidor por viewport) | — |
| 15 | Humedales (MMA): inventario nacional + urbanos Ley 21.202 | Dinámica remota (PNG por viewport + `identify`) | — |
| 16 | Relieve (Copernicus GLO-30): sombreado, pendiente SAG A–I, exposición | Dinámica remota calculada por nosotros (COG de AWS → PNG por viewport + valor por punto) | — |
| 17 | Conservadores de Bienes Raíces (oficinas + jurisdicción) | Dinámica (Neon vía `/api/conservadores`) | — |

Además:

- **Capas KML/KMZ del usuario**, procesadas en el navegador; nunca salen del
  dispositivo (`src/lib/kml.ts`; KMZ desde 2026-10-06). Desde v0.4.0
  (2026-11-15) un color por polígono, botón «aleatorio», color elegible por
  capa y guardado en el navegador (IndexedDB, `src/lib/kml-store.ts`);
  desde v0.5.0 respeta los colores de Google Earth si el archivo los trae.
- **Coordenadas del cursor** al pie del mapa (decimal, GMS y UTM 18S/19S,
  2026-10-06) y **Neutro** como mapa base por defecto.
- **Panel de capas** `LayerSidebar` (dock en escritorio, drawer en mobile, con
  buscador y grupos) e inspector «Capas activas» con opacidad por capa.
- **Selector de mapa base** (cinco fondos), **export PNG** con cajetín y
  **analítica interna sin cookies**.
- **Herramientas**: «¿Qué hay aquí?» (consulta integrada), medición de
  distancias y superficies, escala numérica, «Ir a mi ubicación» y permalink.
- **Ficha del predio** (2026-10-26, primer geoproceso; ver
  [Geoprocesos](#geoprocesos-ficha-del-predio-2026-10-26)): el polígono entra
  dibujado, por vértices UTM, desde un KML o por ROL CIREN, y se cruza con
  comuna, límite urbano, áreas protegidas, relieve y comparables CBR.
  Descarga GeoJSON y CSV. Las tres capas oficiales esperan su carga en PostGIS.

**Desde 2026-11-13** (v0.3.1–v0.3.7): las rutas CBR caen a una copia diaria
de solo lectura si la base principal falla; `/estado` y el panel «Acerca de»
dicen qué base atiende el mapa; la carga sin filtros sale de un archivo
estático y no gasta cuota de ninguna base; las descargas de puntos se
cancelan y reintentan si se cuelgan.

`public/data/` pesa **62 MB**, la mitad del catastro frutícola: es lo que
empuja la «Migración de almacenamiento» de más abajo.

## Por dónde retomar

Cola corta y ordenada. Al cerrar un ítem, tacharlo aquí y en su sección, y
subir el siguiente. **Regla:** la deuda marcada 🔴 va antes que cualquier
capa nueva; con la 🟡 se intercala (una deuda por cada capa o función).

| # | Qué | Por qué ahora | Sección |
|---|---|---|---|
| 0 | 🔴 Cargar las capas oficiales en PostGIS (`db/capas.sql` + `npm run data:load:postgis`) | La ficha del predio ya está en producción, pero comuna, límite urbano y áreas protegidas responden «capa aún no cargada» hasta que se carguen. Requiere el rol owner de Neon | [Geoprocesos](#geoprocesos-ficha-del-predio-2026-10-26) |
| 1 | ~~🟡 Etiquetar `v0.3.0`~~ — hecho el 2026-11-13 (hoy en `v0.3.7`) | | [Deuda › Plataforma](#plataforma-y-release) |
| 1a | 🔴 Etapa B de los puntos: filtros y estadísticas en el navegador desde el archivo estático | La carga sin filtros ya no toca la base, pero cada filtro sigue pidiendo `/api/points` y `/api/stats`. Hay que replicar el cálculo de `/api/stats` en el cliente (ver [`estadisticas.md`](./estadisticas.md)) y verificarlo contra la API. Primer paso más barato: agregados precalculados por región y comuna publicados junto al archivo de puntos (ver [Ideas desde exploradores de transacciones](#ideas-desde-exploradores-de-transacciones-y-coberturas-revisión-2026-11-22)) | [Rendimiento](#rendimiento-nuevo-2026-10-10) |
| 1b | ~~🟡 Monitor externo de `/api/health`~~ — hecho el 2026-11-29 | Que avise si `datos.nivel` deja de ser `al-dia` o si `servicio` pasa a `respaldo`; hoy una caída se nota tarde | [Deuda › Seguridad](#seguridad-y-operación) |
| 1c | 🟡 Inventario del contrato público de `/api/*` (camino a `1.0.0`) | Requisito de `1.0.0`: decidir qué rutas son públicas y cuáles internas, documentarlas (OpenAPI) y fijar una política de cambios | [Deuda › Seguridad](#seguridad-y-operación) |
| 2 | ~~🟡 Filtro de transacciones: UF, destino, rango de años, encuadre~~ — hecho el 2026-10-26 | Quedan en la sección los 🟢 menores (caché desfasada, conteo con/sin monto, descarga por subconjunto) | [Filtro de transacciones](#filtro-de-transacciones-diagnóstico-2026-10-23) |
| 3 | 🟡 Límite de consultas, parte 3: cupos separados por costo (datos / imágenes / consultas) y tope global por organismo | Las partes 1 y 2 (grilla + debounce, 429 honesto) ya están; con varias capas remotas el cupo único de 60/min se sigue agotando | [Deuda › Seguridad](#seguridad-y-operación) |
| 4 | 🟡 Dividir `LayersControl.tsx`, `MapView.tsx` y `page.tsx` | Siguen creciendo (1.666, 1.275 y 1.006 líneas) | [Deuda › Frontend](#arquitectura-del-frontend) |
| 5 | 🟡 Derechos de agua DGA (76k puntos, sin nombre del solicitante, datum convertido) | Endpoint masivo verificado el 2026-10-18; el agua pesa tanto como el suelo en la tasación | [§ 2.2](#22-derechos-de-aprovechamiento-de-aguas-dga---investigación) |
| 6 | 🟢 Humo E2E con Playwright | Protege el export PNG y las capas remotas | [Deuda › Tests](#tests) |
| 7 | 🟢 Carta IGM 1:50.000 | El relieve ya está (Copernicus); falta la toponimia rural oficial | [§ 1.4](#14-carta-topográfica-igm-150000-vía-mop-rest-sit---aprobada-en-cola) |
| 8 | 🟢 Eventos históricos de remoción en masa (Sernageomin) | Fuente oficial verificada el 2026-10-18; contexto, no zonificación | [§ 2.3](#23-sernageomin--peligros-geológicos-remociones-en-masa-volcanismo) |
| 9 | 🟢 NDVI antes / después (dos fechas y su diferencia) | Leer incendios, cosechas, humedales que se secan | [§ 5.2](#52-ndvi-sentinel-2---en-producción-2026-09-17--2026-09-27) |
| 10 | 🟢 Riqueza de especies GBIF con esfuerzo de muestreo | Biodiversidad sin confundir «sin muestreo» con «sin especies» | [Investigación](#investigación-y-datos-abiertos) |
| 11 | 🟡 `db/web.sql`: `web_readonly` con SELECT por columna, solo lectura y `statement_timeout` | Revisión de seguridad 2026-10-26: los permisos del rol no están en el repo y una credencial filtrada expondría PII. Requiere el rol owner de Neon | [Deuda › Seguridad](#seguridad-y-operación) |
| 12 | 🟡 Objetivos táctiles de 48 dp y service worker para terreno | Prueba en Android 2026-10-26: 43 controles miden menos de 40 px; la PWA ya se instala pero no funciona sin señal | [Accesibilidad y mobile](#accesibilidad-y-mobile-auditoría-2026-08-28) |
| 13 | 🟢 Láminas de informe: modo lámina por URL, `window.sig`, script de captura y MCP local | Hoy las láminas se capturan desde fuera con *monkey-patching* de Leaflet; la fase 1 trae además la señal `sig:listo` que necesita el humo E2E (#6) | [Láminas de informe](#láminas-de-informe-y-control-automatizado-propuesta-2026-11-07) |

## Criterios de priorización

Cada ítem se evalúa en una matriz rápida de 4 ejes (ambos públicos cuentan):

- **Valor para tasación rural** — ¿acelera una decisión del perito? (alto =
  reduce horas-hombre en gabinete, medio = contexto, bajo = nice-to-have).
- **Valor para ecoinformática** — ¿es crítico para análisis de biodiversidad,
  cambio climático, fragmentación o degradación? (alto = backbone del análisis,
  medio = contexto, bajo = enriquecimiento).
- **Accesibilidad del dato** — público, oficial, descargable en masa
  (alto), o solo accesible vía visor web/API no documentada (bajo).
- **Costo de implementación** — S (≤ 1 día), M (≤ 1 semana), L (> 1 semana
  o dependencias externas pesadas).

Reglas duras (heredadas de AGENTS.md y `arquitectura-capas.md`):

- Solo datos **públicos y oficiales**, sin PII (Ley 19.628).
- Atribución obligatoria en 3 lugares (panel, popup, meta.json).
- Nada de WMS teselado contra servidores del Estado — `L.ImageOverlay`
  con `moveend`, según la lección CIREN documentada.
- El dato geoespacial es **referencial, solo visualización**; para uso
  normativo se remite a la fuente original.

## Fase 1 — Fundamentos rurales

### 1.1 Catastro Frutícola CIREN-ODEPA — ✅ en producción (2026-07-16)

Estático desde IDE Minagri (`IDEMINAGRI/CATASTRO_FRUTICOLA`, ~95k productores).
El servicio público solo trae especie, ROL y comuna: variedad, superficie, riego
y fecha de plantación son producto comercial de CIREN. El año que se muestra es
el del **levantamiento regional**, nunca el de plantación.

### 1.2 Propiedades rurales CIREN — ✅ en producción (2026-08-28)

Capa dinámica remota (`IDEMINAGRI/PROPIEDADES_RURALES`, 14 sublayers
regionales) con búsqueda exacta por ROL + comuna y descarga de la geometría solo
del resultado elegido. Polígonos y ROL referenciales: no acreditan dominio,
deslindes ni vigencia registral. Se descartó traer la geometría a `public/data/`:
consultable no significa redistribuible.

### 1.3 Búsqueda mejorada por ROL/predio (usando la API pública CIREN)

- **Fuente**: API pública de IDE Minagri — endpoint
  `valida-rol-comuna` (`https://api-ideminagri.ciren.cl/api/validador/`).
  Accesible sin autenticación.
- **Qué agrega**: cuando el usuario escribe un ROL en el buscador,
  validar en tiempo real que (a) el ROL existe para esa comuna, (b)
  está aproximadamente en el lugar donde dice el CBR, (c) tiene
  coincidencia con la capa Catastro Frutícola si está activa. Mejora la
  confianza del "buscar por ROL" sin agregar geometría nueva.
- **Tipo**: **API de servidor** (route handler nuevo, sin nueva capa
  visual).
- **Esfuerzo**: **S-M** — añadir `src/lib/ciren-rol.ts` con rate-limit
  client-side (recomendable: cachear en memoria de proceso del route
  handler 24 h por `(rol, comuna)`); cablear en `GeocoderSearch.tsx`.
- **Riesgos**: CIREN no garantiza SLA; usar cache LRU en servidor y
  fallback silencioso al modo actual si el endpoint está caído.
- **Nota (2026-10)**: la búsqueda por ROL contra la capa de propiedades rurales
  ya existe (§ 1.2); lo que falta es validar en vivo el ROL de los puntos CBR.

### 1.4 Carta topográfica IGM 1:50.000 (vía MOP rest-sit) — 🟢 **aprobada, en cola**

> **Documentada y priorizada el 2026-09-07. Aún NO implementada.** El servicio
> se sondeó y verificó en vivo. **Decisión tomada**: entra como *capa temática
> con opacidad ajustable*. Su prerrequisito duro, la opacidad por capa, **ya
> está hecho** (2026-09-07): la capa está desbloqueada.

- **Fuente**: `https://rest-sit.mop.gob.cl/arcgis/rest/services/MAPA_BASE/IGM50/MapServer`
  — MapServer publicado por IDEMOP (MOP) con la cartografía regular del
  **Instituto Geográfico Militar a escala 1:50.000**. El propio servicio se
  declara: `copyrightText: "Instituto Geográfico Militar"` y
  `documentInfo.Title: "Mapa base IGM 50.000"`.

**Lo verificado el 2026-09-07** (dos consultas de metadata y un export; es el
mismo host que colapsó con la red vial, así que se sondeó con cuidado):

| Propiedad | Valor | Consecuencia |
|---|---|---|
| `currentVersion` | 10.21 | El mismo ArcGIS frágil de VIALIDAD: sin `f=geojson`, sin paginación |
| `capabilities` | `Map,Query,Data` | Sirve `export` e `identify`; no hay descarga masiva |
| `singleFusedMapCache` | `false` | **Sin caché de teselas**: cada request se renderiza en el momento |
| `exportTilesAllowed` | `false` | El servicio prohíbe explícitamente extraer el teselado |
| `maxRecordCount` | 1.000 | Techo por consulta, y sin paginación para saltarlo |
| `spatialReference` | 3857 nativo | No hay que reproyectar nada |
| `maxImageWidth/Height` | 4.096 | De sobra para un viewport |
| Latencia medida | metadata 0,12 s · **export 1024×683 = 675 KB en 7,2 s** | Ver «lo que hay que decidir» |
| CORS | sin `Access-Control-Allow-Origin` | El proxy en `/api/*` es obligatorio, no opcional |

Las 24 subcapas, agrupadas por lo que aportan:

- **Relieve** — `13 Curvas de Nivel` (polilínea; campos `TIPO`, `ZV2` = cota,
  `LENGTH`; visible bajo 1:250.000), `3 Puntos acotados` (cotas puntuales,
  bajo 1:100.000), `14`/`20 Fisiografía` (líneas y áreas).
- **Toponimia oficial** — `2 Nombres Geográficos` y `0 Anotaciones`. Es lo que
  ninguna otra capa del SIG tiene.
- **Hidrografía IGM** — `4` puntos, `15` líneas, `18` áreas (independiente de
  la red DGA que ya está en producción).
- **Contexto** — `17 Viario`, `6`/`21 Población`, `19 Zonas de vegetación`,
  `22 Áreas de transporte`, `23 Industria`, `9-12 DPA`.

**Qué agrega** (y es justamente lo que hoy falta):

- **Para tasación rural**: (a) **relieve** — no hay ninguna capa en el SIG que
  muestre pendiente, y la pendiente manda en el valor de un predio rural; hoy
  el perito tiene que salir a otra herramienta. (b) **Toponimia rural
  oficial** — las escrituras del Conservador describen el predio por nombre
  («predio denominado El Laurel», «sector Angachilla»), no por ROL ni por
  coordenada. La carta IGM es la fuente canónica de esos nombres en Chile y
  permite amarrar la descripción de la escritura a un lugar del mapa. En la
  prueba sobre Valdivia aparecieron decenas de nombres de sector que no están
  ni en OSM ni en la red vial MOP.
- **Para ecoinformática**: valor bajo-medio. Las curvas sirven de contexto,
  pero un análisis necesita un DEM manipulable, no una carta rasterizada (ver
  la alternativa al final).

**Tipo de capa: dinámica remota, y no por elección.** Dos bloqueos
independientes, cada uno suficiente por sí solo:

1. **Legal.** La cartografía del IGM está protegida por la Ley 17.336 de
   propiedad intelectual y se **vende** (tienda oficial: 1:50.000 y 1:250.000
   en papel, JPG, SHP y GEOTIFF), y sus condiciones exigen no separar de la
   obra la identificación del titular. Traer los vectores a `public/data/` y
   republicarlos desde un repo MIT sería redistribuir una obra que no es
   libre. Consumir la imagen renderizada por el servicio oficial del MOP, con
   la atribución «Instituto Geográfico Militar» a la vista, es la vía
   defendible — y es exactamente lo que ya hacemos con CIREN.
2. **Técnico.** Aunque fuera libre: ArcGIS 10.21, 1.000 registros por
   consulta, sin paginación, y este mismo host respondió 500 en TODO el
   servicio por más de 30 minutos tras la descarga masiva de la red vial
   (`fuentes-gis-chile.md` § ecosistema MOP). Un ETL de curvas de nivel
   nacionales lo tumbaría.

Corolario: **no escribir `scripts/build-igm.mjs`**. Esta capa es un clon del
patrón de suelos CIREN — `/api/igm/export` + `/api/igm/identify` +
`L.ImageOverlay` refrescado en `moveend` — o no es.

**Esfuerzo: S-M.** El patrón está resuelto tres veces (suelos, vegetacional,
propiedades rurales): es copiar `src/lib/suelos.ts` y `src/app/api/suelos/*`
cambiando endpoint, `layers=show:...` y leyenda. Un día si no aparece nada
raro.

**Lo que hay que decidir antes de implementar** — este es el trabajo real, no
el código:

- [x] **¿Capa temática o mapa base? → capa temática** (decidido 2026-09-07).
      Es una carta completa, no un tema: trae
      su propio relleno de suelo, hidrografía, viario y toponimia, y tapa el
      mapa base. Como entrada del `BasemapSwitcher` («Topográfico IGM») sería
      más honesta visualmente y competiría con OpenTopoMap, pero el switcher
      está construido sobre `L.TileLayer` con URL de teselas
      (`src/lib/basemap.ts`) y esto es un export por viewport a través de un
      proxy: **mecanismos distintos**. Como capa temática entra sin tocar el
      switcher, pero exige opacidad ajustable sí o sí — que hoy no existe y
      está en el backlog de la auditoría UX. **Se eligió la capa temática**:
      no fuerza al switcher a soportar dos mecanismos distintos, y la opacidad
      resuelve el problema visual que motivaba la otra opción.
- [ ] **7,2 segundos por viewport.** CIREN sano responde en ~1,2 s; esto es 6×
      más lento y sin caché de teselas del lado del servidor. Con `moveend`
      encadenados la experiencia sería mala. A evaluar: gate de zoom más alto
      que el de suelos, debounce largo, pedir solo el subconjunto útil
      (`layers=show:2,3,13,14` = relieve + nombres, que debería renderizar
      bastante más rápido que las 24) y caché en el route handler por bbox
      redondeado.
- [ ] **Qué subcapas mostrar.** Encender las 24 duplica hidrografía (ya está
      DGA), viario (ya está MOP Vialidad) y límites (ya está DPA), con
      simbologías que no coinciden. La versión útil es probablemente «curvas +
      cotas + fisiografía + nombres geográficos» y nada más.
- [ ] **Vintage.** El servicio no declara fecha de corte en su metadata, y la
      carta regular 1:50.000 tiene planchetas de épocas muy distintas. Hay que
      averiguar qué edición está cargada antes de publicar un `meta.json`, o
      declarar explícitamente «vintage no declarado por la fuente» (regla 2 de
      `fuentes-gis-chile.md`).
- [ ] **`identify` sobre curvas**: el campo de cota es `ZV2`. Confirmar unidad
      (se asume m s.n.m.) y si el clic devuelve la curva más cercana con una
      tolerancia usable.

> **Actualización 2026-10-11 — el DEM libre ya está en producción** como capa
> «Relieve (Copernicus GLO-30)»: sombreado, pendiente en clases SAG A–I y
> exposición, más cota/pendiente/exposición a 30 m en «¿Qué hay aquí?». No
> se hizo como PNG estático (a 30 m, Chile serían ~140.000 × 15.000 px) sino
> por viewport, leyendo los COG públicos de AWS como NDVI. Lo que sigue
> pendiente de esta sección es la carta IGM, por la toponimia oficial.
> Mejoras posibles del relieve: curvas de nivel derivadas (marching squares
> sobre el mismo mosaico), un DTM en vez del DSM cuando haya uno libre para
> Chile (FABDEM es CC BY-NC-SA: no sirve para uso comercial), y precargar en
> la CDN las vistas de las comunas con más transacciones.

## Fase 2 — Restricciones del predio

### 2.1 Inventario Nacional de Erosión de Suelos (CIREN, GeoNode público)

- **Fuente**: <https://inventarioerosion.ciren.cl/> — instancia GeoNode
  (cartografía digital y mapas públicos). Cobertura progresiva
  O'Higgins → Los Lagos; el resto del país en vías.
- **Qué agrega**: erosión actual (estado) y potencial (riesgo), en
  ton/ha/año, con categorías estandarizadas.
  - **Para tasación**: crucial para predios con pendiente (afecta productividad).
  - **Para ecoinformática**: indicador de degradación de suelos, susceptibilidad
    a cambio climático, y pérdida de servicios ecosistémicos.
- **Tipo de capa esperada**: **estática** (descarga WFS → GeoJSON + el
  ETL habitual de mapshaper) si el GeoNode lo soporta, o **dinámica
  remota** estilo CIREN-suelos si el dataset pesa > 50 MB.
- **Esfuerzo**: **M** — clon del patrón de la receta en
  `arquitectura-capas.md`; validar tamaño y rendimiento del GeoNode
  (`/services/?limit=5` lista los WMS/WFS publicados).
- **Riesgo**: cobertura incompleta nacional → mostrar siempre un aviso
  en el panel ("Cobertura: O'Higgins a Los Lagos") y deshabilitar el
  resto.

### 2.2 Derechos de aprovechamiento de aguas (DGA) — 🔍 INVESTIGACIÓN

> **Status: 2026-10-05** — La **red de drenaje DGA** (ríos + esteros, ~35,5k
> tramos) ya está en producción. Sigue en investigación el resto del contexto
> hídrico (glaciares SNIA, cuencas como polígono); `scripts/build-derechos-agua.mjs`
> es todavía un stub. Los derechos individuales quedan como link-outs.
>
> **Hallazgo 2026-10-18**: SÍ hay canal
> masivo de derechos. `rest-sit.mop.gob.cl/arcgis/rest/services/SNIA/SNIA_DerechoAprovechamiento/MapServer/0`
> responde con **76.488 puntos** (consuntivo/no consuntivo, permanente/eventual,
> superficial/subterránea, caudal en l/s, cuenca, resolución, «Resuelta /
> En trámite»; `maxRecordCount` 60.000). Tres trampas verificadas:
> (1) trae **`NombreSolicitante`** (es su campo de despliegue): es PII y va
> fuera por allowlist, como en `humedales-proxy.ts`; (2) la `FechaResolucion`
> más reciente es **2021-10-30** y el último ingreso 2021-10-05, pese a que
> el servicio dice actualizarse a diario: **no contiene derechos posteriores a
> la Ley 21.435**, así que no sirve para distinguir derechos antiguos de
> concesiones temporales de 30 años; (3) las coordenadas vienen en **tres
> datums** (`DatumLalo` 1956 / 1969 / 1984): hay que convertir PSAD56 y SAD69
> a WGS84 antes de dibujar (ver «Investigación y datos abiertos» › conversión de datum). Licencia no
> declarada («para alimentar el visor de la página WEB de DGA»): servirla
> como capa remota por proxy, no redistribuirla como archivo.

- **Fuente**: Catastro Público de Aguas, 12 registros públicos
  disponibles en <https://dga.mop.gob.cl/servicios-de-informacion/catastro-publico-de-aguas/>,
  visualizadores nacionales:
  - Visualizador Hidrométrico Nacional: <https://vipnet.mop.gob.cl/>
  - Hidrolínea: <https://snia.mop.gob.cl/sat/site/informes/mapas/mapas.xhtml>
  - Estadística Hidrométrica: <https://mapas2.mop.gob.cl/>
  - Inventario Público de Glaciares: <https://snia.mop.gob.cl/observatorio/>
- **Qué agrega**:
  - **Para tasación rural**: el derecho de agua es tanto o más decisivo que el suelo mismo.
    Visualizar puntos de captación, derechos consuntivos/no consuntivos, permanentes/eventuales,
    y el estado de la cuenca.
  - **Para ecoinformática**: los glaciares son indicadores clave de cambio climático;
    la red hidrográfica es la columna vertebral del análisis de conectividad y ciclo
    de agua; las cuencas permiten análisis hidrológico integrado.
- **Tipo de capa esperada**: **mixta** — los *registros de derechos individuales* se
  consultan por expediente y probablemente no hay endpoint masivo; lo que sí existe
  público es **glaciares** (SNIA, formato WFS) y **red hidrográfica nacional**
  (probablemente en geoportal.cl). Tratar esa primera entrega como "contexto hídrico"
  (glaciares, cauces DGA, cuencas) y dejar el query por expediente a un link-out del popup.
- **Esfuerzo**: **L** — evaluar primero qué de DGA está realmente servido como WFS
  masivo y qué no.
- **Riesgo**: cada registro de derechos es un expediente (PDF + shapefile individual);
  abrirlos y consolidar es un proyecto en sí mismo. Reencuadrar la Fase 2.2 como
  *"capa de contexto hídrico (glaciares + red de drenaje)"* y dejar la integración
  de expedientes individuales para una fase posterior si el valor lo justifica.

### 2.3 SERNAGEOMIN — Peligros geológicos (remociones en masa, volcanismo)

- **Fuente**: SERNAGEOMIN vía portal geológico (no accesible durante
  este inventario; espejo histórico en `ideserver.sma.gob.cl`,
  mencionado en `fuentes-gis-chile.md:51`).
- **Qué agrega**: zonas de restricción de uso por riesgo geológico,
  relevant para peritaje en zonas cordilleranas y/o post-incendio.
- **Tipo**: **estática** si se obtiene shapefile consolidado, **dinámica
  remota** si solo se accede vía servicio.
- **Esfuerzo**: **L** — el endpoint directo está intermitente; hay
  que identificar el canal estable de descarga.
- **Hallazgo 2026-10-18**: la organización ArcGIS Online oficial
  «Sernageomin - SDNG» (`services1.arcgis.com/OyjvVdFTl5hfSdX3`, 208
  servicios) publica `Catálogo_de_eventos_de_RM_nacional`: **18.406 puntos** de
  remociones en masa 1762-2021 con tipo, detonante, fecha, precisión de la
  coordenada y enlace al informe. Son **eventos ocurridos, no zonas de
  peligro**: no hay una zonificación nacional de peligro, solo mapas
  regionales sueltos (`Mapa_de_Peligro_Geológico_de_Coquimbo_500_WFL1`,
  `Peligros_Geológicos_de_Flujos_Cuencas_Alta_Cordillera_WFL1`). Primera
  entrega posible: «eventos históricos de remoción en masa» como contexto,
  con la advertencia de que la ausencia de puntos no significa ausencia de
  peligro. No usar el ítem «Catastro de remociones en masa Sernageomin» de
  ArcGIS Online: es una copia subida por una cuenta
  universitaria, no la fuente oficial.
- **Riesgo**: si SERNAGEOMIN no ofrece canal masivo público, evaluar
  el **espejo SMA** (ya documentado) o posponer.

## Fase 3 — Densificación

### 3.1 SII cartografía predial — ⚠️ SIN CAPA DE POLÍGONOS FUNCIONANTE

> **Estado al 2026-11-08:** ninguna de las dos fuentes de polígonos prediales da una capa usable hoy. CIREN `propiedades_rurales` (a ratos se cae y está desactualizada) y el WMS del SII (requiere sesión autenticada) entre las dos no sirven por separado. Véase el análisis profundo en la documentacion privada del proyecto (analisis de la capa de predios CIREN vs SII, 2026-11-08).

- **Prueba descartada (2026-11-08):** "Deslindes prediales (SII)" como WMS dinámico por viewport (`src/app/api/sii-predios/export/route.ts`, proxy con `Referer` + `User-Agent`, WMS 1.1.1 + `SRS=EPSG:4326`, validación PNG). El endpoint `https://www4.sii.cl/mapasui/services/ui/wmsProxyService/call` **no permite acceso anónimo**: incluso `GetCapabilities` devuelve HTTP 400 (text/html, JBoss "syntactically incorrect"). El visor `https://www4.sii.cl/mapasui/` redirige a `http://vulcano.sii.cl/AUTFUN/IngresoRutClaveOItoken.html` (login con RUT + clave). Sin una `JSESSIONID` válida no hay PNG. La capa queda **registrada** en el catálogo, el permalink (`sii_predios`), `LayersControl` y `MapView`, pero devuelve 502 / banner rojo al activarla hasta que se inyecte una cookie de sesión (no apto para un repo público MIT sin credenciales provistas por el usuario).
- **CIREN `propiedades_rurales`** (capas dinámica remota, `IDEMINAGRI/PROPIEDADES_RURALES`, 14 sublayers regionales): sigue en producción pero es frágil — a ratos se cae y está desactualizada según región. Coexiste con el intento SII; ninguna de las dos da polígonos fiables hoy.
- **Opción en evaluación:** transformar los **raster del mapa SII** (PNG por viewport del WMS) en **datos vectoriales** (trazado/georreferenciación o extracción de contornos) y servirlos como capa estática o derivada en `public/data/`, evitando la dependencia de sesión del WMS. Pendiente de análisis de viabilidad y licencia del SII.
- **Fuente (para cuando haya sesión o fuente alternativa):** <https://mapas.sii.cl/> (consulta pública de roles, avalúos y áreas homogéneas por manzana). Permitiría validar el destino SII del predio contra el destino declarado en el CBR y referenciar el avalúo fiscal desde el popup (no exponemos el monto; sí un "Ver avalúo fiscal en SII →").
- **Tipo:** **link-out** en popup + opcional enriquecimiento servidor vía API pública si la hay.
- **Esfuerzo:** **L** (pendiente de resolver la barrera de autenticación o conseguir fuente vectorial pública alternativa).

### 3.2 CONAF — Catastro vegetacional — ✅ en producción (2026-08-22)

Capa dinámica remota (PNG por viewport + `identify` de uso, subuso, estructura,
cobertura y especies dominantes), con vintages regionales 2014–2024 a la vista.
Pendiente: series de cambio de uso desde SIMEF (<https://simef.minagri.gob.cl/>).

### 3.3 SHOA — Línea de costa oficial

- **Fuente**: SHOA cartas náuticas / línea de costa.
- **Qué agrega**: borde costero oficial, fundamental para predios con
  frente de mar (tasación de playa, leyes de concesiones marítimas).
- **Tipo**: **estática** (vector).
- **Esfuerzo**: **S** si la descarga está disponible, **M** si hay que
  generarla desde cartas.
- **Riesgo**: hoy `shoa.cl` no expone un endpoint claro durante este
  inventario; verificar canal antes de comprometer.

## Fase 4 — Largo plazo

### 4.1 INE — Manzanas censales y entidades pobladas (Censo 2024)

- **Fuente**: <https://geoine-ine-chile.opendata.arcgis.com/>.
- **Valor**: densidad/contexto demográfico, áreas urbanas/
  ruralesINE según definición censal (overlay interesante con la capa
  de límite urbano existente).
- **Tipo**: **estática**.
- **Esfuerzo**: **S-M**.

### 4.2 SNIA — Inventario Público de Glaciares (parte DGA Fase 2)

- Lo que no se pudo empaquetar en la fase 2.2 entra acá si el valor
  para la tasación es significativo.

### 4.3 CIREN — Ortoimágenes históricas (fotomosaicos PAF)

- **Fuente**: <https://www.ciren.cl/productos/fotmosaicos-paf/>.
- **Qué agrega**: una capa raster histórica (referencia visual) para
  ver la evolución de cobertura de un mismo potrero. Útil para
  acreditar bien aéreo e historia predial.
- **Tipo**: **raster** servido como `L.ImageOverlay` por tiles
  pre-generados (no en vivo, ya que son imágenes estáticas).
- **Esfuerzo**: **L** — la cobertura geográfica es parcial (los PAF
  son proyectos específicos); requiere cuidadoso manejo de licencias
  (muchos PAF son de pago).

### 4.4 ODEPA — Tablas de apoyo (no son capas, pero alimentan el SIG)

- *Base de datos infraestructura frutícola* (descarga directa desde
  `bibliotecadigital.odepa.gob.cl`, datos 1999–2025) → integrar como
  autocomplete / enriquecimiento del popup de los puntos CBR
  identificados con Catastro Frutícola (capacidad de packing,
  frigorífico, agroindustria cercanos).
- *Directorio Agroindustria Hortofrutícola Ciren-Odepa* (descarga
  XLSX directa, datos 2017–2019) → segunda tabla de enriquecimiento.

## Fase 5 — Ecoinformática y análisis de paisaje

**Núcleo de capas dedicadas a biodiversidad, conservación e investigación ambiental.**
Todas las capas de esta fase agregan valor a los dos públicos: contexto ambiental
para la tasación rural, y base de análisis para la ecoinformática.

> **Progreso: 2 de 5.** Bioclima (§ 5.1) y NDVI (§ 5.2) están en producción.
> El siguiente candidato es § 5.3a (incendios), que reutiliza la serie temporal
> de NDVI para leer la recuperación post-fuego.
>
> **Lecciones de 5.1 y 5.2 que aplican al resto de la fase:**
> 1. Antes de montar un servicio por viewport, calcular cuánto pesa el recorte:
>    un raster pintado en el ETL puede pesar 75 KB para todo Chile.
> 2. Todo raster servido como `L.ImageOverlay` va **reproyectado a Web
>    Mercator**, o queda corrido en latitud (bioclima salió 287 km al sur).
> 3. Verificar contra una **costa o frontera concreta**; una isla es el mejor
>    testigo. «Se ve razonable» no detecta desfases que son cero en los bordes.
> 4. Nunca confiar en las banderas de metadatos de una fuente satelital sin
>    medirlas (el offset BOA de Sentinel-2 venía mal declarado en ~4 % de escenas).

### 5.1 Bioclima (WorldClim 2.1) — ✅ en producción (2026-09-03)

Temperatura media anual (BIO1) y precipitación anual (BIO12), climatología
1970–2000 a 2,5′, como PNG estático recortado a Chile (75 KB entre ambas), con
selector de variable, opacidad, leyenda y export PNG. Rampa compartida entre ETL
y leyenda (`src/lib/bioclima-ramp.json`). Detalle de diseño en `design-notes.md` y
`arquitectura-capas.md`.

**Lo que falta:**

- [ ] **Consulta puntual**: clic → «1.240 mm/año · 11,3 °C». El PNG solo guarda
      color; hace falta publicar los valores crudos (Int16 recortado, ~400 KB
      por variable) y cargarlos al primer clic.
- [ ] **En el sur, la precipitación se confunde con el mar.** Los tramos altos
      de la rampa son azules, como el agua de OpenStreetMap. Correr esos tramos
      hacia violeta/turquesa, o sugerir el mapa base «Neutro» al encenderla.

### 5.2 NDVI (Sentinel-2) — ✅ en producción (2026-09-17 / 2026-09-27)

Se hizo con **Sentinel-2 L2A a 10 m** (COG en AWS Open Data, catálogo STAC de
Element 84) en vez del MODIS de 500 m previsto: a escala predial MODIS no sirve.
Dos entregas:

- **Serie mensual** (`/api/ndvi/serie`, 2026-09-17): 36 meses de mediana,
  P25/P75 y fracción descartada para un punto o un polígono de hasta 3 km.
  **Retirada el 2026-11-19**: la capa NDVI Visual del catálogo la reemplazó
  en el uso real. El código queda en el historial de git (último commit con
  ella: `830a83e`).
- **NDVI Visual** (`/api/ndvi/export`, 2026-09-27): PNG por viewport desde
  zoom 10, escena más despejada por grilla MGRS, rampa compartida con la
  leyenda (`src/lib/ndvi-ramp.json`).

**Lo que falta:**

- [ ] Selector de fecha en NDVI Visual (hoy: escenas de los últimos 45 días).
- [ ] Serie larga 2000–presente con MODIS como contexto regional, si el uso
      lo justifica (las cifras de analítica dirán si la serie se usa).

### 5.3 Eventos naturales: Incendios + Inundaciones

#### 5.3a Incendios históricos (FIRMS NASA + CONAF Catastro)

- **Fuente**: FIRMS (<https://firms.modaps.eosdis.nasa.gov/>) exporta VIIRS/MODIS
  hotspots diarios (2012–presente); CONAF publica polígonos quemados anuales
  (<https://www.conaf.cl/incendios-forestales/informacion-de-utilidad/>).
- **Qué agrega**:
  - **Para tasación**: documentar si predio está en zona de riesgo alto de incendios,
    o tuvo quema reciente (afecta seguros, crédito, productividad).
  - **Para ecoinformática**: eventos de perturbación; analizar patrones espaciales,
    tendencias de frecuencia/severidad, recuperación post-fuego (sobreposición con
    NDVI timeline).
- **Tipo**: **puntos dinámicos + polígonos históricos estáticos**. Puntos FIRMS como
  marcadores con popup "fecha, confianza, potencia radiativa"; polígonos CONAF por
  año (estilo choropleth por año de quema).
- **Esfuerzo**: **M** — FIRMS es API fácil pero requiere ingesta de 12 años de
  datos; CONAF shapefile descargable; cruzar y simplificar.

#### 5.3b Inundaciones recientes (ECHOE Chile + DGA Alerta)

- **Fuente**: ECHOE (<https://www.echochile.cl/>) publica análisis de eventos de
  inundación; DGA exposición de eventos críticos por cuenca.
- **Qué agrega**: contexto de riesgo hidrológico, eventos documentados de desastre
  natural.
- **Tipo**: **polígonos de evento + timeline limitado** (últimos 10 años).
- **Esfuerzo**: **S-M** (es parcialmente manual, pero disponible en geoportal.cl).

### 5.4 Corredores biológicos y fragmentación de hábitat (derivado)

- **Fuente**: derivado de Áreas Protegidas (MMA) + Recursos vegetacionales (CONAF, ya en producción)
  + DTM (GEBCO/SRTM para resistencia de elevación).
- **Qué agrega**:
  - **Para tasación**: identifica si predio conecta ecosistemas protegidos (valor
    de conservación, potencial pago por servicios ecosistémicos).
  - **Para ecoinformática**: FUNDAMENTAL para análisis de conectividad, fragmentación,
    dispersión de especies. Usar algoritmos de least-cost paths (PostGIS + una librería
    como `gdal_translate` + `r.cost`) para derivar índices de centralidad/resistencia.
- **Tipo de capa esperada**: **estática vectorial** — polígonos/líneas de corredores
  coloreados por calidad (ancho, densidad de cobertura nativa, pendiente).
- **Esfuerzo**: **M** — es PostGIS avanzado (connectivity analysis con movimiento), pero
  la receta está en `docs/arquitectura-capas.md`; reutilizar patrón de otras capas derivadas.
- **Nota metodológica**: en modelos de Durbin espacial, la fragmentación del hábitat
  (distancia a protegidas, ancho de corredor) resulta mejor predictor de precio que la
  precipitación cruda. Documentar en el popup.

### 5.5 Series climáticas futuras (CMIP6 downscaled, opcional)

- **Fuente**: ClimateChile (<https://www.climatechile.cl/>, datos CMIP6 downscaleados
  a 5 km para escenarios SSP1-2.6, SSP2-4.5, SSP5-8.5).
- **Qué agrega**: proyecciones de cambio climático (temp, precip) a 2050, 2070, 2100.
- **Tipo**: **raster estático multi-escenario** con UI de selector de escenario + década.
- **Esfuerzo**: **L** — si ClimateChile expone descarga directa; M si hay que
  descargar/reempaquetar de CMIP6 crudo.
- **Prioridad**: posponer a Fase 6; Fase 5 se centra en observado + índices derivados.

## Fase 6 — Biodiversidad

Capas de distribuciones de especies, endemismos, y datos de biodiversidad observada.
Estas son más caras (requieren ingesta de datos de terceros: eBird, FloraChile, SiBB)
y tienen lag de actualización. Propias de ecoinformática pura, no tanto de tasación.

### 6.1 Distribuciones de especies (eBird, FloraChile, SiBB)

- **Fuente**: eBird (<https://ebird.org/>, descargable por región), FloraChile
  (<https://www.florachile.cl/>, repositorio de plantas nativas), SiBB
  (<https://sibchia.mma.gob.cl/>, Sistema de Información de Biodiversidad).
- **Qué agrega**: heatmaps de riqueza de especies (aves, plantas), endemismos,
  nichos observados. Análisis de qué especies coexisten en un predio.
- **Tipo**: **puntos de observación estáticos** + **heatmaps derivados de densidad**.
- **Esfuerzo**: **M** (cada fuente tiene ciclo de ingesta diferente; eBird es
  mensual, FloraChile anual, SiBB irregular).

---

## Backlog sin priorizar

Ítems identificados en este recorrido que **no entran en las fases
anteriores** por ahora. Marcar con `[ ]` cuando se evalúe de nuevo.

- [ ] **ODEPA Sistema de Catastros superficie frutícola regional**
      (visor interactivo `reportes.odepa.gob.cl`) — más analítica que
      geomántica; podría reusarse como link-out desde el popup.
- [ ] **Catastro vitícola nacional SAG (Ley 18.455)** — página ODEPA
      remite; subset del Catastro Frutícola pero con zonificación y
      denominaciones de origen (útil para viñas, no para frutales
      generales).
- [ ] **SMA espejo de capas** (`ideserver.sma.gob.cl`) — usar solo
      como fallback documentado si la fuente primaria está caída (ya
      está la regla en `fuentes-gis-chile.md:51`).
- [ ] **CONAF ENCCRV** (Estrategia Nacional de Cambio Climático y
      Recursos Vegetacionales) — más relevante para reporting
      ambiental que para tasación; pospuesto.
- [ ] **MOP GEOMOP — direcciones no viales** (DOH, DOP, Concesiones,
      Aeropuertos) — útil si en el futuro la app quiere mostrar
      infraestructura pública cercana; sin valor inmediato para
      tasación rural.
- [ ] **Geoportal.cl / IDE Chile catálogo general** — referencia
      permanente para descubrir nuevas capas publicadas por
      ministerios no considerados en este roadmap.

## Migración de almacenamiento de GeoJSON

**Hoy**: los GeoJSON están commiteados en `public/data/` (62 MB). Cada `npm run data:build:<capa>` los regenera desde fuentes
oficiales; los manifests `*.meta.json` van junto. La receta está en
`docs/arquitectura-capas.md` y funciona, pero tiene tres problemas que nos
empujan a migrar:

1. **Tamaño del repo en GitHub**: hoy 62 MB totales. La capa Catastro
   Frutícola pesa ~31,5 MB y podría crecer a 50–80 MB cuando CIREN libere el
   próximo catastro. GitHub avisa desde los 50 MB por archivo y bloquea
   desde 100 MB. Si el repo gana tracción, clonar el árbol completo
   empieza a ser molesto.
2. **Git LFS no escala bien aquí**: funciona, pero ocupa ancho de banda de
   la cuota gratuita de LFS (1 GB/mes en GitHub Free) y los punteros
   ensucian el historial. Pasa a ser un dolor de cabeza si una capa
   pasa de 50 MB a 500 MB.
3. **Optimizaciones del pipeline**: queremos convertir las capas grandes a
   **PMTiles** o **Vector Tiles** en el ETL (formato binario con
   range-request HTTP, renderizado nativo en Leaflet/MapLibre). Eso
   generará artefactos `.pbf`, `.mbtiles`, `.pmtiles` aún más grandes que
   los GeoJSON actuales — definitivamente no caben en git.

**Decisión (target)**: mover el output del ETL a un bucket externo (R2 / S3
/ GCS), entregar vía CDN/cloudfront-style, y dejar en el repo solo:

- `public/data/<capa>.meta.json` — el manifiesto de procedencia (es un
  contrato pequeño, no los datos).
- `scripts/build-<capa>.mjs` — el ETL reproducible.
- Una URL pública por capa (versionada por fecha de build) en el meta.json.

**Pasos concretos (cuando se inicie)**:

1. Proveedor: **Cloudflare R2** (sin costo de salida, rangos HTTP; ver H2).
2. Mover los `public/data/*.geojson` al bucket. Mantener los `*.meta.json`
   en el repo (son pequeños y versionarlos en git es útil).
3. Cambiar `MapView.tsx` para que las capas estáticas se carguen desde
   una URL configurable (env var `NEXT_PUBLIC_LAYER_BASE_URL`).
4. Los scripts ETL suben al bucket y actualizan el `meta.json` con la URL
   resultante (CI / GitHub Action si se quiere automatizar).
5. Documentar en `docs/arquitectura-capas.md` que el output del ETL ya
   no va al repo.

**Backwards compat durante la migración**: mantener un fallback que lea
del path local (`/data/<capa>.geojson`) si la URL externa falla. Útil
para desarrollo offline y para los clones existentes.

**Esfuerzo**: M. Se hace junto con la siguiente capa estática grande (o la
próxima actualización del catastro frutícola), no como tarea aislada.

## Geoprocesos: ficha del predio *(2026-10-26)*

El salto de visor a SIG: el usuario entrega SU geometría y recibe una
respuesta calculada, no solo un mapa. Diseño y decisiones en
[`design-notes.md`](./design-notes.md) («Ficha del predio»).

**En producción**

- [x] Entradas: polígono dibujado con «Medir», **vértices UTM** pegados desde
      un plano o escritura (huso 18S/19S), capa **KML** con polígonos y
      **predio CIREN** ubicado por ROL.
- [x] `/api/analisis/predio`: superficie y perímetro geodésicos; % y ha por
      comuna, límite urbano (con instrumento) y área protegida (o la más
      cercana y su distancia); comparables CBR en un radio de 1–20 km con
      mediana y P25–P75 **por destino**.
- [x] Relieve sin base de datos: pendiente media y mediana, % por clase SAG
      A–I, % ≥ 30 y ≥ 45 % (Ley 20.283), rango de cotas.
- [x] Descarga de la ficha en GeoJSON (QGIS) y de los comparables en CSV.

**Pendiente de operación (bloquea la mitad de la ficha)**

1. En una **rama** de Neon, como owner: correr `db/capas.sql` (crea `capas`
   y `etl_writer`, y alinea PostGIS: la librería es 3.3.10 y las funciones
   de la extensión siguen en 3.3.3).
2. `ALTER ROLE etl_writer PASSWORD '…'` y `ETL_DATABASE_URL` en `.env.local`
   de la máquina del ETL. **Nunca en Vercel.**
3. `nvm use && npm run data:load:postgis` (Node 22: el Pool usa el WebSocket
   global). La caché del dato crudo ya está llena (comunas, límite urbano y
   áreas protegidas, 2026-10-26).
4. Probar la ficha contra la rama y repetir 1 y 3 en la rama principal, que
   es la que lee producción.

**Dudas abiertas (decidir antes de seguir)**

- **Espacio en Neon.** Hoy la base pesa 87 MB. Comunas, límite urbano y
  áreas protegidas sin simplificar se estiman en 150–250 MB con índices (sin
  medir). Humedales MMA (118k polígonos) puede costar varios cientos de MB más.
  Revisar el límite del plan antes de cargar humedales.
- **¿Los comparables deben seguir los filtros activos?** Hoy NO: la ficha
  usa todas las inscripciones del radio, agrupadas por destino. La API ya
  acepta los mismos filtros que `/api/points` por query string; falta
  decidir si la interfaz los pasa (y decirlo en el panel).
- **Datum de planos antiguos.** Los vértices UTM se leen como WGS84/SIRGAS.
  Un plano en PSAD56 o SAD69 queda corrido 200–400 m; la interfaz lo
  advierte, pero no convierte. ¿Agregar la transformación (parámetros IGM)?
- **MCP de Neon.** No está configurado para este repo (solo en otros
  proyectos), así que un agente no puede crear ramas ni correr SQL como
  owner. `claude mcp add --transport http neon https://mcp.neon.tech/mcp`
  en este directorio lo habilita.

**Siguiente**

- [ ] **Suelos CIREN y cobertura CONAF por hectárea.** Diseño: `query` del
      MapServer con la geometría del predio (`esriGeometryPolygon`,
      `inSR/outSR=4326`, solo las features que tocan) y la intersección en
      PostGIS **como motor, sin tablas** (`ST_Intersection` sobre literales),
      así no se carga a Neon un dato de 500 MB. Bloqueado: el 2026-10-26
      `esri.ciren.cl` respondía 500 («ArcGIS Web Adaptor — Application
      Error») y no se pudo verificar que el servicio acepte `query` con
      geometría ni su `maxRecordCount`.
- [ ] Cargar a `capas` el resto de lo redistribuible (red vial, drenaje,
      líneas de transmisión, catastro frutícola) y sumar a la ficha las
      **distancias** a camino (con su ROL de Vialidad), río/estero y línea
      eléctrica. Las líneas son ejes referenciales: distancia sí, servidumbre
      nunca.
- [ ] Humedales MMA en la ficha (CC0, se puede cargar; ver la duda de espacio).
- [ ] NDVI histórico del polígono (la serie `/api/ndvi/serie` se retiró el
      2026-11-19; recuperarla del historial de git si vuelve a hacer falta).
- [x] Anexo **PDF** de la ficha (mapa + tablas + fuentes + avisos de
      licencia) — 2026-12-01, v0.6.0.
- [ ] Export **GeoPackage** de la ficha.
- [~] Comparables: *hecho* «solo superficie similar» (½× a 2× del predio,
      `sup_min`/`sup_max`); *falta* rango de fechas y excluir las
      inscripciones del propio predio.
- [ ] Editar vértices del polígono arrastrándolos y llevar la ficha al
      permalink.

## Mejoras no-capa (UX y producto) — independiente de las fases

Estas se entrelazan con cualquier fase; el orden propuesto prioriza las
que amplían el uso diario del perito:

> **Auditoría de uso 2026-08-28** — una sesión de inspección del visor con
> criterio de usuario avanzado de SIG levantó 14 hallazgos con evidencia,
> desde un export PNG roto hasta la ausencia de lectura de coordenadas.
> Detalle, causa raíz y prioridades en
> [`auditoria-ux-2026-08.md`](./auditoria-ux-2026-08.md). Los ítems que
> siguen incorporan sus conclusiones.

### Capas del usuario (KML/KMZ) — tras v0.4.0 *(2026-11-15)*

Hoy: color por polígono o único elegido, guardado en el navegador del equipo
(sin cuenta, nada sale del dispositivo). Siguientes pasos, en orden:

- [ ] **Etiquetas de los Placemark** *(planificado 2026-11-30)*: un KML de
      Google Earth con waypoints («Lote 4 (523 m²)», «Lote 5-B (84 m²)») se
      dibuja hoy como círculos sin texto; el nombre solo aparece en el
      popup. Google Earth muestra el `<name>` junto a cada punto, y es lo
      que el perito espera ver (y exportar al anexo). Plan:
      1. **Datos** (`src/lib/kml.ts`, puro y testeado): `kmlLabelText(props)`
         devuelve el `name` en texto plano (vía `kmlPropText`, recortado,
         máx. ~40 caracteres con «…»; el nombre completo sigue en el popup).
         togeojson ya entrega `label-scale` y `label-color` del
         `<LabelStyle>`: `label-scale: 0` es como Google Earth oculta una
         etiqueta y se respeta; `label-color` se valida con `normalizeHex`
         igual que los demás colores y solo se usa en modo `archivo`.
      2. **Render** (`MapView.tsx`, efecto de capas KML; leer antes la skill
         `leaflet-canvas-sync`): para entidades `Point` con nombre,
         `bindTooltip(texto, { permanent: true, direction: 'right',
         offset: [8, 0], className: 'kml-label' })`, sin fondo de globo y
         con halo (`text-shadow`) para leerse sobre la imagen satelital. El
         texto es entrada no confiable: pasarlo escapado (`esc`) o como
         nodo de texto, nunca HTML. El popup al clic se mantiene.
      3. **Amontonamiento**: los lotes vecinos quedan a pocos metros y sus
         etiquetas se pisan. Función pura `etiquetasVisibles(cajas)`
         (orden de entrada, descarte voraz de las que se solapan en
         píxeles) recalculada en `zoomend`/`moveend`; bajo un zoom mínimo
         (p. ej. 14) o con más de ~300 puntos en pantalla no se dibuja
         ninguna. Las ocultas siguen en el popup.
      4. **Control por capa**: casilla «Etiquetas» en la fila de la capa
         (`LayersControl.tsx`), encendida por defecto si la capa tiene
         puntos con nombre. Campo nuevo `etiquetas: boolean` en `KmlLayer`,
         persistido en IndexedDB y completado en `restoreKmlLayer` (capas
         guardadas antes → `true`). Entra en la `styleKey` del efecto para
         redibujar al cambiarla.
      5. **Export PNG** (skill `map-export`): los tooltips son DOM
         (`tooltipPane`) y NO salen en la captura del `overlayPane`. Pintar
         las etiquetas visibles en el canvas, como ya se hace con
         `drawMeasurementLabels`, con el mismo halo; si no, el anexo
         pierde justo lo que se pidió.
      6. **Polígonos** (segundo paso, opcional por capa): etiquetar cada
         polígono con su nombre en un punto interior (polo de
         inaccesibilidad, no el centroide, que cae fuera en lotes en L).
         Google Earth no lo hace por defecto; útil para planos de loteo
         sin waypoints.
      Privacidad: los nombres nunca salen del navegador; si se agrega un
      evento de analítica para la casilla, lleva solo `on/off`, nunca el
      texto. Documentar en `docs/design-notes.md` (sección KML) y en la
      skill `spatial-data-parsing`. Versión: MENOR (capacidad visible).

- [ ] **Categorizar por atributo**: elegir un campo del `ExtendedData` o el
      nombre del Placemark y colorear por valor, con leyenda en el panel y en
      el cajetín del PNG. Es lo que más pide un plano de loteo.
- [x] **Estilo del archivo** *(v0.5.0)*: los colores de Google Earth se
      respetan por defecto (modo `archivo`, `kmlFileStyle`).
- [ ] **Color por entidad individual**: cambiar el color de un polígono desde
      su popup (se guardaría como mapa `índice → color` en la capa).
- [ ] **Respaldo manual**: «Descargar mis capas» (GeoJSON o KML con sus
      colores) e importarlo en otro equipo. Cubre el cambio de equipo sin
      cuentas ni almacenamiento en servidor.
- [ ] **Aviso de espacio**: mostrar cuánto ocupa lo guardado
      (`navigator.storage.estimate()`) y pedir `navigator.storage.persist()`
      para que el navegador no lo desaloje bajo presión de disco.
- [ ] **Web Worker para el parseo** solo si un KML real tarda más de 1 s (ver
      la skill `spatial-data-parsing`).
- [ ] *(No planificado)* **Sincronizar entre equipos**: requiere cuentas y
      guardar archivos de usuarios en un servidor; cambia la promesa de
      privacidad del sitio. Pospuesto: primero el respaldo manual.

### Export PNG (auditoría 2026-08-28)

- [x] **El export a PNG estaba roto** — corregido el 2026-08-28 (tres fallos
      encadenados; detalle en `CHANGELOG.md`).
- [x] ~~**Fidelidad del PNG**: las burbujas de clúster se exportan en azul plano
      mientras en pantalla se colorean por conteo (verde/amarillo/naranja).~~
      Resuelto el 2026-11-26: el PNG replica el anillo monocromático sin conteo
      de `src/lib/cbr-points.ts` (`drawClusterBubble`).
- [ ] **Prueba de humo del export**: tres bugs distintos convivieron en esa
      ruta sin que nada los ejercitara. Desde el 2026-10-05 el cajetín
      (`src/lib/export-metadata.ts`) tiene tests unitarios; la rasterización
      sigue sin cobertura.

### Láminas de informe y control automatizado *(propuesta 2026-11-07)*

**Origen.** Uso real del perito: generar láminas de ubicación (sector de
tasación + referenciales) para pegarlas en informes de expropiación en
Excel. Hoy se hace desde fuera con Playwright, capturando la instancia de
`L.Map` por *monkey-patching* de `L.Map.prototype`: funciona, pero se rompe
con cualquier cambio de Leaflet, del orden de carga o del *bundle*. La meta
es dejar el SIG preparado para control automatizado y para producir
láminas de calidad de informe **sin cambiar en nada el uso actual**: sin
`modo=lamina` el SIG se ve y se comporta igual que hoy, incluidos `?v=`,
`capas=` y `fondo=`.

**Prioridad.** Valor tasación: alto (horas de gabinete por informe).
Ecoinformática: medio (láminas de sitios de muestreo, mismo mecanismo).
Accesibilidad del dato: alta (no hay dato nuevo). Costo: M por fase, L en
total. Horizonte H3 («del visor al análisis del predio»). La fase 1 trae
de regalo la señal que le falta al ítem 🟢 «Humo E2E con Playwright» de
[Tests](#tests): `sig:listo` permite capturar sin esperas fijas.

#### Regla de privacidad (no negociable)

Los puntos del usuario (nombres, roles, montos de un expediente) **nunca**
llegan al servidor, ni a logs, ni a la analítica, ni a una base de datos.
Todo su procesamiento ocurre en el navegador, igual que las capas KML
(`src/lib/kml.ts`). Consecuencias de diseño, verificadas contra el código
el 2026-11-07:

- **Los puntos viajan en el fragmento** (`#p=`), nunca en la query: el
  navegador no envía el fragmento en la petición HTTP, así que no llega a
  Vercel, a `src/proxy.ts` ni a la CDN. `usePermalink` ya conserva el
  `hash` al reescribir la query con `replaceState`
  (`src/hooks/usePermalink.ts`), así que ambos conviven.
- **La analítica ya es compatible**: `src/lib/analytics.ts` envía solo
  `location.pathname`, y `Analytics.tsx` lee de `location.search` solo los
  `utm_*`. Si se mide el uso, agregar al catálogo de `analytics-events.ts`
  un evento `lamina_generada` con props de NOMBRES (fondo, tamaño, cantidad
  de puntos por tipo), nunca coordenadas ni textos.
- **Fugas residuales que hay que cerrar o asumir por escrito**:
  1. `?v=` en la query revela al servidor el centro de la lámina, que
     coincide con el sector tasado. En modo lámina aceptar también el
     encuadre en el fragmento (`#v=`) y que el script lo use por defecto
     (o que omita `v` y deje el encuadre automático).
  2. Los proveedores de teselas (OSM, Esri) ven qué teselas `z/x/y` se
     piden. Es inevitable y ocurre igual al navegar hoy; se documenta en
     el README de la herramienta, no se oculta.
- **«Copiar enlace»** (`handleShare` en `page.tsx`) copia
  `window.location.href`, que incluiría el `#p=`. Es correcto (el enlace
  reproduce la lámina), pero al salir del modo lámina hay que limpiar el
  fragmento para no arrastrar puntos de un expediente a un enlace normal.
- **El MCP local** no persiste puntos, no escribe su contenido en logs y no
  abre puertos (stdio). `buscar_transacciones` **no** debe mandar la
  coordenada del sector al servidor: hoy `/api/points` no filtra por
  `bbox` (sirve el conjunto completo en partes cacheables, ver
  `src/lib/filters.ts`), así que la búsqueda de referenciales descarga
  esas partes (cacheadas por la CDN con `?ds=`) y filtra en local. Un
  parámetro `bbox` en la API sería más barato en red, pero revelaría la
  ubicación del predio tasado: descartado por esta regla.

#### Fase 1: modo lámina por URL

Parámetros nuevos (todos opcionales; sin `modo=lamina` se ignoran):

| Parámetro | Valores | Por defecto en lámina | Nota |
|---|---|---|---|
| `modo` | `lamina` | (no aplica) | Oculta cabecera, buscador, filtros, estadísticas, panel de capas, zoom, selector de fondo, regla, geolocalización, coordenadas del cursor y `UpdateNotice` |
| `capas` | lista existente | vacía (todo apagado) | **Reusar el `capas=` actual** en vez de inventar `ninguna\|cbr`: `capas=` vacío ya significa «todo apagado» y `capas=puntos` enciende las transacciones (`src/lib/permalink.ts`). Solo cambia el valor por defecto en lámina |
| `fondo` | `osm`, `neutro`, `satelital`, `topografico`, `ninguno` | `satelital` | Los ids reales son `satelital` y `topografico` (`src/lib/basemap.ts`); aceptar `satelite` y `topo` como alias de entrada, nunca escribirlos |
| `ancho`, `alto` | px enteros | `1260` × `630` (2:1) | Acotar (p. ej. 200 a 4000) y validar como toda entrada del permalink; contenedor exacto, sin márgenes |
| `norte` | `1` | apagado | Flecha discreta; reutilizar `drawCompass` de `src/lib/map-export.ts` |
| `leyenda` | `1` | apagado | Compacta, solo con los tipos presentes |
| `#p=` | JSON en base64url | (ninguno) | En el fragmento; formato abajo |
| `#v=` | `lat,lng,zoom` | encuadre automático | Alternativa privada a `?v=` |

Formato de `#p=` (antes de codificar):

```json
[{"lat":-39.60998,"lon":-72.23798,"t":"Sector de tasación","tipo":"sector"},
 {"lat":-39.608027,"lon":-72.2433,"t":"Ref. 1","tipo":"cbr"},
 {"lat":-39.57685,"lon":-72.162323,"t":"Ref. 4 (oferta)","tipo":"oferta"}]
```

Opcionales por punto: `lado` (`izq|der|arriba|abajo`) y `color`. Validar
todo: lat/lon finitos y en rango; `t` acotado en largo y dibujado como
texto, nunca como HTML; `color` solo `#rrggbb`; tope de puntos (p. ej.
200) y de largo del fragmento. Un fragmento inválido no rompe la página:
muestra el mapa sin puntos y un aviso discreto.

Estilo por tipo (sobrio, legible sobre ortoimagen, apto para informe
pericial): `sector` azul `#1a73e8`, `cbr` verde `#34a853`, `oferta`
amarillo `#fbbc04`, `lote` rojo `#d93025`. Marcador circular con borde
blanco de 3 px; etiqueta en recuadro blanco semitransparente, borde fino
oscuro, sans 15 px en negrita.

Comportamiento:

- **Encuadre automático** si no viene `v`: extensión de **todos** los
  puntos. No usar `extensionRobusta` (`src/lib/encuadre.ts`), que con 20 o
  más puntos recorta el 2 % de cada borde: en una lámina ningún
  referencial puede quedar fuera. Margen en píxeles calculado con el
  tamaño real de las etiquetas, para que ninguna quede cortada.
- **Anticolisión de etiquetas**: si dos recuadros se solapan, probar los
  otros lados para los puntos sin `lado` explícito. Un algoritmo voraz en
  orden de prioridad (`sector` primero) basta para decenas de puntos.
  Función pura en `src/lib/` con tests (cajas en píxeles de entrada, lados
  elegidos de salida). El encuadre y la anticolisión se resuelven juntos:
  cambiar un lado puede exigir más margen.
- **Señal de listo**: cuando cargaron todas las teselas visibles (evento
  `load` de cada `L.TileLayer` activo, más los PNG por viewport de
  `useViewportRaster` si hay capas remotas) y se dibujaron los puntos, el
  elemento raíz recibe `data-sig-listo="1"` y se emite
  `window.dispatchEvent(new Event('sig:listo'))`. Un `movestart` posterior
  lo vuelve a `0` hasta el siguiente listo. Con tope de tiempo (como los
  8 s del export PNG): al vencer se marca `data-sig-listo="parcial"` en vez
  de colgarse, para que el script lo informe.
- **Atribución**: se mantiene la mínima obligatoria de las teselas,
  pequeña, abajo a la derecha (OSM y Esri la exigen; en satelital es
  «Esri · Maxar · Earthstar Geographics»), más la barra de escala.

Dónde vive: `src/lib/lamina.ts` puro (parseo y validación de
`modo/ancho/alto/norte/leyenda/#p=/#v=`, base64url, estilos por tipo,
encuadre, anticolisión) con su `lamina.test.ts`; un hook
`src/components/map/useLaminaLayer.ts` que dibuja los puntos (skill
`leaflet-canvas-sync`); y en `page.tsx` un único condicional que no monta
la interfaz. Antes de tocar el mapa: `docs/design-notes.md` y la skill
`map-export`.

#### Fase 2: API de control `window.sig`

Tipada en `src/lib/sig-api.ts` (declaración global de `Window['sig']`) y
montada por `MapView` cuando el mapa existe. Reemplaza el
*monkey-patching*.

| Miembro | Qué hace |
|---|---|
| `sig.map` | La instancia de `L.Map` |
| `sig.setBase(nombre)` | `osm`, `neutro`, `satelital`, `topografico`, `ninguno` (más los alias de la fase 1). Pasa por el mismo store que `BasemapSwitcher` (`basemap-store.ts`), no toca Leaflet por fuera |
| `sig.setCapas(lista)` | Mismos nombres que `PERMALINK_LAYERS`; un nombre desconocido se ignora y se informa en el valor de retorno |
| `sig.puntos(lista)` | Reemplaza los puntos del usuario (mismo formato que `#p=`) |
| `sig.cargarKML(texto)` | Parsea en el navegador los `Placemark` `Point` (`name`, `styleUrl` o color) y los agrega como puntos del usuario. Reutiliza `src/lib/kml.ts` (topes y sanitización de la skill `spatial-data-parsing`). Arrastrar y soltar un `.kml` sobre el mapa hace lo mismo |
| `sig.encuadrar({margen})` | El encuadre automático de la fase 1 |
| `sig.listo()` | `Promise` que se resuelve con el siguiente `sig:listo`, o de inmediato si ya está listo |
| `sig.vistaURL()` | URL reproducible de la vista actual, con los puntos en el fragmento |

Decisiones abiertas:

- ¿`window.sig` siempre o solo en modo lámina? Recomendado: siempre. Es
  inocuo (todo lo que expone ya vive en el cliente) y no ofrece nada que
  el usuario no pueda hacer con la interfaz.
- Los «puntos del usuario» son una capa nueva de marcadores con etiqueta,
  distinta de las capas KML que ya existen. Si `cargarKML` recibe
  polígonos (el sector de tasación suele serlo), mandarlos a la capa KML
  existente y solo los `Point` a la capa de lámina.

#### Fase 3: script de captura y servidor MCP local

`tools/lamina/capturar.mjs` (Node 22 + Playwright, Chromium *headless*):

```
node tools/lamina/capturar.mjs --puntos puntos.json | --kml archivo.kml
  --fondo satelital --ancho 1260 --alto 630 --salida lamina.png
  [--escala 2] [--norte] [--leyenda] [--url http://localhost:3000]
  [--lote laminas.json]
```

- Arma la URL en modo lámina (por defecto `https://sig.gabrielpantoja.cl`),
  espera `sig.listo()` y captura **solo** el contenedor del mapa.
  `--escala 2` usa `deviceScaleFactor: 2` (PNG nítido para impresión).
- `--lote`: varias láminas en una pasada (una por referencial más la
  general), con el mismo navegador.
- El KML se lee en el script y se inyecta con `sig.cargarKML` dentro de la
  página: nunca se sube.
- Playwright y el SDK de MCP son dependencias de `tools/`, con su propio
  `package.json`, para no engordar la instalación de CI ni el *build* del
  sitio.

`tools/mcp-sig/` (TypeScript, `@modelcontextprotocol/sdk`, stdio), que
reutiliza el módulo de captura:

| Herramienta | Devuelve |
|---|---|
| `generar_lamina(puntos, fondo, ancho, alto, salida, opciones)` | Ruta del PNG + URL reproducible |
| `generar_laminas_lote(definiciones)` | Lista de rutas + URLs |
| `vista_url(puntos, fondo)` | Solo la URL, sin capturar |
| `buscar_transacciones(bbox \| centro+radio, filtros)` | Referenciales cercanos, solo lectura, filtrados **en local** (ver regla de privacidad) y con los campos de `MapPoint`, ni uno más |

README de `tools/mcp-sig/` con la configuración para Claude Code
(`.mcp.json`) y OpenCode (`opencode.json`), por ejemplo
`{"mcpServers":{"sig":{"command":"node","args":["tools/mcp-sig/dist/index.js"]}}}`.
Si se registra en la configuración del repo, respetar la regla de
configuración dual de `AGENTS.md` (editar ambos archivos a la vez).

#### Calidad y pruebas

- **Unitarias** (Vitest, en `src/lib/`): parseo y validación de `#p=`
  (incluidos textos hostiles y fragmentos truncados), ida y vuelta de
  base64url, encuadre con margen, anticolisión y alias de fondo.
- **Playwright** con una lámina de 5 puntos ficticios: `data-sig-listo`
  presente, ningún elemento de interfaz visible, PNG del tamaño exacto
  (por la escala), ninguna etiqueta fuera del contenedor y ningún
  solapamiento entre recuadros (`getBoundingClientRect`). En CI contra
  teselas grabadas o fondo `ninguno`, nunca contra proveedores en vivo.
- **No regresión**: la misma prueba abre `/` y `/?v=…&fondo=satelital` sin
  `modo` y verifica que la interfaz completa sigue ahí.
- **Privacidad**: con `#p=` cargado, interceptar todas las peticiones de
  la página y verificar que ninguna URL ni cuerpo contiene las
  coordenadas ni los textos de los puntos.
- **Documentación**: sección «Control automatizado y láminas» en el README
  (URLs de ejemplo, `window.sig`, script y MCP), entrada en
  `docs/design-notes.md` y en `CHANGELOG.md`. Es capacidad visible para
  el usuario: sube la versión MENOR.
- **Textos de interfaz** en español de Chile, sin guion largo ni
  semilargo como separador (coma, dos puntos o paréntesis) y con formato
  numérico chileno (punto de miles, coma decimal).

#### Orden de trabajo

Antes de la fase 1, un plan breve tras leer `MapView.tsx`, `page.tsx`,
`permalink.ts`, `usePermalink.ts`, `basemap.ts` y `map-export.ts`. Luego un
commit por fase y, al cerrar cada una, una lámina de ejemplo más el
resumen de cambios antes de seguir. Como el script llega en la fase 3, en
las fases 1 y 2 la lámina de ejemplo sale de un Playwright mínimo que ya
use `sig:listo`.

### Herramientas mínimas de SIG que faltan (auditoría 2026-08-28)

- [~] **Lectura de coordenadas** del cursor en lat/lon y **UTM 19S**
      (EPSG:32719, el huso de los deslindes y de las coordenadas del
      Conservador), con copiar al portapapeles. Es la otra mitad de
      «Búsqueda por coordenadas», más abajo.
      *Hecho (2026-10-06)*: renglón al pie con decimal, GMS y UTM 18S/19S
      (`src/lib/coordenadas.ts`, con tests). *Pendiente*: copiar al
      portapapeles (clic derecho o atajo) y una lectura equivalente en
      pantallas táctiles, donde hoy se oculta.
- [x] **Escala numérica** (`1:25.000`) junto a la barra gráfica, en pantalla
      y en el PNG: el informe de tasación la cita. *Hecho (2026-10-11)*: en el
      centro del mapa, a 96 ppp, dos cifras significativas (`medicion.ts`).
- [x] **Medición** de distancias y superficies (m/km, m²/ha), fijable para
      que salga en el PNG exportado. *Hecho (2026-10-11)*: `useMeasureControl`,
      geodesia esférica (< 0,5 %). *Pendiente*: llevar las mediciones al
      permalink y editar vértices arrastrándolos.
- [x] **Opacidad por capa** — 2026-09-07, en «Capas activas». El alfa del
      mapa de calor no se toca: codifica soporte de datos.
- [ ] **Reordenar capas** (o al menos «traer al frente»): el apilado de
      `reorderOverlays()` es fijo.

### Leyendas (auditoría 2026-08-28)

- [x] **Lectura de capas activas integrada al inspector**, con **solo las capas
      temáticas encendidas** (2026-09-07). Catálogo y lectura comparten una
      tarjeta en dos columnas de escritorio y dos pestañas en móvil; reutiliza
      el mismo catálogo de escalas, controles y atribuciones.
- [x] **El mapa de calor muestra su leyenda por defecto** en «Capas activas»
      (2026-09-07).
- [ ] **Señalar visualmente el n bajo**: con 2 celdas y 4 transacciones la
      superficie se dibuja igual de suave que con miles. Degradar el render
      o avisar sobre el mapa bajo cierto umbral.

### Analítica

- [x] **Sistema de Analítica y Telemetría Interna (Privacy-First)**: medir uso
      agregado, interacción con funciones (por ejemplo, consultas NDVI y
      exportaciones) y ubicación general mediante un sistema interno,
      independiente, sin cookies y sin dependencia de proveedores externos.
      Diseñar la recopilación y retención conforme a la Ley 19.628 y preparar
      el cumplimiento de la próxima Ley 21.719.
      *Hecho 2026-10-04/05*: eventos del navegador por `sendBeacon` y acceso a
      la API de datos registrado desde `src/proxy.ts`; esquema aislado con rol
      propio, sin IP ni valores de filtros, retención 13 meses. Reporte:
      `npm run analytics:report`. Diseño completo en `design-notes.md`.
      *Pendiente*: panel web del reporte (hoy es CLI) y usar las cifras de
      `boot` para priorizar «Aligerar la carga».

### Accesibilidad y mobile (auditoría 2026-08-28)

- [ ] **Completar el patrón combobox del geocoder**: las sugerencias no
      llevan `role="option"` ni hay `aria-activedescendant`, así que para un
      lector de pantalla el listbox está vacío. Sacar también la atribución
      de dentro del `<ul>`.
- [ ] **Un solo geocoder en el DOM**: hoy se renderizan la variante mobile y
      la desktop a la vez, con la misma etiqueta accesible.
      *Confirmado en producción el 2026-09-03*: apuntar al buscador por su
      etiqueta accesible devuelve dos nodos, y el primero del DOM es
      precisamente el que está oculto por CSS. Un lector de pantalla anuncia dos
      buscadores idénticos, y cualquier automatización que tome «el primero»
      toma el invisible.
- [x] **Panel de capas como drawer inferior en mobile** — 2026-09-27,
      `LayerSidebar.tsx` (dock de 320 px en escritorio, drawer de `70vh` en
      mobile, con buscador y grupos).
- [ ] **Repartir el borde inferior en mobile**: atribución, escala, chip de
      mapa base y FAB se superponen.
- [x] **«Atrás» de Android cierra «Buscar y filtrar»** — 2026-10-26,
      `useCloseOnBack` (`CloseWatcher`, sin entradas de historial que choquen
      con el permalink por `replaceState`; Escape como respaldo). Antes,
      «atrás» sacaba del sitio con el panel abierto.
- [x] **PWA instalable** — 2026-10-26: `src/app/manifest.ts`, íconos en
      `public/icons/` (con uno maskable), `apple-icon.png` y `theme-color`
      claro/oscuro. Chrome no reporta errores de instalación.
- [ ] 🟡 **Service worker para terreno sin señal**: guardar la interfaz y las
      capas de `public/data/` (62 MB: elegir cuáles, o pedir permiso). Los
      puntos CBR quedan fuera hasta que el payload sea liviano (ver
      Rendimiento). Ver la decisión sobre APK más abajo.
- [ ] 🟡 **Objetivos táctiles de 48 dp**: 43 controles miden menos de 40 px
      en un Pixel 7 (botones del header 32 px, barras del histograma de años
      23 px de ancho, «Cerrar» 31×26, «Predio por coordenadas UTM» 20 px de
      alto).
- [ ] 🟢 **`og:image`**: un enlace de «Compartir vista» llega sin vista
      previa a WhatsApp.
- [ ] 🟢 **Vista inicial ajustada a los datos**: en escritorio, la mitad de
      la pantalla de entrada es Argentina.

### Filtro de transacciones *(diagnóstico 2026-10-23)*

Revisado con Playwright sobre producción, comuna de **Coyhaique** y los años
2012–2026, contrastando la base. En orden de prioridad:

- [x] 🟡 **Usar `montoUf`** — hecho el 2026-10-26. De las 15.824 transacciones de Coyhaique solo 804
      tienen `monto` en pesos (casi todas de 2025), pero 15.768 tienen
      `montoUf`. En todo el país hay 22.027 filas con UF y sin pesos.
      *Hecho (2026-10-26)*: `/api/points` ya traía `montoUf` y el popup lo
      muestra; `/api/stats` calcula todo también en UF y el panel abre en UF
      con un selector «UF | Pesos» ([`estadisticas.md` § 7](./estadisticas.md)).
      El filtro de monto también es en UF por defecto (`uf_min`/`uf_max`, con
      selector UF/Pesos; los enlaces viejos con `monto_min` siguen en pesos).
      El mapa de calor también abre en UF/m² (`unidad=uf`; Coyhaique agrícola
      pasa de 70 a 2.040 transacciones agregadas), ver
      [`plan-mapa-de-calor.md` § 6](./plan-mapa-de-calor.md).
- [x] 🟡 **Filtro por destino SII** — hecho el 2026-10-26. Coyhaique tiene
      6.716 W (sitio eriazo), 6.465 H (habitacional) y 2.066 A (agrícola), y
      la mediana los mezclaba. Ahora el panel de filtros ofrece una selección
      múltiple con los destinos presentes en la comuna y su conteo
      (`facets.destinos`), que filtra puntos, estadísticas y exportación. El
      parámetro es `destinos=H,W` en la API y en el permalink: `destino` ya
      era el destino único del mapa de calor, y compartir el nombre habría
      filtrado los puntos sin pedirlo (`src/lib/destinos.ts`, con tests).
- [x] 🟡 **Rango de años «desde–hasta»** — hecho el 2026-10-23. El
      deslizador que solo fijaba «desde» (y dejaba `anio_min=1994` activo al
      volver al tope) es ahora un histograma de la comuna elegida más dos
      selectores desde–hasta con el conteo de cada año. Clic en una barra
      filtra ese año, Mayús+clic extiende el rango y «Todos» en un extremo
      significa sin límite. Las fechas exactas quedan en un desplegable. Los
      conteos vienen de `facets.anios`, unos 7 KB. El permalink lleva
      `anio_max` (`src/lib/anios.ts`, con tests).
- [ ] 🟡 **Caché desfasada después de cargar datos.** `points`, `stats`,
      `facets` y `hexbins` responden con `s-maxage=3600,
      stale-while-revalidate=86400`. Ejemplo: `anio_min=2026` en Coyhaique
      devolvió 26 transacciones desde la caché (HIT, `age` 688 s); la misma
      consulta con un parámetro extra devolvió 374, que es lo que hay en la
      base. Los puntos y las estadísticas se cachean por separado y pueden
      contradecirse. Propuesta: agregar a la clave una versión de los datos
      (por ejemplo `max("updatedAt")` servido por `facets`) o purgar la CDN al
      terminar cada carga.
- [~] 🟢 **Años y comunas por selección.** *Hecho (2026-10-23)*: el rango
      y el histograma de años son los de la comuna elegida. *Pendiente*:
      separar en cada barra las transacciones con monto de las que no lo
      tienen. En la lista de comunas aparece «Puerto Aysén»
      (374 filas, todas con monto) separada de «Aysén» (3.668 filas): es una
      localidad cargada como comuna; normalizar contra el CUT de la DPA.
- [x] 🟢 **Encuadrar la comuna elegida** — hecho el 2026-10-26. Al elegir
      una comuna en el filtro el mapa vuela a la extensión de sus
      transacciones, recortando el 2 % de cada borde para que un punto mal
      geocodificado no lo lleve a medio país (`src/lib/encuadre.ts`, con
      tests). Una vez por elección, y nunca cuando la comuna llega en un
      permalink, que ya trae su encuadre.
- [ ] 🟢 **Descarga por cambio de filtro.** Cada cambio vuelve a bajar los
      puntos completos: 4,1 MB para Coyhaique sin años y 3,5 MB «desde 2015».
      Si la nueva selección es un subconjunto de la cargada (subir «desde»,
      acotar monto), filtrar en el navegador.

Ya están en otras secciones: los filtros activos espejados en el panel de
estadísticas ([Producto y mercado](#producto-y-mercado)) y los montos atípicos
([Investigación](#investigación-y-datos-abiertos)). Un ejemplo de atípico: el
máximo de Coyhaique es $196.300.700.000 (5.000.000 UF por 24,5 ha agrícolas),
y por eso el promedio de 2025 es 9,9 veces la mediana.

### Producto y mercado

**Decisiones del 2026-10-26 (prueba en vivo en Android):**

- **Sin APK propio descargable desde la web.** Exigiría «fuentes
  desconocidas» y pasar las advertencias de Play Protect, no se actualiza
  solo (convivirían versiones viejas contra una `/api/*` aún no congelada) y
  agrega una firma que custodiar, sin ganar nada que el navegador no dé (GPS,
  pantalla completa). El camino es la **PWA**; si se quiere estar en Play
  Store, la misma PWA empaquetada como **TWA** (Bubblewrap): un APK firmado
  que muestra el sitio y se actualiza con él.
- **Sin cuentas de usuario mientras el SIG sea de solo lectura.** Datos
  abiertos, sin datos de cuentas que custodiar bajo la Ley 19.628 y sin
  sesiones que atacar. Las vistas se guardan en el permalink. Se abre el
  tema solo si llega una función de escritura (aportes o correcciones de
  transacciones: login, moderación y rol de base aparte) o si el abuso de
  `/api/export` lo pide (API keys opcionales para consumo masivo, no login).

- [x] **Consulta integrada del punto («¿Qué hay aquí?»)** — hecho el
      2026-10-10 (`usePointQuery`): un clic abre un solo popup con
      coordenadas (decimal + UTM) y una sección por capa activa — humedales,
      suelos, CONAF y propiedades rurales en paralelo; áreas protegidas,
      límite urbano, comunas y catastro frutícola por punto en polígono en el
      navegador; y la celda del mapa de calor. *Pendiente*: valor de
      bioclima (exige publicar los valores crudos, § 5.1), NDVI del punto; un botón «Consultar NDVI aquí» que abra la
      serie; y exportar la consulta como ficha (base de la ficha del predio,
      H3).
- [ ] **Comparador de transacciones lado a lado**: cuando el usuario
      abre el popup de un CBR, permitir comparar hasta 3 transacciones
      comparables (misma comuna + rango de superficie + mismo destino)
      en una vista expandida del `InfoPanel.tsx`. Cubre "inteligencia
      de mercado" sin agregar capas nuevas.
- [~] **Estadísticas con distribución** (no solo promedio/suma).
      *Hecho (2026-08-26)*: denominadores reales por métrica, `$/m²`
      como razón de totales + mediana de razones, y mediana promovida a
      cifra principal con marca de asimetría. Ver
      [`estadisticas.md`](./estadisticas.md).
      *Pendiente*: percentiles 25/75 (o P10/P90 en lugar de mín/máx),
      histograma de montos en escala logarítmica, rango temporal
      cubierto en el encabezado, filtros activos espejados dentro del
      panel, y notación compacta en `fmtCLP` con el valor exacto en
      `title` (hoy `$998.642.878.800` desborda el panel de 288 px).
- [ ] **Series de tiempo**: mini-chart de `monto` por `año` por
      comuna y por destino. Server-side barato, UI es lo caro.
- [ ] **Búsqueda por coordenadas**: pegar lat/lng o click derecho para
      centrar — útil cuando el perito tiene coordenadas del conservador.
- [ ] **Export DXF** (AutoCAD) del viewport + el punto seleccionado con
      capas activas: para peritos que llevan la información a su
      software CAD. Complemento al export CSV/GeoJSON ya existente.
- [x] **Permalink con estado completo** — hecho el 2026-10-10: la URL
      lleva encuadre, capas, mapa base, filtros, variable de bioclima y
      opciones del mapa de calor (`src/lib/permalink.ts`), con botón
      «Compartir vista». *Pendiente*: el punto CBR o el humedal
      seleccionado (abrir el enlace con su popup), y enlazar desde las
      notas de gabrielpantoja.cl a vistas concretas.
- [ ] **Modo "imprimir" / PDF** de la vista con leyenda: para anexar
      al informe de tasación.
- [ ] **Reverso del geocoder**: click derecho sobre cualquier punto
      CBR para pedir la dirección/nombre de camino más cercano
      (Nominatim inverso).
- [ ] **Comparativa de avalúo fiscal** (cuando se integre SII):
      mostrar relación monto CBR / avalúo fiscal como métrica
      contextual.
- [ ] **Soporte para capas raster del usuario**: hoy se aceptan KML
      (vectoriales). Aceptar GeoTIFF/PNG con georreferencia para
      facilitar overlays de anteproyectos del perito.

## Deuda técnica (revisiones 2026-10-05 y 2026-10-10)

Una revisión del código fuente cerró la mayor parte de lo que encontró
(dependencias vulnerables, rate limiters sin evicción, comodines en `ILIKE`,
proxies ArcGIS duplicados, contrato de error NDVI, una carrera al apagar capas
GeoJSON, un `javascript:` posible en un popup, Vitest y la división de
`MapView`/`page.tsx` en hooks; detalle en `CHANGELOG.md`). Lo que sigue quedó
pendiente, ordenado por prioridad. La revisión del 2026-10-10 verificó cada
ítem contra el código y sumó los marcados *(nuevo)*.

Leyenda de severidad: 🔴 bloquea o expone (hacer antes que cualquier capa) ·
🟡 frena el desarrollo (intercalar) · 🟢 mejora la calidad (cuando toque).

### Plataforma y release

- [x] **Etiquetar `v0.2.0`** — hecho el 2026-10-10 (tag + release en GitHub).
- [x] **Salir de Node 20** — hecho el 2026-10-10: CI en `22.x`, `engines.node: 22.x` y `@types/node` 22. Vitest 5 queda desbloqueado, sin migrar.
- [x] **Runner de CI** — fijado en `ubuntu-24.04` el 2026-10-10. Pendiente: probar Ubuntu 26 en una rama y subirlo en su propio commit.
- [x] **CI compila** — desde el 2026-10-10 el workflow ejecuta `npm run build` sin secretos.
- [ ] 🟡 **Vulnerabilidades de desarrollo**: `npm audit` (sin `--omit=dev`)
      reporta `file-type`, `image-size` y `adm-zip` vía `mapshaper`, y
      `braces` vía `@next/eslint-plugin-next`. Solo afectan al ETL local y al
      lint, no a producción; el arreglo automático baja `mapshaper` a 0.6
      (incompatible). Esperar versiones corregidas; revisar en cada bump de
      Dependabot.
- [ ] 🟡 **npm 10.x falla al instalar dependencias nuevas** (`Cannot read
      properties of null (reading 'edgesOut')`, bug del resolvedor de peers).
      Con `npx npm@11 install …` funciona y el lockfile resultante lo acepta
      `npm ci` de npm 10. Fijar la versión con `packageManager` en
      `package.json` junto con el paso a Node 22.
      *Nota 2026-10-10*: no se fijó `packageManager` (Vercel solo lo respeta
      con corepack experimental). Para agregar dependencias usar
      `npx npm@11 install …` y luego `npm install --package-lock-only` con el
      npm de Node 22, que deja el lockfile en la forma que espera CI.
- [ ] 🟢 **Releases automáticos** *(nuevo)*: un workflow que, al empujar un
      tag `v*`, cree el release de GitHub con la sección correspondiente del
      `CHANGELOG.md`. Evita que versión, tag y changelog se desalineen.

### Higiene del repositorio público *(nuevo, 2026-10-10)*

- [x] **Historia de `main` reescrita** (2026-10). `main`, el tag `v0.1.0` y
      las ramas remotas apuntan a la historia vigente; las ramas viejas de
      Dependabot se borraron.
- [ ] 🔴 **Clones antiguos** (cualquier copia anterior a la reescritura) no
      deben volver a empujar ramas ni tags previos: harían reaparecer la
      historia anterior. En cada clon: `git fetch --prune --force`,
      `git reset --hard origin/main` y borrar ramas locales previas.
- [ ] 🟡 **Escaneo de secretos y código en CI**: activar *secret scanning* +
      *push protection* en la configuración del repo y añadir CodeQL (o
      `gitleaks`) como workflow. Hoy la única barrera es la disciplina.
- [ ] 🟢 **Política de mensajes de commit**: anotar en `CONTRIBUTING.md` que
      ni los mensajes ni las descripciones de PR llevan datos de tasaciones,
      clientes, rutas locales ni credenciales — la historia es pública y
      reescribirla es caro.
- [x] **Sin coautores automáticos** (2026-11-07). La historia se reescribió
      otra vez para quitar los trailers `Co-Authored-By`/`Claude-Session` de
      Claude Code y la autoría del único commit de Dependabot (#7), con lo que
      `gabrielpantoja-cl` queda como único contribuidor. Mismos 199 commits,
      autores, fechas y árboles; solo cambian los SHA (tags `v0.1.0`/`v0.2.0`
      reetiquetados). `.claude/settings.json` fija `attribution` vacío para que
      Claude Code no vuelva a añadirlos; se eliminó `.mailmap` (GitHub lo
      ignora). Si reaparece un trailer, sumar un hook
      `.githooks/prepare-commit-msg` que lo rechace.
- [ ] 🟢 **Decidir qué hacer con Dependabot**: cada PR suya que se fusiona
      (squash o rebase, por la historia lineal) deja a `dependabot[bot]` como
      autor y lo devuelve a la lista de contribuidores. Opciones:
      1. **Mantener las PR** y aceptar que aparezca. Lo más simple; las PR
         agrupadas (`runtime-minor`, `dev`) ya corren CI completo.
      2. **Usarlas solo como aviso**: no fusionarlas; aplicar el bump a mano
         (`npm update` / `npx npm@11 install …`) en un commit propio y
         cerrar la PR.
      3. **Solo alertas de seguridad**: quitar las actualizaciones de versión
         de `.github/dependabot.yml` (o `open-pull-requests-limit: 0`) y
         dejar *Dependabot security updates* activo; los bumps de rutina se
         hacen a mano al cerrar cada versión.
      Criterio: con un solo mantenedor, que ya revisa cada bump (ver
      vulnerabilidades de desarrollo arriba), la opción 2 o la 3 cuesta poco.
      Si el proyecto suma colaboradores o las actualizaciones se acumulan,
      conviene volver a la 1. Revisar cuando llegue la próxima tanda de PR.

### Arquitectura del frontend

- [ ] 🟡 **Dividir `LayersControl.tsx` (1.666 líneas)**: una leyenda por capa en
      su propio componente, como ya se hizo con los hooks del mapa.
- [ ] 🟡 **Dividir `page.tsx` (1.006 líneas)**: tras sacar el estado a
      hooks, el JSX de filtros, barra de estadísticas y layout mobile/desktop
      sigue junto. Candidatos: `FilterBar`, `StatsBar`, `MobileShell`.
- [ ] 🟡 **Terminar `MapView.tsx` (1.275 líneas)**: quedan en el componente el
      clúster CBR, la sincronización de capas KML y la publicación del export;
      candidatos a `useCbrClusterLayer` y `useKmlMapLayers`.
- [x] **Un solo ciclo de vida para los rasters por viewport** — hecho el
      2026-10-10: `useViewportRaster` reemplaza las cuatro copias ArcGIS
      (suelos, CONAF, humedales, propiedades rurales). NDVI queda aparte a
      propósito: lo compone nuestro servidor y su redondeo de caja no sirve
      para ArcGIS (ver `remote-raster.ts`). La carta IGM (§ 1.4) ya no sería
      una quinta copia: es una llamada más a `useViewportRaster`.
- [x] **CONAF informa su estado a la leyenda** — 2026-10-18, igual que las demás capas remotas.
- [x] **Popups que siguen inline** — resuelto el 2026-10-10 por la consulta
      integrada: los hooks de suelos, CONAF, humedales y propiedades rurales
      ya no arman popups; sus secciones viven en `map-popups.ts` con tests.
- [ ] 🟡 **Dos geocoders en el DOM** (ver «Accesibilidad»): es deuda de
      arquitectura además de accesibilidad; `page.tsx` monta
      `<GeocoderSearch>` dos veces y deja a CSS elegir cuál se ve.
- [ ] 🟢 **Estilos inline en el HTML de popups**: cada popup repite
      `style="font-size:…"`. Pasar a clases (`.sig-popup-*`) en
      `globals.css` para que el tema oscuro y la impresión los alcancen.
- [x] **Estado de la página en la URL** — resuelto con el permalink
      (2026-10-10): `PermalinkState` es ese módulo serializable; las vistas
      guardadas pueden construirse encima.
- [ ] 🟡 **Un 429 propio se informa como caída del organismo** *(nuevo,
      2026-10-10)*: cuando el limitador de `/api/*` corta (p. ej. muchos
      paneos seguidos), los avisos de capas remotas dicen «No responde MMA ·
      SIMBIO_HUMEDALES» u otro servicio, aunque el organismo esté bien.
      Distinguir `RATE_LIMITED` en el contrato de error y mostrar «demasiadas
      consultas seguidas, reintenta en unos segundos».
      *Parcial (2026-10-10)*: la consulta integrada ya lo distingue; faltan
      los avisos de export de cada capa. Causa de fondo: un solo cupo de
      60/min por IP para TODAS las rutas, mientras cada paneo con N capas
      remotas gasta N consultas. Evaluar un cupo propio para los proxies de
      raster (que además cachea la CDN) sin dejar de proteger a los
      servidores del Estado.

### Datos y ETL *(nuevo, 2026-10-10)*

- [ ] 🟡 **Capas estáticas sin calendario de refresco.** Áreas protegidas es
      de 2026-06, catastro frutícola y red vial de 2026-07. Nada avisa cuando
      la fuente publica algo nuevo. Propuesta: workflow mensual que consulte
      la metadata de cada fuente (fecha de edición del servicio ArcGIS,
      `Last-Modified`) y abra un issue si cambió — **sin** descargar nada,
      para no castigar servidores frágiles.
- [ ] 🟡 **Los ETL no tienen tests.** `scripts/build-*.mjs` concentran la
      lógica más delicada (reproyección, paginación, recorte de bioclima) y
      nada la ejercita. Extraer las funciones puras a un módulo compartido y
      testearlas con fixtures pequeños: el desfase de 287 km de bioclima
      habría saltado con un test de una isla.
- [ ] 🟡 **Contrato de `meta.json` sin esquema.** Cada capa escribe campos
      parecidos con nombres distintos (`fecha_levantamiento`, `vintage`, …).
      Definir un esquema (zod o JSON Schema) y validarlo en tests: es la base
      del tooltip «vintage: AAAA-MM» de los riesgos transversales.
- [ ] 🟢 **`derechos-agua.meta.json` publicado sin capa.** El stub
      `scripts/build-derechos-agua.mjs` genera un manifiesto con
      «Por determinar»; o se completa § 2.2 o se retira del árbol público.
- [ ] 🟢 **ETL reproducibles**: fijar en cada `meta.json` la URL exacta, la
      fecha de descarga y un hash del archivo fuente, para poder demostrar
      de dónde salió cada geometría.

### Rendimiento *(nuevo, 2026-10-10)*

- [x] **`/api/points` nunca entraba a la caché de la CDN** — 2026-10-26.
      Medido con Playwright: la CDN de Vercel cachea hasta ~10 MB (6,6 MB
      HIT, 12 MB MISS) y la respuesta completa pesa 31 MB, así que cada
      visita consultaba Neon. El mapa la pide en 8 partes disjuntas
      (`part`/`parts`, por `md5(id)`, ~3,9 MB cada una, todas HIT) y los
      popups se arman al abrirse, no 108k a la carga. Primeros puntos en
      pantalla: escritorio 11,9 → 6,1 s; Pixel 7 13 → 5,9 s; Pixel 7 con 3G
      y CPU 4× 59 → 45 s (ahí manda el ancho de banda).
- [x] **La carga sin filtros sale de un archivo estático** — 2026-11-13.
      Con ~215k puntos, `/api/points` llegó a ~61 MB por carga completa y cada
      MISS de la CDN (todo deploy vacía la caché) se leía de la base. Ahora el
      mapa lee primero `manifest.json` + `points-<token>.json.gz`, publicados
      una vez al día desde la copia restaurada del respaldo
      (`db/exportar-puntos.sql`, mismas columnas que la API, test de
      contrato), y solo si fallan vuelve a `/api/points`. Diseño en
      [`design-notes.md`](./design-notes.md).
- [x] **Partes de `/api/points` colgadas dejaban el mapa en ~40 %** —
      2026-11-13 (v0.3.5): 15 s sin bytes cancela y reintenta la misma URL
      (`src/lib/fetch-stall.ts`).
- [ ] 🔴 **Etapa B: filtros y estadísticas en el navegador.** Con el archivo
      completo ya en memoria, filtrar ahí y calcular estadísticas y facetas
      sin ir a la base. Riesgo: que el cálculo del cliente difiera de
      `/api/stats`; hacerlo con tests que comparen ambos sobre el mismo
      conjunto. `hexbins` puede quedarse en el servidor.
- [ ] 🟡 **`/api/points` entrega ~61 MB de JSON** (era 31 MB con ~108k; auditoría UX P5) y el clúster pinta ~215k
      marcadores en el cliente. Lo que más rinde en 3G es mandar solo
      `lat`, `lng` e id, y traer el detalle al tocar el punto. Ruta incremental: (1) nombres de campo
      cortos o arreglo de columnas; (2) carga por viewport + zoom con
      clúster en el servidor (PostGIS `ST_ClusterDBSCAN` o la grilla de
      hexbins); (3) teselas vectoriales (ver H2 de la ruta larga).
- [ ] 🟢 **Presupuesto de rendimiento** medido por la analítica (`boot`): fijar
      un umbral (p. ej. p75 < 2,5 s) y revisarlo en cada release.

### Tests

- [ ] 🟡 **Hooks y componentes**: los tests actuales cubren solo `src/lib/`
      (10 archivos). Sumar Testing Library + jsdom para `useCbrData`,
      `useRuralRolSearch` y las leyendas.
- [ ] 🟡 **Humo end-to-end en CI** con Playwright: cargar el mapa, encender cada
      capa, abrir un popup y exportar el PNG. Hoy esto se verifica a mano (ver
      «Prueba de humo del export»). Las capas remotas se prueban contra
      respuestas grabadas, nunca contra CIREN/MOP en vivo.
- [ ] 🟢 **Tests de las rutas `/api/*`** con la base mockeada: validación de
      parámetros, que nunca salga un campo PII (regla dura de `AGENTS.md`) y
      el contrato de error.

### Seguridad y operación

- [x] **`sharp` 0.35.4 vulnerable** — subido a 0.35.5 el 2026-10-10 (GHSA-wq5f-xc86-pv6w).
- [x] **`node_modules` local desalineado** — resuelto con `npm ci` el 2026-10-10; correr `npm ci` al retomar en cualquier máquina.
- [ ] 🟡 **Rate limit y cachés por instancia.** `createRateLimiter`, la caché de
      geocodificación y la de polígonos NDVI viven en memoria: se reinician
      en cada arranque en frío y no se comparten entre instancias. Para un
      límite real hace falta un almacén compartido o reglas del firewall de
      Vercel.
- [ ] 🟡 **Monitor externo de `/api/health`** *(2026-11-13)*: sondear cada
      5 min y alertar si `datos.nivel` ≠ `al-dia` o `servicio` = `respaldo`
      (`/api/health` nunca consulta la base principal, así que el sondeo no
      gasta cuota).
- [ ] 🟡 **Contrato público de `/api/*` para `1.0.0`** *(2026-11-13)*:
      (1) inventario de las rutas: cuáles son contrato (candidatas: `points`,
      `stats`, `facets`, `hexbins`, `export`, `conservadores`, `dataset`,
      `analisis/predio`, `health`, y el formato `manifest.json` v1 del archivo
      de puntos) y cuáles internas (`analytics`, `version`, `estado/grilla`,
      `geocode`, proxies de capas); (2) OpenAPI con parámetros (`ds`,
      `part`/`parts`), columnas, formato de error y límite de 60/min;
      (3) política de cambios incompatibles (`/api/v2` o `Deprecation`/
      `Sunset` + CHANGELOG); (4) un test de contrato por ruta pública, como el
      del archivo de puntos.
- [ ] 🟡 **Sin monitoreo de errores ni de las fuentes remotas** *(nuevo)*.
      Si CIREN, CONAF o Earth Search caen, nadie se entera hasta que un
      usuario lo ve. Un chequeo programado (por ejemplo GitHub Actions) que haga **una** petición liviana por servicio al día
      y registre el estado basta; publicarlo en una página `/estado` sería un
      plus para los usuarios.
- [x] **Next.js 16.3.8 con avisos críticos** (RCE en Image Optimization con
      SVG y en `use cache`, DoS en Server Actions) — subido a 16.4.3 el
      2026-10-26.
- [ ] 🟡 **Permisos de `web_readonly` versionados en el repo** *(revisión
      2026-10-26)*. El rol no está definido en `db/`, así que no se puede
      auditar desde el código; hoy la PII se protege solo porque las rutas no
      seleccionan esas columnas. Crear `db/web.sql` con `GRANT SELECT` por
      columna (o una vista sin `comprador`, `vendedor`, `rut`, `user_id`,
      `observaciones`), `default_transaction_read_only = on`,
      `statement_timeout` (~10 s) y `CONNECTION LIMIT`. Así una credencial
      filtrada de Vercel no expone PII ni puede lanzar consultas eternas.
      Requiere el rol owner de Neon. Revisar también que no haya `GRANT …
      TO PUBLIC` en `public` (lo verían `etl_writer` y los demás roles
      de la base).
- [ ] 🟡 **`analytics_writer` solo con `INSERT`** *(revisión 2026-10-26)*.
      Hoy también tiene `SELECT` y `DELETE` porque la purga de retención
      corre dentro de la web. Moverla a un cron con otro rol.
- [ ] 🟢 **Previews de Vercel y Neon** *(revisión 2026-10-26)*: confirmar que
      las previews no usan la base de producción sin Deployment Protection,
      que el PITR está activo y que la rama principal está protegida.
- [ ] 🟢 **Cabeceras de seguridad** *(nuevo)*: CSP (con los orígenes de
      teselas permitidos), `Referrer-Policy`, `Permissions-Policy` y
      `X-Frame-Options` en `next.config`; la página hoy solo envía HSTS
      (comprobado el 2026-10-26). Verificar contra securityheaders.com.
- [ ] 🟢 **Documentar el contrato público de `/api/*`** (por ejemplo, OpenAPI):
      es el requisito explícito para `1.0.0` según la política de versiones
      de `AGENTS.md`. Las rutas ya comparten el formato de error
      `{ error: { code, message, service, operation } }`.

## Investigación y datos abiertos

Funciones pensadas para quien usa el SIG para investigar (ecoinformática,
economía del suelo, conservación). Se reparten luego en los horizontes H1–H5.

**El registro y su calidad**

- [ ] 🟡 **Capas de calidad del dato**, como filtros y como color del punto:
      monto cercano al avalúo fiscal (posible subdeclaración), montos
      redondos, duplicados, inscripciones que no son compraventa entre partes
      independientes y precisión de la georreferenciación.
- [ ] 🟡 **Metadatos FAIR por capa**: cada `meta.json` exportable como DCAT /
      ISO 19115 mínimo (licencia, vintage, CRS, procedencia) y un catálogo
      `/datos` que los liste. Depende del esquema de `meta.json` de
      «Deuda › Datos y ETL».
- [ ] 🟢 **Conversión de datum** en la entrada de coordenadas: escrituras,
      planos antiguos y los derechos de agua DGA vienen en PSAD56 o SAD69;
      convertir a WGS84/SIRGAS-Chile (el desfase sin convertir es de
      cientos de metros).

**Precio y territorio**

- [ ] 🟢 **LISA / Moran local** del $/m² por destino, derivado de la misma
      agregación de `/api/hexbins`.
- [ ] 🟢 **Escala del precio**: gráfico log-log de $/ha contra superficie
      para la selección, con el exponente ajustado y su intervalo (la recta
      del SII, 0,677, como referencia), y el exponente por comuna como
      coropleta con `n` y bandas de confianza.

**Coberturas, agua y biodiversidad**

- [ ] 🟡 **Bosque nativo vs. plantación**: advertir en la leyenda de NDVI
      Visual que verde no es nativo, y ofrecer un filtro «nativo /
      plantación» sobre el uso/subuso CONAF ya disponible (la clasificación
      por fenología está en H4).
- [ ] 🟡 **Riqueza de especies desde GBIF** (Darwin Core: agrega eBird,
      herbarios y SiB en una sola API, en vez de las tres ingestas de § 6.1),
      mostrando el **esfuerzo de muestreo** junto a la riqueza: una celda sin
      registros no es una celda sin especies.
- [ ] 🟢 **Humedales**: filtro de transacciones «dentro / a menos de X m de
      un humedal», y consultar al MMA la fecha de corte del inventario (el
      servicio no la declara).
- [ ] 🟢 **Distancia al área protegida más cercana** en el popup del punto CBR.

**Capital natural y normativa**

- [ ] 🟢 **Servicios ecosistémicos** (InVEST: sedimento, rendimiento
      hídrico, carbono) como raster estático, con un piloto en la cuenca del
      río Valdivia antes de pensar en escala nacional.
- [ ] 🟢 **Multicriterio (AHP)** en el navegador: el usuario pondera capas
      activas y obtiene un mapa de prioridad de restauración.
- [ ] 🟢 **Cuentas de extensión SEEA EA por comuna**: hectáreas por tipo de
      ecosistema (CONAF + humedales) en una tabla descargable.
- [ ] 🟡 **Planes reguladores comunales**: zonificación publicada en v0.7.0;
      faltan las normas de otras comunas (Valdivia primero), ver
      [`plan-ipt.md`](./plan-ipt.md).
- [ ] 🟢 **Cada capa enlaza su nota** en gabrielpantoja.cl (fuente o método),
      y las notas abren el SIG con un permalink a la vista que discuten.

### Por verificar antes de actuar

- [ ] Licencia de redistribución de suelos CIREN y del catastro CONAF (¿se
      pueden empaquetar en PMTiles?).
- [ ] MapBiomas Chile: colección vigente y años que cubre (la licencia CC BY
      4.0 está confirmada). La plataforma muestra cobertura 1999–2024
      (revisión 2026-11-22), no desde 1985; su API interna no es pública, así
      que la vía de datos sigue siendo GeoTIFF o Earth Engine.
- [ ] Condiciones de uso de DVF (Francia) sobre reidentificación e indexación
      por buscadores: referencia para la política de descargas de este SIG.
- [ ] Licencia de CR2met y si permite redistribuir un derivado en COG.
- [ ] Si la DGA publica en otro servicio los derechos de agua constituidos
      después de 2021 (§ 2.2).
- [ ] Art. 2.1.17 de la OGUC: qué exige a un predio rural fuera de un plan
      regulador cuando hay peligro de remoción en masa.
- [ ] Peso real de DuckDB-WASM en el arranque frente al JSON actual de
      `/api/points` (21 MB).
- [ ] ESA WorldCover: ubicación de los COG públicos, licencia vigente y si
      la v200 (2021) es la última versión (ver
      [Ideas desde Google Earth](#ideas-desde-google-earth-web-revisión-2026-11-06)).
- [ ] JRC Global Surface Water: licencia, años que cubre y si se sirve como
      COG legible por rangos HTTP.
- [ ] *Embeddings* AlphaEarth (Satellite Embedding): si existen fuera de
      Earth Engine como COG, sus años, su licencia y su peso para Chile.

## Ruta GIS de largo plazo (horizontes H1–H5)

Mirada de varios años, ordenada por **horizontes**, no por fechas. Cada
horizonte supone el anterior casi cerrado; dentro de uno, el orden es
sugerencia. Las fases 1–6 de arriba son el detalle de capas; esto es la
dirección del producto. Al retomar, el horizonte activo es el primero con
ítems abiertos.

### H1 — Cimientos sanos (horizonte activo)

*Objetivo: que agregar una capa sea barato y no rompa nada.*

- Deuda 🔴 y 🟡 de arriba cerrada; CI con build + E2E de humo.
- Un hook genérico de raster por viewport y una **ficha de capa declarativa**
  (catálogo único: fuente, licencia, vintage, leyenda, estilos) de la que
  salgan panel, popup, export y `meta.json`. Agregar una capa pasa a ser
  «llenar una ficha + escribir el ETL».
- Permalink completo, escala numérica, medición, copiar coordenadas.
- ~~DEM libre (sombreado + pendiente)~~ hecho (Relieve Copernicus); falta la
  carta IGM 1:50.000 por su toponimia rural oficial.
- `v0.2.0` … `v0.4.0` etiquetados con su changelog.

### H2 — Datos que escalan

*Objetivo: dejar de bajar archivos completos al navegador.*

- Migración de almacenamiento a **Cloudflare R2** (sin costo de salida,
  rangos HTTP) y **PMTiles** (tippecanoe) para las capas vectoriales con
  licencia redistribuible: humedales MMA (CC0) primero, luego catastro
  frutícola, drenaje, red vial, áreas protegidas y comunas. Una capa
  remota que pasa a PMTiles deja de gastar el límite de consultas y de
  depender del servidor del organismo.
- Evaluar **MapLibre GL** como motor (teselas vectoriales, estilos por
  datos, relieve 3D, rotación). Es el cambio más grande del proyecto:
  hacerlo detrás de una bandera y migrando capa por capa, no en bloque.
- CBR por viewport con agregación en el servidor; el cliente nunca recibe
  los ~85k puntos.
- Raster propio en COG (bioclima, DEM, pendiente) leído por rangos HTTP, el
  mismo patrón que ya usa NDVI con Sentinel-2.
- **GeoParquet descargable** del registro (ordenado espacialmente, versionado
  con DOI), como producto de datos para investigadores; la vista sigue
  sirviéndose desde la API.
- Consulta puntual de cualquier raster (clic → valor real, no color).

### H3 — Del visor al análisis del predio

*Objetivo: que el perito salga con una respuesta, no solo con un mapa.*

- [~] **Ficha del predio** (en producción desde 2026-10-26, ver
  [Geoprocesos](#geoprocesos-ficha-del-predio-2026-10-26)): dibujar o elegir un polígono (KML, ROL CIREN o a
  mano) y obtener en una sola vista lo que el SIG sabe de él: superficie,
  pendiente media, clases de suelo (% por clase CIREN), cobertura CONAF,
  NDVI histórico, distancia a camino/río/línea eléctrica/área protegida,
  si cae en límite urbano y transacciones CBR comparables cercanas.
- ~~Exportar esa ficha como **anexo PDF** con mapa, leyenda, fuentes y
  vintages~~ — hecho el 2026-12-01 (v0.6.0).
- [~] **Comparables**: selección de transacciones por cercanía + destino +
  superficie, con su estadística (mediana, P25/P75) y su mapa. *Hecho:*
  cercanía, destino y superficie similar; *falta:* filtros de fecha.
- Herramientas clásicas: buffer, intersección con capas activas, perfil de
  elevación sobre una línea, distancia a la red vial.
- Export **DXF** y **GeoPackage** del viewport y de la ficha. *Hecho:* la
  ficha en GeoJSON y los comparables en CSV.
- Restricciones de la Fase 2 (erosión, peligros geológicos, contexto
  hídrico) entran aquí como insumos de la ficha.

### H4 — Tiempo y cambio

*Objetivo: responder «qué cambió en este predio y cuándo».*

- Selector temporal transversal: NDVI por fecha, cicatrices de incendio por
  temporada, cambio de uso CONAF/SIMEF entre catastros.
- Detección de cambio sobre Sentinel-2 (pérdida de cobertura, nuevas
  plantaciones, construcción) por predio y por comuna.
- **Bosque nativo vs. plantación por fenología**: compuestos estacionales de
  Sentinel-2 con bandas *red-edge* (B5-B7) y clasificación Random Forest,
  publicada como COG anual.
- **Comparador deslizante** (*swipe*) entre dos capas o dos fechas.
- Series del mercado: $/m² mediano por comuna y año, con el mapa de calor
  animado por período.
- Ortoimágenes históricas donde la licencia lo permita (§ 4.3).
- Escenarios climáticos CMIP6 (§ 5.5) como el «tiempo futuro» del mismo
  selector.

### H5 — Modelos, apertura y comunidad

*Objetivo: que el SIG produzca conocimiento y que otros construyan encima.*

- **Modelo de valor explicable**: regresión espacial (hedónica / Durbin
  espacial; **MGWR** para que cada covariable tenga su
  propia escala) con las capas del SIG como covariables, validado con
  **validación cruzada por bloques espaciales**; publicar coeficientes
  locales, error, mapa de residuos y explicaciones **SHAP** con intervalo —
  nunca un «precio automático» sin intervalo.
- **Métricas de paisaje precalculadas** (fragmentación, conectividad) como
  atributos de cada transacción, sin sumar valores de cambio y de bienestar
  (SEEA EA ≠ InVEST).
- Conectividad y fragmentación de hábitat (§ 5.4) y biodiversidad (Fase 6)
  como capas derivadas, reproducibles desde el ETL.
- **API pública `1.0.0`** documentada (OpenAPI), con cuotas y ejemplos en
  Python/R; datasets derivados con DOI (Zenodo) y `CITATION.cff` al día.
- Notebook o paquete de reproducción para investigadores (el mismo cálculo
  que el visor, fuera del navegador).
- **Más clientes de la misma API**: el visor es un cliente entre varios. Una vez
  estable `1.0.0`, abrir canales en este orden y sin abrir el siguiente sin
  métricas del anterior: plugin para un GIS web o de escritorio (QGIS), paquete
  Python/R para notebooks. Toda la lógica y la frontera de PII quedan en la API;
  los clientes solo traducen respuestas a capas.
- Internacionalización (inglés) del visor y de la documentación.
- Comunidad: issues `good first issue`, guía paso a paso de «cómo agregar
  una capa» y un proceso para que terceros propongan fuentes.

### Banco de ideas (sin horizonte)

Ideas que todavía no tienen lugar; se promueven a un horizonte cuando la
analítica o un usuario las justifique.

- Modo offline (PWA) para terreno, con las capas del predio en caché.
- Captura en terreno: fotos georreferenciadas y notas ligadas a un punto,
  guardadas solo en el dispositivo.
- Vista 3D del relieve con las capas drapeadas.
- Isócronas de acceso (tiempo a la ciudad o al puerto más cercano por la
  red vial MOP).
- Radiación solar y exposición derivadas del DEM (frutales, viñas).
- Riesgo de helada a partir de bioclima + relieve.
- Integración con QGIS: publicar las capas derivadas como servicio OGC
  (WMS/WFS/OGC API Features) de solo lectura.
- Alertas: «avísame si aparece una transacción nueva en esta comuna». Sin
  cuentas: un feed Atom por comuna generado junto al archivo estático de puntos.

### Ideas desde Google Earth Web *(revisión 2026-11-06)*

Recorrido de Google Earth Web (plan gratuito) sobre Mulchén, para contrastar
herramientas. Muchas ya existen aquí (relieve con pendiente y exposición,
medir, dibujar o importar un polígono, NDVI, ficha del predio, coordenadas
bajo el cursor). Solo se anotan las que faltan o las que conviene copiar en
la forma. Las fuentes de datos marcadas «por verificar» van a
[Por verificar antes de actuar](#por-verificar-antes-de-actuar).

| Idea | Qué hace Google Earth | Cómo encaja aquí | Horizonte |
|---|---|---|---|
| **Cobertura terrestre 10 m** | Capa *WorldCover* v100 (2020) y v200 (2021) de la ESA, en el plan gratuito | Mismo patrón que NDVI y Relieve: COG público → PNG por viewport + clase en «¿Qué hay aquí?» y % por clase en la ficha. Complementa al catastro CONAF donde está desactualizado | H2 |
| **Historial de inundación** | % del tiempo con agua 1999–2020 por píxel | Candidato: *Global Surface Water* (JRC), global y ya calculado. Cubre el hueco de § 5.3b sin esperar a la DGA. Para tasación: riesgo de anegamiento del predio | H2 / Fase 5 |
| **Detectar cambio** con UX acotada | Elegir área + año de referencia + año de comparación + umbral «grado de cambio» + opacidad; se basa en *embeddings* AlphaEarth | Le da forma concreta al ítem de detección de cambio de H4: el usuario fija área y dos años, no un mapa nacional precalculado. Primer paso posible: la diferencia de NDVI que ya tenemos | H4 |
| **Clasificar por similitud** | «Clasificar»: marcar ejemplos y que el modelo encuentre zonas parecidas | Con *embeddings* anuales de 10 m: «predios con cobertura parecida a este», útil para buscar comparables por paisaje y no solo por distancia | H5 |
| **Curvas de nivel y pendiente bajo demanda** | Se dibuja un área, se elige intervalo (20/40 m) o resolución y se genera la capa solo ahí | Alternativa a una capa nacional de curvas: generarlas sobre el polígono de la ficha a partir de GLO-30 (marching squares). Más barato y suficiente para un anexo | H3 |
| **Línea de tiempo de imágenes** | Barra con las fechas de captura disponibles y salto entre ellas | Selector temporal de H4 con fechas reales (escenas Sentinel-2 ya indexadas para NDVI). La fecha de la imagen visible se muestra siempre en la barra inferior: vale la pena hacer lo mismo con el mosaico satelital y el NDVI | H4 |
| **Proyectos** | Guardar marcadores, polígonos y capas en un «proyecto» y retomarlo | Sin cuentas: guardar en `localStorage` varios predios con su ficha y exportarlos/importarlos como KML/GeoJSON. Extiende el permalink, que hoy guarda una sola vista | H3 |
| **Seleccionar elementos** | Selección de varios objetos del mapa a la vez | Selección por rectángulo/lazo de transacciones CBR → estadística y export de solo esas | H3 |
| **Avisos de novedad por herramienta** | Punto rojo y «¡Nuevo!» en el botón de cada herramienta nueva, más un diálogo de novedades | Barato: marcar la capa o herramienta recién publicada en el control de capas hasta que el usuario la abra (estado en `localStorage`). Complementa a `UpdateNotice` | H1 |
| **Consulta en lenguaje natural** | «Ask Google Earth» (búsqueda conversacional) | Traducir «terrenos agrícolas sobre 10 ha en Mulchén desde 2022» a filtros existentes, no a SQL libre. Solo si la analítica muestra que los filtros cuestan | Banco de ideas |

No se copian: diseños de edificios y viabilidad solar (fuera del público
del SIG), desmonte y terraplén, y las capas solo para EE. UU. (zonificación,
accesos vehiculares, ingresos, puntos de carga).

### Ideas de catálogo y herramientas por comuna *(revisión 2026-11-20)*

Revisión de visores territoriales pensados para municipios y servicios
públicos. Varias herramientas ya existen aquí o están anotadas (búsqueda
por coordenadas, metadatos FAIR, comparador deslizante, modo imprimir); se
anotan las que faltan y cómo hacerlas sin cuentas (ADR de solo lectura) y
sin informes estáticos que envejezcan.

| Idea | Qué resuelve | Cómo encaja aquí | Horizonte |
|---|---|---|---|
| **Ficha de metadatos por capa** | Saber de dónde viene una capa, de cuándo es y si se puede reutilizar, sin salir del mapa | Botón «i» en el panel de capas que lea el `meta.json`: organismo, vintage, licencia, CRS, escala y enlace al servicio original. Mismos campos mínimos que el ítem «Metadatos FAIR por capa», así el export DCAT/ISO 19115 sale del mismo archivo | H1 |
| **«Acercar a la capa»** | Encontrar una capa que no cubre la vista actual | Acción en «Capas activas»: encuadrar el bbox de la capa (las estáticas lo traen; las remotas, del `extent` del servicio) | H1 |
| **Ir a coordenada** | El perito recibe coordenadas de un plano o de una escritura | Entrada inversa del renglón de coordenadas: decimal, GMS y UTM 18S/19S, con el datum del ítem «Conversión de datum». Concreta el ítem «Búsqueda por coordenadas» | H1 |
| **Descargar capa** | Llevar la capa a QGIS o CAD | Solo capas con licencia abierta (áreas protegidas, límites comunales, red caminera, drenaje): el GeoJSON ya está publicado. Nunca capas cuya fuente no autoriza republicar | H1 |
| **Vista por comuna** | Entrar al mapa «por mi comuna» en vez de por capa | Elegir comuna → encuadre + filtro de transacciones + resumen. Reusa el selector de comuna del filtro y los límites DPA | H3 |
| **Ficha comunal dinámica** | Un informe comunal que no envejece | Generada desde los datos, no subida a mano: $/m² mediano y cuartiles por destino y año (`/api/stats`, mapa de calor), superficie protegida, % bajo límite urbano, suelos clases I–IV, superficie frutícola y enlace al reporte comunal de la BCN. Exportable a PDF con el cajetín del export PNG. Es la versión por comuna de la ficha del predio | H3 |
| **Agregar servicio de mapa del usuario** (WMS / ArcGIS REST) | Ver cualquier capa de una IDE oficial sin que el SIG la mantenga | Mismo modelo que las capas KML: la URL se guarda en el navegador (IndexedDB) y la petición sale del dispositivo, no del servidor. Si el servicio no permite CORS, avisar en vez de proxearlo por defecto (costo y responsabilidad) | H2 |
| **Manual corto de uso** | Personas no técnicas que llegan al visor | «Cómo se usa» de una página, enlazado desde la barra superior, con tres recorridos: buscar un predio, comparar precios, exportar una lámina | H1 |
| **Taller de uso** (60 min, en línea) | Encontrar usuarios reales y recoger qué les falta | Módulo teórico (qué datos hay y sus límites) + práctico (buscar, filtrar, exportar). Público: peritos, municipios rurales y estudiantes | Banco de ideas |

Capas que estos visores tratan como básicas y que aquí faltan; antes de
actuar, confirmar fuente primaria, licencia y endpoint en
[Por verificar antes de actuar](#por-verificar-antes-de-actuar):

- **Sitios prioritarios para la conservación** (MMA): muy alineada con el
  eje de conservación.
- **Planes reguladores intercomunales y metropolitanos** (PRI/PRM): hoy solo
  está el límite urbano; es una restricción clave en tasación periurbana Fase 4 de
  [`plan-ipt.md`](./plan-ipt.md).
- **Período libre de heladas / agroclima**: buscar la capa oficial antes de
  derivarla de bioclima + relieve (ver «Banco de ideas»).
- **Riesgos de desastre** (remoción en masa, tsunami, volcánico): refuerzan
  § 2.3 y § 3.3.
- **Derechos de agua**: confirma la prioridad del ítem 5 de «Por dónde
  retomar».

No se copian: cuentas de usuario para guardar vistas (el permalink y el
almacenamiento del navegador lo cubren), árboles de capas por comuna con
nombres de tabla crudos, e informes comunales en PDF estáticos.

### Ideas desde exploradores de transacciones y coberturas *(revisión 2026-11-22)*

Recorrido del explorador oficial de compraventas de Francia (DVF,
`explore.data.gouv.fr/fr/immobilier`), de la plataforma de MapBiomas Chile y
de los tableros por país de Global Nature Watch (ex Global Forest Watch). DVF es
el análogo público más cercano a este SIG: transacciones abiertas con mapa,
estadísticas por territorio y FAQ sobre el dato. Ya existen aquí la medición, el
permalink, la ficha del predio y las capas KML; se anota lo que falta.

| Idea | Qué hace la referencia | Cómo encaja aquí | Horizonte |
|---|---|---|---|
| **Agregados precalculados por territorio** | DVF sirve JSON chicos por nivel (país, departamento, comuna): serie mensual de conteo y mediana de €/m² por tipo, e histograma de 10 tramos | Publicar `stats/` por región y comuna (conteo, mediana, P25/P75 de UF/m² por destino y año, histograma) junto al archivo diario de puntos, con el mismo token. El panel sin filtros finos deja de consultar la base; es el primer paso de la etapa B (fila 1a de «Por dónde retomar») | H1 |
| **Panel por nivel territorial** | El panel cambia al bajar de país a comuna, con migas de pan | País → región → comuna, reusando el selector de comuna del filtro. Base de la vista por comuna y de la ficha comunal dinámica | H3 |
| **Frase-titular de la ficha** | Global Nature Watch abre cada tablero con una frase generada («En 2020, Chile tenía…») | «En Valdivia se inscribieron N compraventas agrícolas desde 2015; la mediana es X UF/ha». Sale de los agregados; reutilizable en el export PNG | H3 |
| **Ficha comunal por pestañas** | Pestañas Resumen / Cobertura / Cambio / Uso / Fuego / Clima, y cada gráfico se comparte y descarga por separado | Mercado / Suelo / Coberturas / Agua / Riesgos; descarga CSV del gráfico visible, con la atribución dentro del archivo | H3 |
| **Pestaña «Tabla»** | DVF muestra las ventas del encuadre como tabla | Tabla paginada y ordenable de las transacciones del encuadre, exportable. Para elegir comparables una tabla rinde más que el mapa | H3 |
| **Estadísticas de mi polígono** | MapBiomas calcula superficie por clase y su serie para una geometría propia | Sobre la capa KML del usuario, en el navegador: transacciones dentro (n, mediana UF/ha) y % por clase de suelo, cobertura CONAF y humedal | H3 |
| **Ranking de comunas** | MapBiomas ordena los territorios por la clase elegida | Ranking por mediana UF/m², por `n` o por variación anual para el destino elegido; sale de los agregados | H3 |
| **Búsqueda de ROL paso a paso** | DVF compone el identificador de parcela por partes (departamento → comuna → sección → número) | Región → comuna → manzana → predio, en vez de un solo campo: menos errores de formato | H1 |
| **«¿Por qué falta o está mal mi transacción?»** | FAQ de DVF: qué incluye el precio, por qué faltan datos y dónde reportar un error | Página corta con la cobertura real por Conservador y año (ya calculada para `/estado`), qué significa cada campo y un canal para reportar errores. Complementa a `/privacidad` | H1 |
| **Fecha de los datos siempre visible** | DVF muestra «última actualización» en el encabezado | La fecha del último ingreso, al pie del mapa o en el panel CBR, no solo en `/estado` | H1 |
| **Micro-encuesta de intención** | Global Nature Watch pregunta «¿qué viniste a hacer hoy?» con opciones cerradas | Un evento más de la analítica interna: una pregunta, cinco opciones fijas, sin texto libre (no recibe datos personales) y sin cuentas | H1 |
| **Mapa base vectorial abierto** | MapBiomas usa VersaTiles (teselas vectoriales abiertas, sin clave ni cuota) | Candidato de fondo si se migra a MapLibre (H2) | H2 |

No se copian: transacciones pegadas a la parcela catastral (requiere una capa de
predios redistribuible, que no existe en Chile), y la ventana fija de cinco años
de DVF (la serie larga es valor científico; queda como opción solo para descargas
masivas).

## Riesgos transversales (revisar al cerrar cada fase)

1. **Fragilidad de servidores del Estado**. Documentado en
   `fuentes-gis-chile.md` § «Hallazgo transversal» (CIREN y MOP colapsan). Aplicar la regla
   *"1 sola request masiva cacheada, reintento con backoff largo"*.
2. **Vintages desalineados**. Cada capa trae su propia fecha de corte;
   el SIG termina mezclando capas con hasta 5 años de desfase.
   Documentar siempre en `meta.json` y mostrar en el panel un tooltip
   "vintage: YYYY-MM".
3. **Cobertura nacional incompleta**. CIREN-Suelos no cubre todo Chile;
   la Catastro Frutícola tampoco; NDVI Visual exige zoom ≥ 10 y escenas
   recientes despejadas. Manejar ausencias como *primera
   clase de feature* (gris + mensaje), no como bug. Documentar umbral de
   resolución en el panel de cada capa.
4. **Licencias y atribución**. La regla de los "3 lugares" (panel,
   popup, meta.json) vale para todas las capas nuevas. Cualquier
   capa nueva que entre con pago o con condiciones de uso restrictivas tiene que tener la
   aprobación del usuario en CHANGELOG antes de mergear. Atención especial
   con datos de biodiversidad (eBird, FloraChile): tienen licencias
   específicas de atribución y cita de investigación.
5. **PII**. Catastro Frutícola y Directorio Frutícola CIREN contienen
   *Productor con razón social* y *rol*. El popup del CBR nunca debe
   exponer razón social ni el nombre del productor; usar el ROL
   como pivote y dejar el link-out a CIREN si el usuario quiere
   profundizar.
6. **Series temporales y lag de datos**. Capas como NDVI o eBird
   tienen delays (MODIS es 1–2 días, eBird es agregación mensual,
   datos de biodiversidad tienen lag de años). Documentar en `meta.json`
   la fecha de actualización esperada y en el panel mostrar "datos
   actualizados al YYYY-MM-DD; próxima actualización: YYYY-MM-DD".

## Cómo actualizar este documento

1. Al cerrar un ítem de cualquier fase, moverlo a un historial breve
   bajo "Hitos" (abajo) con la fecha y el commit/versión.
2. Al proponer un nuevo ítem, evaluarlo contra los **4 ejes de
   priorización** (valor tasación rural + valor ecoinformática +
   accesibilidad + costo) y justificar la fase asignada en el PR.
   Un ítem entra más rápido si suma valor en ambos públicos.
3. Trimestral: revisar `fuentes-gis-chile.md` para ver si
   algún organismo publicó una capa relevante (especialmente IDE
   Minagri, ClimateChile, datos de biodiversidad emergentes).
4. Priorizar con lo que mide la analítica interna: una capa o función que
   nadie usa no justifica su costo de mantenimiento.
5. Mantener viva la tabla [«Por dónde retomar»](#por-dónde-retomar): al
   cerrar un ítem, sacarlo y subir el siguiente desde la deuda 🔴/🟡 o desde
   el horizonte activo de la [ruta larga](#ruta-gis-de-largo-plazo-horizontes-h1h5).
   Cuando un horizonte quede sin ítems abiertos, marcar el siguiente como
   activo.
6. Cada revisión de deuda verifica los ítems contra el código (tamaños de
   archivo, `npm audit --omit=dev`, versión de Node en CI) antes de copiarlos:
   un roadmap que repite deuda ya pagada pierde credibilidad.

## Hitos

- **2026-10-26 — Ficha del predio, primer geoproceso**: polígono dibujado,
  por vértices UTM, KML o ROL CIREN → comuna, límite urbano y áreas
  protegidas en PostGIS (geometría sin simplificar, `ST_Subdivide`), relieve
  Copernicus por barrido de filas y comparables CBR por destino. Descarga
  GeoJSON y CSV.

- **2026-10-18 — Fuentes de la Fase 2 verificadas**: derechos de agua DGA
  (76k puntos) y eventos de remoción en masa de Sernageomin (18k puntos),
  cada uno con sus trampas documentadas en § 2.2 y § 2.3. CONAF informa su
  estado a la leyenda.
- **2026-10-16 — Conservadores de Bienes Raíces**: oficinas con su
  jurisdicción resaltada al abrir el popup.
- **2026-10-11 — Relieve (Copernicus GLO-30)** por viewport (sombreado,
  pendiente SAG, exposición) y **medición** de distancias y superficies con
  escala numérica.
- **2026-10-10 — Revisión externa** contrastada con el código: se adoptan R2
  + PMTiles (capas redistribuibles), COG, GeoParquet descargable, fenología
  red-edge y MGWR + bloques espaciales + SHAP.
- **2026-10-10 — Menos consultas y 429 honesto**: grilla + debounce en las
  capas ArcGIS (≈ 2,3× menos peticiones) y un solo `useViewportRaster`.
- **2026-10-10 — Consulta integrada del punto**: un clic, un popup con
  todas las capas activas (remotas en paralelo, estáticas por punto en
  polígono, mapa de calor), en lugar de popups que se pisaban.
- **2026-10-10 — Permalink**: la URL describe la vista (encuadre, capas,
  fondo, filtros) y el botón «Compartir vista» la copia o la comparte.
- **2026-10-10 — v0.2.0**: humedales, ubicación GPS, Node 22 en CI y Vercel,
  runner fijo, build en CI y el aviso de error CBR que ya no bloquea el mapa.
- **2026-10-10 — Humedales (MMA)**: Inventario Nacional + humedales urbanos
  declarados (Ley 21.202), capa dinámica remota con estado en la leyenda.
- **2026-10-10 — Revisión del roadmap**: deuda verificada contra el código,
  nuevas secciones (higiene del repo público, datos/ETL, rendimiento), cola
  «Por dónde retomar» y ruta de largo plazo H1–H5.
- **2026-10-06 — Coordenadas del cursor** (decimal, GMS, UTM), **Neutro**
  como fondo por defecto y **carga de KMZ**.
- **2026-10-05 — Revisión de deuda técnica**: Next 16.3.8 (CVE crítico),
  Vitest en CI, contrato de error único en la API y `MapView`/`page.tsx`
  divididos en hooks. Pendientes en «Deuda técnica».
- **2026-10-04/05 — Analítica interna sin cookies** y registro de acceso a la
  API de datos desde el proxy.
- **2026-09-27 — NDVI Visual (Sentinel-2)** por viewport y nuevo panel de
  capas `LayerSidebar` (dock + drawer mobile, buscador, grupos).
- **2026-09-17 — Serie mensual de NDVI** por punto o polígono (PR #12).
- **2026-09-07 — Lectura multicapa**: inspector «Capas activas», opacidad por
  capa y PNG que respeta el alfa de cada capa.
- **2026-09-03 — Bioclima (WorldClim 2.1)**, primera capa de la Fase 5. El PNG
  se reproyectó a Web Mercator tras salir corrido hasta 287 km al sur.
- **2026-08-28 — v0.1.0**, primer release etiquetado: propiedades rurales y
  export PNG reparado.
- **2026-08-27 — Mapa de calor de valor** ($/m²) y selector de mapa base.
- **2026-08-26 — Estadísticas del panel CBR corregidas**: denominadores reales,
  `$/m²` como razón de totales + mediana ([`estadisticas.md`](./estadisticas.md)).
  Cambio incompatible en el campo `precio_m2` del endpoint público.
- **2026-08-22/24 — Recursos vegetacionales (CONAF)** y **líneas de transmisión**.
- **2026-07 — Catastro frutícola y red de drenaje DGA**; el repositorio se
  publica como open source el 2026-07-22.
