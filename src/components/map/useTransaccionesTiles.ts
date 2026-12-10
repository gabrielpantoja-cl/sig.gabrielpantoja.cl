import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type L from 'leaflet';
import { predicadoFiltros } from '@/lib/filtros-cliente';
import { fetchTilesManifest, TransaccionesLayer } from '@/lib/transacciones-tiles';

/**
 * Capa de transacciones desde PMTiles (vista previa: se activa con `?teselas=1`
 * o con `NEXT_PUBLIC_TRANSACCIONES_TESELAS=1`).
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

const CLAVE_SESION = 'sig:teselas';

/**
 * El permalink reescribe la URL al cargar y borra `?teselas=1` antes de que el
 * mapa vuelva a montarse: el pedido queda guardado en la sesión de la pestaña.
 * `?teselas=0` lo apaga.
 */
function teselasPedidas(): boolean {
  if (process.env.NEXT_PUBLIC_TRANSACCIONES_TESELAS === '1') return true;
  if (typeof window === 'undefined') return false;
  const v = new URLSearchParams(window.location.search).get('teselas');
  try {
    if (v === '1') window.sessionStorage.setItem(CLAVE_SESION, '1');
    if (v === '0') window.sessionStorage.removeItem(CLAVE_SESION);
    return window.sessionStorage.getItem(CLAVE_SESION) === '1';
  } catch {
    return v === '1';
  }
}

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
