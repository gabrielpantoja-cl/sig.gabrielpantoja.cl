import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type L from 'leaflet';
import { predicadoFiltros } from '@/lib/filtros-cliente';
import { teselasPedidas } from '@/lib/transacciones-manifest';
import { fetchTilesManifest, TransaccionesLayer } from '@/lib/transacciones-tiles';

/**
 * Capa de transacciones desde PMTiles: modo por defecto desde G4. Se apaga con
 * `?teselas=0` o con `NEXT_PUBLIC_TRANSACCIONES_TESELAS=0` (ver `teselasPedidas`).
 *
 * - `estado`: `off` (modo anterior, cluster), `pendiente` (leyendo
 *   `tiles.json`), `activa` (la capa reemplaza al cluster) o `fallo` (sin
 *   manifiesto válido: vuelve el cluster).
 * - Los filtros se aplican en el navegador sobre la tesela, con un debounce de
 *   180 ms antes de redibujar: el canvas se repinta por CPU y un control de rango
 *   dispara muchos cambios seguidos.
 */
export type EstadoTeselas = 'off' | 'pendiente' | 'activa' | 'fallo';

const DEBOUNCE_FILTRO_MS = 180;

export function useTransaccionesTiles({
  mapRef,
  showPoints,
  filtrosQs,
}: {
  mapRef: MutableRefObject<L.Map | null>;
  showPoints: boolean;
  filtrosQs: string;
}): { estado: EstadoTeselas; count: number | null } {
  const [estado, setEstado] = useState<EstadoTeselas>(() => (teselasPedidas() ? 'pendiente' : 'off'));
  const [count, setCount] = useState<number | null>(null);
  const capaRef = useRef<TransaccionesLayer | null>(null);
  const qsRef = useRef(filtrosQs);
  useEffect(() => {
    qsRef.current = filtrosQs;
  }, [filtrosQs]);

  // Manifiesto y capa: una vez por montaje.
  useEffect(() => {
    if (estado !== 'pendiente') return;
    const ctrl = new AbortController();
    fetchTilesManifest(ctrl.signal).then((m) => {
      if (ctrl.signal.aborted) return;
      if (!m) return setEstado('fallo');
      const capa = new TransaccionesLayer(m, { pane: 'overlayPane', zIndex: 450 });
      capa.setFiltro(predicadoFiltros(qsRef.current));
      capaRef.current = capa;
      setCount(m.count);
      setEstado('activa');
    });
    return () => ctrl.abort();
  }, [estado]);

  // Visibilidad.
  useEffect(() => {
    const map = mapRef.current;
    const capa = capaRef.current;
    if (!map || !capa || estado !== 'activa') return;
    if (showPoints && !map.hasLayer(capa)) capa.addTo(map);
    else if (!showPoints && map.hasLayer(capa)) map.removeLayer(capa);
  }, [mapRef, showPoints, estado]);

  // Filtros, con debounce.
  useEffect(() => {
    const capa = capaRef.current;
    if (!capa || estado !== 'activa') return;
    const t = window.setTimeout(() => capa.setFiltro(predicadoFiltros(filtrosQs)), DEBOUNCE_FILTRO_MS);
    return () => window.clearTimeout(t);
  }, [filtrosQs, estado]);

  // Al desmontar, fuera del mapa.
  useEffect(
    () => () => {
      const map = mapRef.current;
      const capa = capaRef.current;
      if (map && capa && map.hasLayer(capa)) map.removeLayer(capa);
    },
    [mapRef],
  );

  return { estado, count };
}
