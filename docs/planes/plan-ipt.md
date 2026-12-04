# Plan — Instrumentos de Planificación Territorial (PRC, PRI, PRM)

> Estado: **implementado en v0.7.0** (2026-12-03), salvo lo listado en
> [Pendiente](#pendiente). Lo que sigue es el plan original; donde difiere de lo
> construido manda [`design-notes.md`](../design-notes.md).

## Por qué

Hoy el SIG dice si un punto cae **dentro o fuera** del límite urbano, pero no
**en qué zona** del plan regulador ni qué norma rige. Para un perito la
pregunta real es la del caso que motivó este plan: *«ZHR5 del PRC de Temuco,
subdivisión predial mínima 200 m²»*. La zona y su norma fijan el uso posible,
el número de lotes y, por tanto, el valor (método residual, potencial de
subdivisión). Es además una covariable del modelo hedónico que une cada
transacción CBR al territorio.

## Estado actual

| Pieza | Qué hace | Límite |
|---|---|---|
| `limite-urbano.geojson` (`scripts/build-urban-limit.mjs`) | 601 polígonos de límite urbano, MINVU `IPT/Limites_Urbanos` | Solo el borde; sin zonas |
| «¿Qué hay aquí?» (`usePointQuery.ts`) | Punto en polígono contra el límite urbano | Responde «dentro/fuera», nunca la zona |
| Ficha del predio (`/api/analisis/predio`) | % del predio bajo límite urbano (`capas.limite_urbano`) | Depende de cargar PostGIS (roadmap ítem 0, aún 🔴) |

## Fuente verificada (inventario del 2026-12-02)

`https://geoide.minvu.cl/server/rest/services/IPT` (ArcGIS Server 10.91):

- **38 servicios** (FeatureServer + MapServer cada uno): `PRC_<Región>` (16,
  RM partida en Norte y Sur), `PRI_*` (10), `PRDU_*` (3), `PRMS`, `PRMC`,
  `PREMVAL`, `PRI_Area_Rural`, `PRI_Extension_urbana`, `IPT_AREA_RIESGO`,
  `Patrimonio`, `Áreas_verdes_IPT`, `Limites_Urbanos` (la que ya usamos).
- **563 subcapas, ~132 mil polígonos**. 478 son PRC: una subcapa por plan
  (`PRC_Temuco`, `PRC_Valdivia`…), más sus seccionales, áreas de riesgo,
  protección y zonas no edificables (ZNE, polilíneas).
- Temuco: `PRC_Araucania` subcapa 11 `PRC_Temuco` (1.788 polígonos; zonas
  `ZHR1`–`ZHR6`, `ZHE*`, `ZM*`, `ZE*`, `AV`…), 12
  `PRC_Temuco_Areas_de_proteccion_y_riesgo`, 13 `PRC_Temuco_Cajon`.
  `ZHR5` = «Zona La Frontera Base, Zona Pueblo Nuevo Base».
- Valdivia: `PRC_Los_Rios` subcapa 1 `PRC_Valdivia` (332 polígonos) y el
  seccional Barrios Bajos.
- `MapServer/export` (PNG32, `imageSR=3857`, máx. 4096 px) e `identify`
  responden en ~1 s. `maxRecordCount` 2000.
- Metadato del servicio: *«Interpretación de los planos oficiales de los
  PRC…»*, autoría DDU / Seremi MINVU / CEHU. **No declara licencia** (igual que
  el límite urbano: «dato público institucional»).

### Lo que trae y lo que NO trae

Atributos comunes (normalizables; los nombres varían por capa):

| Concepto | Variantes en la fuente |
|---|---|
| Zona | `ZONA` |
| Nombre de zona | `NOMBRE` / `NOM` |
| Usos permitidos / prohibidos | `UPERM`; `UPROH` / `UPROM` |
| Comuna, localidad | `COM`/`COMUNA`; `LOCALIDAD`/`LOC`/`SECTOR` |
| Código territorial | `CUT` (no siempre) |
| Publicación en el Diario Oficial | `P_DO`, `N_DOC`/`N_DO`, `T_DO` (no siempre) |

**Las normas urbanísticas (subdivisión predial mínima, densidad, coeficientes,
altura) NO vienen** salvo en 5 subcapas que traen `SDPM`, `DEN`, `COS`, `CC`,
`RAS`, `AMAXED`: Nueva Imperial, Puerto Varas, Lo Barnechea, El Quisco y
áreas de riesgo del PRI de Valparaíso. La «subdivisión mínima 200 m²» de ZHR5
vive en la **Ordenanza Local** del PRC de Temuco, no en el SIG del MINVU.
Por eso el plan tiene dos mitades: la zona (automática, nacional) y la norma
(curada, comuna por comuna).

Problemas de calidad observados: tres sistemas de referencia
(EPSG:32719, 32718, 3857), esquemas heterogéneos, `UPROH` con el texto
`"Null"`.

## Plan por fases

### Fase 1 — Capa «Zonificación IPT» (dinámica remota) · esfuerzo S-M

Mismo patrón que humedales (`/api/humedales/{export,identify}`), nada estático:

1. **Índice de servicios** `public/data/ipt-servicios.json`, generado por
   `scripts/build-ipt-indice.mjs`: por servicio y subcapa, extent en WGS84,
   tipo (zonificación / riesgo / protección / ZNE / seccional / límite),
   comuna y CUT. Sirve para saber qué servicio pedir en cada viewport sin
   consultar los 38. Incluye el conteo por subcapa para detectar cambios.
2. **Proxy** `src/app/api/ipt/{export,identify}/route.ts` + `src/lib/ipt.ts`
   y `ipt-proxy.ts`: lista cerrada de servicios (solo los del índice; nunca
   una URL del cliente), `enforce()`, un PNG por viewport con
   `imageSR=3857` (nunca WMS teselado), a lo sumo 2 servicios por vista
   (bordes regionales). Visible desde zoom 13: más lejos no se lee la zona.
3. **«¿Qué hay aquí?»**: una sección nueva en `usePointQuery.ts` (no un popup
   propio): instrumento, zona, nombre, usos permitidos y prohibidos, y si el
   punto además cae en área de riesgo, protección o ZNE del mismo plan.
   Normalizar esquemas y codificación en el servidor.
4. **Aviso legal obligatorio** en la sección, la leyenda y el cajetín del
   export: *«Interpretación del MINVU de los planos oficiales. No reemplaza el
   Certificado de Informaciones Previas (CIP) de la DOM ni la ordenanza
   vigente.»*
5. Integración de siempre: `layer-catalog.ts`, `layerFlags` en `page.tsx`,
   `permalink.ts`, `layer-opacity.ts`, `export-metadata.ts` (skill
   `map-export`), eventos en `analytics-events.ts`, fila en
   `arquitectura-capas.md` y en `fuentes-gis-chile.md`, sección en
   `design-notes.md`.
6. Simbología: en el MVP, la del servicio (renderer por valor único del
   MINVU). Mejora posterior: color propio por familia de zona (habitacional,
   mixta, equipamiento, productiva, área verde, riesgo) para que dos comunas
   se lean igual.

Criterio de aceptación: clic en un punto de la población La Frontera (Temuco)
→ «PRC de Temuco · ZHR5 · Zona La Frontera Base…» con usos y aviso.

### Fase 2 — Normas urbanísticas curadas · esfuerzo M (por comuna)

1. Archivo versionado por instrumento, `data/ipt-normas/<CUT>-prc.json`
   (Temuco `09101`, Valdivia `14101`):

   ```json
   {
     "instrumento": "PRC de Temuco",
     "cut": "09101",
     "ordenanza": { "url": "…", "diarioOficial": "AAAA-MM-DD", "modificaciones": [] },
     "verificado": "2026-12-…",
     "zonas": {
       "ZHR5": { "sdpmM2": 200, "densidadHabHa": null, "cos": null, "cc": null,
                 "alturaM": null, "agrupamiento": null, "articulo": "art. …" }
     }
   }
   ```

   Campos nulos = «no revisado», nunca cero. Cada valor con su artículo.
2. Unión por (`CUT`, zona normalizada: mayúsculas, sin espacios ni guiones,
   `ZR-5` = `ZR5`). Las 5 subcapas con `SDPM` nativo entran sin curar.
3. Test (Vitest) de cobertura: toda zona del JSON existe en el servicio y
   toda zona del servicio sin norma se informa como «norma no cargada», no
   se inventa.
4. En «¿Qué hay aquí?»: *«Subdivisión predial mínima 200 m² (Ordenanza PRC
   Temuco, art. …, verificado AAAA-MM-DD)»*.
5. Orden: **Temuco** (caso en estudio), **Valdivia** (zona de la tesis y de
   la nota de humedales urbanos), luego por demanda (analítica de clics en
   la capa por comuna).

### Fase 3 — Zonificación en la ficha del predio · esfuerzo M

Sección «Zonificación IPT» en `/api/analisis/predio`: % del predio por zona,
norma de cada una y **cabida teórica** (superficie en la zona ÷ subdivisión
mínima, redondeado hacia abajo, marcado como indicativo). También en el
anexo PDF y en la exportación.

Decisión de almacenamiento — recomiendo **(a)**:

- **(a) Consulta remota** al `FeatureServer/<n>/query` con el polígono del
  predio (`spatialRel=esriSpatialRelIntersects`, `outSR=4326`) y la
  intersección en el servidor. Cero bytes en Neon y siempre la versión
  vigente del MINVU. Riesgo: si el MINVU cae, la sección dice «servicio no
  disponible» (nunca confundirlo con nuestro 429).
- **(b) `capas.ipt_zonas` en PostGIS** con `npm run data:load:postgis`:
  ~132 mil polígonos sin simplificar pesan bastante más que las capas
  actuales y aún falta cerrar el ítem 0 del roadmap. Solo si (a) resulta
  lento o inestable, y empezando por las regiones con demanda.

### Fase 4 — Resto de los IPT y mantenimiento · esfuerzo M

- **PRI / PRM / PRDU** (`PRMS`, `PRMC`, `PREMVAL`, `PRI_*`): misma capa con
  un selector «Comunal / Intercomunal», más `PRI_Area_Rural` y
  `PRI_Extension_urbana`. Es la restricción clave en tasación periurbana.
- **Áreas de riesgo IPT** (`IPT_AREA_RIESGO`, ~27 mil polígonos): subcapa
  propia; refuerza la sección de riesgos del roadmap.
- **Vigilancia de cambios**: correr `build-ipt-indice.mjs` cada mes y
  comparar conteos y extents con la versión anterior; un cambio abre un aviso
  para revisar las normas curadas de esa comuna (una modificación del PRC
  puede dejar viejo el JSON).
- **Covariable CBR**: unir offline cada transacción a su zona PRC para el
  modelo hedónico. No cambia `MapPoint` ni `/api/points` (si algún día lo
  hace, aplicar la regla de `db/exportar-puntos.sql`).

## Riesgos y decisiones

- **Valor legal**: es una interpretación del MINVU y puede ir atrasada
  respecto de modificaciones recientes. El aviso y la fecha de verificación
  van siempre a la vista; el SIG orienta, el CIP certifica.
- **Disponibilidad del MINVU**: capa remota; si cae, mensaje de agencia caída,
  el resto del mapa sigue. La ficha no debe fallar entera por esta sección.
- **Licencia**: el servicio no declara una; se trata igual que el límite
  urbano. Confirmar antes de redistribuir datos derivados (Fase 2 publica
  normas transcritas de ordenanzas, que son norma pública).
- **Privacidad**: sin cambios; ninguna columna nueva de CBR.

## Pendiente

- [ ] **Normas de Valdivia** y demás comunas: no se encontró la ordenanza de
      Valdivia en una fuente oficial.
- [ ] Confirmar si hay modificaciones al PRC de Temuco posteriores al texto de
      noviembre de 2015 (la municipalidad tiene una modificación en trámite).
- [ ] Cotejo de la transcripción de Temuco por un segundo lector (perito).
- [ ] Fecha de corte y licencia de los servicios IPT del MINVU.
- [ ] Correr `npm run data:check:ipt` cada mes (no hay tarea programada).
- [ ] Zona PRC como covariable de las transacciones (trabajo offline de la tesis).
- [ ] Zonas no edificables que la fuente publica como líneas; `IPT_AREA_RIESGO`,
      `Patrimonio` y `Áreas_verdes_IPT` no se consultan; PRDU queda fuera
      (no zonifica suelo).
