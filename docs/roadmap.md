# Roadmap del SIG de suelo: `sig.gabrielpantoja.cl`

> Tablero de lo que viene. Última actualización: 2026-12-11 (v1.0.0).
> Lo ya hecho está en [`CHANGELOG.md`](../CHANGELOG.md); el diseño de lo que está
> en producción, en [`design-notes.md`](./design-notes.md).

## Visión

Una plataforma geoespacial abierta que sirva en una sola vista a la **tasación
rural**, la **ecoinformática** y la **conservación**: qué es cada predio, qué
restricciones tiene, qué ha cambiado en él y cuánto paga el mercado por predios
comparables.

## Estado actual (v1.0.0)

| Grupo | En producción |
|---|---|
| Mercado | Compraventas (~460 mil, curadas + SII, desde teselas PMTiles con anillos de conteo), mapa de calor ($/m²), oficinas de Conservadores |
| Predio y normativa | Propiedades rurales CIREN (con búsqueda por ROL), zonificación PRC y PRI/PRM (normas de Temuco), límite urbano, límites comunales |
| Suelo y coberturas | Suelos CIREN, catastro frutícola, recursos vegetacionales CONAF, NDVI Sentinel-2 |
| Agua y conservación | Áreas protegidas, humedales MMA, red de drenaje DGA |
| Territorio | Relieve Copernicus, bioclima WorldClim, red caminera, líneas de transmisión |
| Herramientas | Ficha del predio (con anexo PDF), «¿Qué hay aquí?», medición, capas KML/KMZ propias con etiquetas, preferencias del mapa, permalink, export PNG/CSV/GeoJSON |

Catálogo técnico: [`arquitectura-capas.md`](./arquitectura-capas.md). Estado del
dato en vivo: [`estado.md`](./estado.md).

## Por dónde retomar

Cola corta y ordenada. La deuda 🔴 va antes que cualquier capa nueva; la 🟡 se
intercala (una por cada capa o función).

| # | Qué | Por qué |
|---|---|---|
| 1 | 🔴 Cargar las capas oficiales en PostGIS (`db/capas.sql` + `npm run data:load:postgis`) | Sin ellas la ficha no responde comuna, límite urbano ni áreas protegidas |
| 2 | 🔴 Estadísticas y facetas sin consultar la base | El mapa ya filtra sin la base (teselas: comuna, destino y año exactos bajo z12; todo desde z12), pero el panel de estadísticas, las facetas y el mapa de calor siguen consultando Neon con cada filtro. Siguiente paso: agregados precalculados por comuna, destino y año, publicados junto al `.pmtiles` |
| 3 | 🟡 Revisar la concentración de ventas SII en Aysén | El anillo regional suma ~40 mil (Coyhaique 28 mil, Aysén 7 mil, Río Ibáñez 5 mil): descartar duplicados o subdivisiones contadas lote a lote antes de usarlo como comparable. Se revisa en el repo de la base |
| 4 | 🟡 Cupos de consulta separados por costo (datos, imágenes, consultas) y tope por organismo | El cupo único de 60/min se agota con varias capas remotas |
| 5 | 🟡 Dividir `LayersControl.tsx`, `MapView.tsx` y `page.tsx` | 1.880, 1.406 y 1.243 líneas |
| 6 | 🟡 Normas urbanísticas de Valdivia y cotejo de las de Temuco | Ver [plan IPT](./planes/plan-ipt.md) |
| 7 | 🟢 Humo end-to-end con Playwright | Protege el export PNG, las capas remotas y los anillos de transacciones (tooltip con conteo, aviso de filtros bajo z12) |
| 8 | 🟢 Tesela z12 más pesada: 1,35 MB (centro de Santiago) | `alta` va completa desde z12. Si pesa en celular, adelgazar `alta` en z12 o empezar los puntos en z13 (`docs/teselas-transacciones.md`) |

## Capas y fuentes

| Qué | Prioridad | Detalle |
|---|---|---|
| Derechos de agua DGA (puntos, sin nombre del solicitante, datum convertido) | 🟡 | [investigación](./investigacion/derechos-agua-dga.md) |
| Carta IGM 1:50.000 por su toponimia rural (aprobada, capa remota) | 🟢 | [investigación](./investigacion/carta-igm.md) |
| Eventos históricos de remoción en masa (no son zonas de peligro) | 🟢 | [investigación](./investigacion/sernageomin.md) |
| Cartografía predial SII (bloqueada: requiere sesión) | 🟢 | [investigación](./investigacion/sii-cartografia.md) |
| Inventario de erosión de suelos CIREN (cobertura O'Higgins a Los Lagos) | 🟢 | <https://inventarioerosion.ciren.cl/> |
| Validar en vivo el ROL de los puntos CBR (API IDE Minagri) | 🟢 | `https://api-ideminagri.ciren.cl/api/validador/` |
| Incendios (FIRMS, polígonos CONAF) e inundaciones (JRC Global Surface Water) | 🟢 | Verificar licencias |
| Línea de costa SHOA; manzanas censales INE | 🟢 | Verificar canal de descarga |
| Sitios prioritarios de conservación (MMA) y agroclima | 🟢 | Verificar fuente primaria y licencia |
| Riqueza de especies GBIF con esfuerzo de muestreo | 🟢 | Una celda sin registros no es una celda sin especies |
| Cambio de uso CONAF/SIMEF; cobertura 10 m ESA WorldCover | 🟢 | |
| Corredores biológicos y fragmentación (derivado); CMIP6 | 🟢 largo plazo | |

Bioclima: falta la consulta puntual (publicar los valores crudos) y una rampa de
precipitación que no se confunda con el mar. NDVI: falta selector de fecha y la
diferencia entre dos fechas.

**Reglas duras:** solo datos públicos y oficiales, sin PII (Ley 19.628);
atribución en panel, popup y `meta.json`; sin WMS teselado contra servidores del
Estado; el dato es referencial.

## Ficha del predio

- [ ] Suelos CIREN y cobertura CONAF por hectárea: `query` del MapServer con la
      geometría del predio e intersección en PostGIS sobre literales, sin tablas.
      Falta verificar que el servicio acepte `query` con geometría.
- [ ] Distancias a camino (con ROL), río o estero y línea eléctrica. Distancia sí,
      servidumbre nunca.
- [ ] Humedales MMA en la ficha.
- [ ] Comparables: rango de fechas y excluir las inscripciones del propio predio.
      Decidir si siguen los filtros activos (hoy no).
- [ ] Editar vértices arrastrándolos y llevar la ficha al permalink.
- [ ] Convertir PSAD56/SAD69 en la entrada de coordenadas (hoy solo se advierte).
- [ ] Export GeoPackage y DXF.

## Producto y UX

Planes en curso:

- [Mapa de calor](./planes/plan-mapa-de-calor.md): fases pendientes.
- [Zonificación IPT](./planes/plan-ipt.md): resto de comunas y mantenimiento.
- [Láminas de informe y control automatizado](./planes/laminas.md).
- [Rediseño UX/UI con shadcn/ui](./planes/ux-ui-shadcn.md): cimientos (tokens,
  tipografía, z-index), panel de capas, barra superior, ficha e identidad.

Pendientes sueltos:

- [ ] Capas KML: tabla de atributos, categorizar por atributo, íconos propios del KMZ,
      descargar e importar «mis capas», aviso de espacio.
- [ ] Copiar coordenadas del cursor y verlas en pantallas táctiles; ir a una
      coordenada pegada.
- [ ] Reordenar capas; advertir sobre el mapa cuando el `n` del calor es bajo.
- [ ] Ficha de metadatos por capa, «acercar a la capa» y descarga de las capas con
      licencia abierta.
- [ ] Estadísticas: percentiles, histograma, series por año, notación compacta,
      filtros activos visibles en el panel.
- [ ] Comparador de hasta tres transacciones; tabla de las del encuadre; selección
      por rectángulo.
- [ ] Vista por comuna y ficha comunal generada desde los datos.
- [ ] Fecha de los datos siempre visible y página «por qué falta o está mal mi
      transacción».
- [ ] Caché de la CDN desfasada tras cargar datos (versionar la clave de caché).
- [ ] Descargar de nuevo solo si el filtro no es un subconjunto del cargado.
- [ ] Normalizar comunas contra el CUT («Puerto Aysén» y «Aysén»).
- [ ] Panel web del reporte de analítica.

Accesibilidad y mobile ([auditoría 2026-08](./historico/auditoria-ux-2026-08.md)):

- [ ] Patrón combobox del geocoder y un solo geocoder en el DOM.
- [ ] Repartir el borde inferior en mobile; objetivos táctiles de 48 dp.
- [ ] Service worker para terreno sin señal.
- [ ] `og:image` y vista inicial ajustada a los datos.

## Deuda técnica

🔴 bloquea o expone · 🟡 frena el desarrollo · 🟢 mejora la calidad.

**Plataforma y repositorio**

- [ ] 🔴 Clones anteriores a la reescritura de historia no deben empujar ramas ni
      tags viejos: `git fetch --prune --force` y `git reset --hard origin/main`.
- [ ] 🟡 Vulnerabilidades solo de desarrollo (`mapshaper`,
      `@next/eslint-plugin-next`): revisar en cada bump.
- [ ] 🟡 npm 10 falla al agregar dependencias: usar `npx npm@11 install …` y luego
      `npm install --package-lock-only`.
- [ ] 🟡 *Secret scanning*, *push protection* y CodeQL o `gitleaks`.
- [ ] 🟢 Release de GitHub automático al empujar un tag `v*`.
- [ ] 🟢 Decidir qué hacer con Dependabot (sus merges lo dejan como contribuidor).
- [ ] 🟢 Anotar en `CONTRIBUTING.md` que commits y PR no llevan datos de
      tasaciones, rutas locales ni credenciales.

**Frontend, datos y rendimiento**

- [ ] 🟡 Un 429 propio se informa como caída del organismo en los avisos de export.
- [ ] 🟡 `/api/points`: que el mapa deje de pedir los puntos de una comuna solo
      para encuadrarla, y acotar las respuestas grandes sin romper el contrato.
- [ ] 🟡 Calendario de refresco de las capas estáticas (revisar metadatos de la
      fuente y abrir un issue, sin descargar).
- [ ] 🟡 Tests de los ETL (`scripts/build-*.mjs`) y esquema de `meta.json`
      (base de los metadatos DCAT / ISO 19115).
- [ ] 🟢 `meta.json` con URL, fecha y hash de la fuente.
- [ ] 🟢 `derechos-agua.meta.json` está publicado sin capa.
- [ ] 🟢 Estilos de popups en clases; presupuesto de rendimiento medido con `boot`.

**Tests, seguridad y operación**

- [ ] 🟡 Tests de hooks y componentes (Testing Library).
- [ ] 🟡 Versionar en `db/` los permisos de `web_readonly` (SELECT por columna,
      solo lectura, `statement_timeout`) para poder auditarlos desde el código.
- [ ] 🟡 Rate limit y cachés compartidos entre instancias.
- [ ] 🟡 `analytics_writer` solo con `INSERT`; la purga va a un cron con otro rol.
- [ ] 🟡 Chequeo diario liviano de las fuentes remotas.
- [ ] 🟢 Tests de rutas `/api/*` con la base simulada (que nunca salga PII).
- [ ] 🟢 Cabeceras CSP, `Referrer-Policy`, `Permissions-Policy`,
      `X-Frame-Options`.
- [ ] 🟢 Verificar que las previews no usen la base de producción sin protección.

## Horizontes

Por orden, no por fecha. El activo es el primero con ítems abiertos.

| | Objetivo | Piezas principales |
|---|---|---|
| **H1** (activo) | Cimientos sanos | Deuda 🔴/🟡, E2E, ficha de capa declarativa |
| **H2** | Datos que escalan | Hecho: transacciones en PMTiles con caché en la CDN. Falta: GeoJSON a almacenamiento externo y PMTiles para las demás capas redistribuibles, COG, GeoParquet descargable, evaluar MapLibre |
| **H3** | Del visor al análisis | Ficha del predio completa, comparables, perfil de elevación, buffers |
| **H4** | Tiempo y cambio | Selector temporal, detección de cambio, nativo vs. plantación por fenología, comparador deslizante |
| **H5** | Modelos y comunidad | Modelo de valor explicable con validación espacial, métricas de paisaje, API `1.0.0`, DOI, inglés |

**Migración de GeoJSON** (H2): `public/data/` pesa 62 MB. En git quedan los
`*.meta.json` y los ETL; los datos van a un bucket con una URL base configurable
y un respaldo a la ruta local. Se hace junto con la próxima capa estática grande.

**Investigación** (se reparte entre H3 y H5): marcas de calidad del dato (montos
atípicos, duplicados, georreferenciación), LISA del $/m², escala precio versus
superficie, servicios ecosistémicos, multicriterio y cuentas de extensión SEEA EA.

**Catastro frutícola a PMTiles** (H2): con la simplificación a 3 m (sin
triángulos falsos) el GeoJSON pesa 41,5 MB (5,3 MB gzip), sobre el techo de
6 MB sin comprimir. Teselas vectoriales: geometría completa a zoom alto y solo
lo visible por vista.
Pendiente evaluar el rendimiento antes de decidir:
- Tiempo de descarga y de parseo del GeoJSON al encender la capa (escritorio y
  celular de gama media, con red 4G simulada), comparado con el archivo anterior al 3 %.
- Fluidez de Leaflet a zoom regional (~10) con los ~95k polígonos: FPS al
  desplazarse y memoria de la pestaña.
- Si la tolerancia de 5 m (4,9 MB gzip) o recortar decimales cambia algo perceptible.
- Con esas cifras, decidir si PMTiles va antes que la migración de GeoJSON a un bucket.

## Por verificar antes de actuar

- [ ] Licencia de redistribución de suelos CIREN y catastro CONAF.
- [ ] MapBiomas Chile: colección vigente y años.
- [ ] CR2met, ESA WorldCover, JRC Global Surface Water y embeddings AlphaEarth:
      licencia, años y acceso por rangos HTTP.
- [ ] Derechos de agua posteriores a 2021 en otro servicio DGA.
- [ ] OGUC art. 2.1.17 para predios rurales con peligro de remoción en masa.

## Cómo actualizar

1. Lo terminado se borra de aquí y se anota en `CHANGELOG.md`.
2. Un ítem nuevo se evalúa por valor para tasación, valor para ecoinformática,
   accesibilidad del dato y costo.
3. Un plan en curso vive en `docs/planes/`; al terminar se resume en
   `design-notes.md` y se borra. La investigación de una fuente vive en
   `docs/investigacion/`.
4. Este archivo se mantiene bajo 400 líneas.
