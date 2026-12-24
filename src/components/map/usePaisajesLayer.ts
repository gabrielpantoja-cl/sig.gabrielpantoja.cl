'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';
import L from 'leaflet';
import { PAISAJES, centro, type Paisaje, type PaisajeNieve } from '@/lib/paisajes';

const icono = (p: Paisaje) =>
  L.divIcon({
    className: 'paisaje-marcador',
    // Rutas propias y constantes, sin datos de usuario.
    html: `<img src="${p.miniatura}" alt="" width="44" height="44"><span aria-hidden="true"></span>`,
    iconSize: [48, 48],
    iconAnchor: [24, 24],
    popupAnchor: [0, -22],
  });

export interface PaisajePopupAbierto {
  paisaje: Paisaje;
  /** Nodo del popup de Leaflet donde React monta el contenido. */
  nodo: HTMLElement;
  /** Recalcula tamaño y encuadre del popup tras montarlo. */
  ajustar: () => void;
}

/**
 * «Paisajes en el tiempo»: un marcador por caso. El contenido del popup y el
 * reproductor son React (los monta MapView); este hook solo lleva lo que es de
 * Leaflet. Mientras un caso se reproduce, su marcador se esconde para no tapar
 * el video.
 */
export function usePaisajesLayer({ mapRef, show }: { mapRef: RefObject<L.Map | null>; show: boolean }): {
  popup: PaisajePopupAbierto | null;
  activo: PaisajeNieve | null;
  reproducir: (p: Paisaje) => void;
  cerrar: () => void;
} {
  const [popup, setPopup] = useState<PaisajePopupAbierto | null>(null);
  const [activo, setActivo] = useState<PaisajeNieve | null>(null);

  useEffect(() => {
    if (!show) return;
    return () => setActivo(null);
  }, [show]);

  useEffect(() => {
    const map = mapRef.current;
    if (!show || !map) return;
    const grupo = L.layerGroup();
    for (const paisaje of PAISAJES) {
      if (paisaje === activo) continue;
      const [lon, lat] = centro(paisaje);
      const nodo = document.createElement('div');
      const marcador = L.marker([lat, lon], {
        icon: icono(paisaje),
        title: `${paisaje.titulo} ${paisaje.lugar}`,
        zIndexOffset: 1000,
        riseOnHover: true,
      });
      // El margen superior deja el popup bajo la barra de búsqueda.
      marcador.bindPopup(nodo, { minWidth: 260, maxWidth: 260, autoPanPaddingTopLeft: [20, 90] });
      marcador.on('popupopen', () =>
        setPopup({ paisaje, nodo, ajustar: () => marcador.getPopup()?.update() }));
      marcador.on('popupclose', () => setPopup((p) => (p?.nodo === nodo ? null : p)));
      grupo.addLayer(marcador);
    }
    grupo.addTo(map);
    return () => {
      grupo.remove();
      setPopup(null);
    };
  }, [show, activo, mapRef]);

  const reproducir = useCallback((p: Paisaje) => {
    if (p.tipo !== 'nieve') return;
    mapRef.current?.closePopup();
    setActivo(p);
  }, [mapRef]);
  const cerrar = useCallback(() => setActivo(null), []);

  return { popup, activo: show ? activo : null, reproducir, cerrar };
}
