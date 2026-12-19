---
name: nueva-capa
description: Receta paso a paso para agregar una capa temática nueva al SIG (fuente oficial, ETL scripts/build-*.mjs, src/lib/<capa>.ts, MapView, LayersControl/catálogo, consulta de punto, permalink, export PNG, docs y CHANGELOG). Usar cuando el usuario pide agregar, incorporar o publicar una capa nueva en el mapa.
argument-hint: "<nombre-de-la-capa> [url o organismo fuente]"
license: MIT
compatibility: claude-code, opencode
metadata:
  category: workflow
  data-tier: B
---

# Nueva capa: $ARGUMENTS

La receta canónica es [`docs/arquitectura-capas.md`](../../../docs/arquitectura-capas.md)
§ «Checklist de nueva capa» y § «Reglas de datos que ninguna capa puede romper».
**Léela entera antes de empezar**; esta skill no la repite: la ordena como plan de
trabajo y agrega los puntos de integración que más se olvidan.

## Fase 1 — Investigar (sin escribir código)

1. Lee la entrada de la fuente en `docs/fuentes-gis-chile.md` y, si existe, su
   carpeta en `docs/investigacion/`.
2. Verifica en vivo (WebFetch): organismo productor (no un espejo), número de
   features, campos, CRS, límite por consulta, licencia y forma de citar.
3. Decide la familia: **estática** (`public/data/` + `useStaticGeoJsonLayer`) o
   **remota por viewport** (`useViewportRaster`, nunca WMS en teselas).
4. Presenta al usuario: fuente, licencia, familia, peso estimado, color propuesto
   (sin colisionar con los existentes) y si la capa es referencial. Espera su OK.

## Fase 2 — Implementar (checklist del doc, pasos 2–6)

Crea una tarea por paso. Antes de tocar `MapView.tsx` o los hooks del mapa, la
skill `leaflet-canvas-sync`; antes de un ETL, `spatial-data-parsing`.

Puntos de integración que el doc menciona de pasada y suelen quedar fuera:

- [ ] `package.json`: `data:build:<capa>` **y** en la cadena `data:build`; en
      `AGENTS.md` § Commands, la lista de capas.
- [ ] `src/lib/layer-catalog.ts`: entrada de la capa en su tema (lo lee
      `LayersControl.tsx`; hay test).
- [ ] `reorderOverlays()` en `MapView.tsx`: posición en el apilado.
- [ ] Polígonos o capa remota → sección en `src/components/map/usePointQuery.ts`
      (no popup propio). Líneas o puntos → `bindPopup` con `src/lib/map-popups.ts`
      (`esc()`, `safeHref()`), cerrando con la fuente.
- [ ] `layerFlags` en `src/app/page.tsx` + `src/lib/permalink.ts` (compila solo
      si está), y su test.
- [ ] Export PNG: la capa se ve en el PNG y su atribución/licencia sale en el
      cajetín (`src/lib/export-metadata.ts`, skill `map-export`).
- [ ] Estado de la capa (`src/lib/layer-status.ts`) si es remota y puede fallar.
- [ ] Tests junto al módulo (`src/lib/<capa>.test.ts`) para lo que no sea trivial.

## Fase 3 — Verificar y documentar (paso 7 del doc)

1. `npm run data:build:<capa>` (pide permiso: está en `ask`), revisa conteo y peso.
2. `npm run lint`, `npm run typecheck`, `npm test`.
3. Delega al subagente `revisor-etl` (script y datos) y a `revisor-gis` (mapa,
   consulta de punto, export) en paralelo; corrige lo que reporten.
4. Prueba en `localhost:3000` (o pide al usuario que lo haga): la capa junto a las
   demás, clic, orden de apilado, modo claro y oscuro, enlace compartido, PNG.
5. Docs: tabla de `docs/arquitectura-capas.md`, `docs/design-notes.md` (archivos
   clave + decisión), `CHANGELOG.md` § «No publicado» › «Añadido» (en el estilo
   existente: qué es, fuente y edición, si es referencial, dónde aparece).
6. Commit `feat(map): capa <Nombre> (<Organismo>)…` — sin release: eso es `/release menor`.
