import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type L from 'leaflet';
import type { ManifiestoCargador } from '@/lib/total-cargador';
import { TransaccionesLayer } from '@/lib/transacciones-tiles';

/**
 * Capa de transacciones desde PMTiles: modo por defecto desde G4. Se apaga con
 * `?teselas=0` o con `NEXT_PUBLIC_TRANSACCIONES_TESELAS=0` (ver `teselasPedidas`).
 *
 * - `manifiesto`: lo lee la página (una sola lectura de `tiles.json`) y de él
 *   sale el estado: `off` (modo anterior, cluster), `pendiente`, `activa` (la
 *   capa reemplaza al cluster) o `fallo` (sin manifiesto: no hay puntos que
 *   dibujar y la página lo avisa).
 * - Los filtros se aplican en el navegador sobre la tesela, con un debounce de
 *   180 ms antes de redibujar: el canvas se repinta por CPU y un control de rango
 *   dispara muchos cambios seguidos.
 * - `aviso`: texto discreto cuando bajo z12 hay filtros que solo se aplican
 *   exactos desde z12 (monto, superficie…), o `null`.
 */
export type EstadoTeselas = 'off' | 'pendiente' | 'activa' | 'fallo';

const DEBOUNCE_FILTRO_MS = 180;

export function useTransaccionesTiles({
  manifiesto,
  mapRef,
  capaRef,
  showPoints,
  filtrosQs,
  reorderOverlays,
}: {
  manifiesto: ManifiestoCargador;
  mapRef: MutableRefObject<L.Map | null>;
  /** Lo lee `reorderOverlays` para dejar la capa al frente. */
  capaRef: MutableRefObject<TransaccionesLayer | null>;
  showPoints: boolean;
  filtrosQs: string;
  reorderOverlays: () => void;
}): { estado: EstadoTeselas; aviso: string | null } {
  const estado: EstadoTeselas = typeof manifiesto === 'object' ? 'activa' : manifiesto;
  const [aviso, setAviso] = useState<string | null>(null);
  const qsRef = useRef(filtrosQs);
  useEffect(() => {
    qsRef.current = filtrosQs;
  }, [filtrosQs]);

  // Capa: una por manifiesto. Va antes que los efectos que la usan.
  useEffect(() => {
    if (typeof manifiesto !== 'object') return;
    const capa = new TransaccionesLayer(manifiesto);
    capa.setFiltro(qsRef.current);
    capa.onAviso = setAviso;
    capaRef.current = capa;
    const map = mapRef.current;
    return () => {
      if (map?.hasLayer(capa)) map.removeLayer(capa);
      if (capaRef.current === capa) capaRef.current = null;
    };
  }, [manifiesto, mapRef, capaRef]);

  // Visibilidad.
  useEffect(() => {
    const map = mapRef.current;
    const capa = capaRef.current;
    if (!map || !capa || estado !== 'activa') return;
    if (showPoints && !map.hasLayer(capa)) {
      capa.addTo(map);
      reorderOverlays();
    } else if (!showPoints && map.hasLayer(capa)) map.removeLayer(capa);
  }, [mapRef, capaRef, showPoints, manifiesto, estado, reorderOverlays]);

  // Filtros, con debounce.
  useEffect(() => {
    const capa = capaRef.current;
    if (!capa || estado !== 'activa') return;
    const t = window.setTimeout(() => capa.setFiltro(filtrosQs), DEBOUNCE_FILTRO_MS);
    return () => window.clearTimeout(t);
  }, [capaRef, filtrosQs, estado]);

  return { estado, aviso: showPoints ? aviso : null };
}
