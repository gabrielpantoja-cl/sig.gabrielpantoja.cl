'use client';

import { useEffect, useState } from 'react';
import { fetchFullExport, PUNTOS_URL, type FullExport } from '@/lib/points-snapshot';

/**
 * Descargas completas publicadas junto al archivo de puntos (CSV y GeoJSON
 * del conjunto entero, ver `lib/points-snapshot.ts`). `/api/export` corta en
 * 120.000 filas y el conjunto completo las supera: sin filtros, el botón de
 * exportar usa estos archivos. `null` mientras carga, si no hay
 * `NEXT_PUBLIC_PUNTOS_URL` o si el manifiesto no las nombra. Con `activo` en
 * `false` (descargas en pausa) no pide el manifiesto.
 */
export function useFullExport(activo = true): FullExport | null {
  const [full, setFull] = useState<FullExport | null>(null);
  useEffect(() => {
    if (!activo || !PUNTOS_URL) return;
    const ctrl = new AbortController();
    fetchFullExport(PUNTOS_URL, ctrl.signal).then((r) => {
      if (!ctrl.signal.aborted) setFull(r);
    });
    return () => ctrl.abort();
  }, [activo]);
  return full;
}
