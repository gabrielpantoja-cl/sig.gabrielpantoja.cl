# Etiquetas de los Placemark KML (planificado 2026-11-30)

> Plan en curso, extraído del roadmap el 2026-12-04. Al terminar se resume en [design-notes](../design-notes.md) y se borra.

un KML de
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
