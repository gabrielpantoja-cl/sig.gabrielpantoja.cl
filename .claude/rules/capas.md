---
paths:
  - "src/components/MapView.tsx"
  - "src/components/LayersControl.tsx"
  - "src/components/LayerSidebar.tsx"
  - "src/components/BasemapSwitcher.tsx"
  - "src/components/map/**"
  - "src/hooks/**"
  - "src/app/page.tsx"
  - "src/lib/*-proxy.ts"
  - "src/lib/{bioclima,ndvi*,relieve*,remote-raster,heat-surface,hexbins,basemap*,tile-*,permalink,layer-*,map-popups,consulta-punto}.ts"
  - "src/lib/{lineas-transmision,red-ferroviaria,red-vial,red-drenaje,catastro-fruticola,protected-areas,urban-limit,comunas,suelos,vegetacional,humedales}.ts"
  - "src/lib/{ipt,ipt-*}.ts"
  - "src/lib/ipt-normas/**"
  - "src/lib/*-ramp.json"
  - "scripts/build-*.mjs"
  - "public/data/**"
---

# Capas del mapa: invariantes fáciles de romper

Antes de tocar una capa o una función del mapa, lee su sección en
[`docs/design-notes.md`](../../docs/design-notes.md); para una capa nueva,
[`docs/arquitectura-capas.md`](../../docs/arquitectura-capas.md) (o `/nueva-capa`).

- Never use tiled WMS for the ArcGIS layers (~40 simultaneous GetMap collapse the state servers): one PNG per viewport.
- Raster overlays must be produced linear in EPSG:3857, never in degrees (bioclima once landed 287 km off).
- A 429 is OUR rate limit (60 req/min/IP, `enforce()`), never reported as the agency being down.
- Shared ramps (`bioclima-ramp.json`, `ndvi-ramp.json`, `rampPosition`) are read by both painter and legend — never duplicate them.
- The heat map always filters by a single `destino` and interpolates cell MEDIANS; the hex grid is never drawn.
- Urban norms in `src/lib/ipt-normas/` are transcribed from the ordinance with page and review date; never infer or fill a value. Every zoning output carries the «no reemplaza el CIP» notice.
- Transmission lines and the BCN railway are referential axes: never derive servidumbres or the faja vía with buffers; the railway's `Activ_2016` is the 2016 status, never the current one. Catastro frutícola `vintage` is the survey year, never the planting year. Relieve is a DSM and its Copernicus licence notice is mandatory.
- Do NOT add CARTO or Stadia basemaps (they require API keys). The basemap preference is read via `useSyncExternalStore`, not `useState` + `useEffect`.
- Point query: ONE click handler, `usePointQuery.ts`, for every queryable layer. Do NOT add per-layer click popups to polygon or remote layers; add a section there.
- A new layer must be added to `layerFlags` in `page.tsx` (and `src/lib/permalink.ts`) or it fails to compile. The permalink uses `replaceState`, never `pushState`.
- The CBR data routes are keyed by the dataset token: `useCbrData` resolves `/api/dataset` FIRST and attaches `?ds=<token>` to points, stats, facets and hexbins. The param is `ds`, never `v` (`v` is the permalink viewport).
