import { useEffect, type RefObject } from 'react';
import L from 'leaflet';
import type { KmlLayer } from '@/lib/kml';
import {
  candidatosEtiqueta,
  etiquetaFont,
  etiquetasVisibles,
  textosAmbiguos,
  type CandidatoEtiqueta,
} from '@/lib/kml-etiquetas';
import type { EtiquetasExport } from '@/lib/map-export';
import { ETIQUETA_PX, type SimboloKml, type TamanoEtiqueta } from '@/lib/preferencias-mapa';
import type { TextoEtiqueta } from '@/lib/kml-etiquetas';
import { PIN_ALTO } from '@/components/map/pin-canvas';

const PANE = 'kmlEtiquetas';

/** Desde el punto hasta el borde izquierdo (o el centro) del texto, en px. */
function desfase(c: CandidatoEtiqueta, simbolo: SimboloKml): { dx: number; dy: number; centrada: boolean } {
  if (c.tipo === 'poligono' || simbolo === 'ninguno') return { dx: 0, dy: 0, centrada: true };
  return simbolo === 'pin'
    ? { dx: 11, dy: -(PIN_ALTO - 8), centrada: false }
    : { dx: 10, dy: 0, centrada: false };
}

/** Puntos de una capa KML, también los que van dentro de grupos (MultiPoint). */
function cadaPunto(grupo: L.LayerGroup, fn: (m: L.CircleMarker) => void): void {
  grupo.eachLayer((l) => {
    if (l instanceof L.CircleMarker) fn(l);
    else if (l instanceof L.LayerGroup) cadaPunto(l, fn);
  });
}

/**
 * Nombre de cada pin (o polígono sin pin) escrito sobre el mapa, como en Google
 * Earth. Se recalcula al terminar cada paneo o zoom: solo lo que está a la
 * vista y sin pisarse. Los tooltips son DOM y no salen en la captura del PNG,
 * así que lo dibujado se publica en `visiblesRef` para que `drawKmlLabels` lo
 * repita en el canvas.
 *
 * Llamarlo DESPUÉS del efecto que construye las capas KML: con el símbolo
 * «ninguno» ajusta los puntos ya creados.
 */
export function useKmlEtiquetas({
  mapRef,
  kmlRef,
  visiblesRef,
  kmlLayers,
  texto,
  tamano,
  todas,
  simbolo,
}: {
  mapRef: RefObject<L.Map | null>;
  kmlRef: RefObject<Map<string, L.GeoJSON>>;
  visiblesRef: RefObject<EtiquetasExport>;
  kmlLayers: KmlLayer[];
  texto: TextoEtiqueta;
  tamano: TamanoEtiqueta;
  todas: boolean;
  simbolo: SimboloKml;
}): void {
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      // Sobre los marcadores (600), bajo tooltips (650) y popups (700).
      pane.style.zIndex = '640';
      pane.style.pointerEvents = 'none';
    }

    const px = ETIQUETA_PX[tamano];
    const alto = Math.round(px * 1.2);
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) ctx.font = etiquetaFont(px);

    const visiblesKml = kmlLayers.filter((k) => k.visible);
    const rotuladas = visiblesKml.filter((k) => k.etiquetas);
    const ambiguos = textosAmbiguos(rotuladas.map((k) => k.geojson), texto);
    const candidatos = rotuladas
      .flatMap((k) =>
        candidatosEtiqueta(k.geojson, texto, ambiguos).map((c) => ({
          ...c,
          capa: k.id,
          ancho: Math.ceil(ctx?.measureText(c.texto).width ?? c.texto.length * px * 0.6) + 4,
          ...desfase(c, simbolo),
        })),
      )
      // Entre capas también mandan los pines sobre los polígonos.
      .sort((a, b) => Number(a.tipo === 'poligono') - Number(b.tipo === 'poligono'));

    const grupo = L.layerGroup().addTo(map);

    const dibujar = () => {
      const { x: anchoMapa, y: altoMapa } = map.getSize();
      const enVista = candidatos.flatMap((c) => {
        const p = map.latLngToContainerPoint([c.lat, c.lng]);
        const x = p.x + c.dx - (c.centrada ? c.ancho / 2 : 0);
        const y = p.y + c.dy - alto / 2;
        const fuera = x > anchoMapa || y > altoMapa || x + c.ancho < 0 || y + alto < 0;
        return fuera ? [] : [{ c, caja: { x, y, ancho: c.ancho, alto } }];
      });
      const elegidas = etiquetasVisibles(enVista.map((e) => e.caja), { todas }).map((i) => enVista[i].c);

      grupo.clearLayers();
      for (const c of elegidas) {
        // Nodo de texto: el nombre viene del archivo y nunca se lee como HTML.
        const nodo = document.createElement('span');
        nodo.textContent = c.texto;
        nodo.style.fontSize = `${px}px`;
        L.tooltip({
          permanent: true,
          interactive: false,
          pane: PANE,
          className: 'sig-kml-etiqueta',
          direction: c.centrada ? 'center' : 'right',
          offset: [c.dx, c.dy],
          opacity: 1,
        })
          .setLatLng([c.lat, c.lng])
          .setContent(nodo)
          .addTo(grupo);
      }
      visiblesRef.current = {
        etiquetas: elegidas.map(({ lat, lng, texto: t, dx, dy, centrada }) => ({
          lat, lng, texto: t, dx, dy, centrada, px,
        })),
        enVista: enVista.length,
      };

      if (simbolo !== 'ninguno') return;
      // «Solo etiqueta»: el círculo vuelve donde la etiqueta no se ve, para que
      // un punto nunca desaparezca. Sin relleno ni borde sigue siendo clicable.
      const rotulados = new Set(elegidas.map((c) => `${c.capa}|${c.lat}|${c.lng}`));
      for (const k of visiblesKml) {
        const capa = kmlRef.current.get(k.id);
        if (!capa) continue;
        cadaPunto(capa, (m) => {
          const { lat, lng } = m.getLatLng();
          const mostrar = !rotulados.has(`${k.id}|${lat}|${lng}`);
          if (m.options.fill !== mostrar) m.setStyle({ fill: mostrar, stroke: mostrar });
        });
      }
    };

    dibujar();
    // `moveend` cubre también el zoom; `resize`, el panel de capas al abrirse.
    map.on('moveend resize', dibujar);
    return () => {
      map.off('moveend resize', dibujar);
      grupo.remove();
      visiblesRef.current = { etiquetas: [], enVista: 0 };
    };
  }, [mapRef, kmlRef, visiblesRef, kmlLayers, texto, tamano, todas, simbolo]);
}
