import { parseDestinos } from '@/lib/destinos';
import type { MapPoint } from '@/lib/types';

/**
 * Los mismos filtros de `buildFilters` (`lib/filters.ts`), evaluados en el
 * navegador sobre los puntos de las teselas. La capa de teselas no pide nada al
 * servidor al filtrar: si esta función y el SQL difieren, el mapa y las
 * estadísticas mostrarían conjuntos distintos. Cada regla replica una
 * condición del SQL:
 *
 * - año y fechas sobre la fecha efectiva (escritura; si falta, inscripción);
 * - `monto` y `montoUf` por separado: una fila con solo una unidad nunca entra
 *   en el rango de la otra (en SQL, `NULL >= n` es falso);
 * - `predio` y `rol` como «contiene», sin distinguir mayúsculas (ILIKE).
 */
export type PuntoFiltrable = Pick<
  MapPoint,
  'comuna' | 'fechaEscritura' | 'fechaInscripcion' | 'monto' | 'montoUf' | 'superficie' | 'destino' | 'predio' | 'rol'
>;

const MAX_TEXT_FILTER = 100;

function num(sp: URLSearchParams, key: string): number | null {
  const v = sp.get(key);
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fecha(sp: URLSearchParams, key: string): string | null {
  const v = sp.get(key);
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  return f.getUTCFullYear() === y && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? v : null;
}

function texto(sp: URLSearchParams, key: string): string | null {
  const t = sp.get(key)?.trim().slice(0, MAX_TEXT_FILTER);
  return t ? t.toLowerCase() : null;
}

/** Predicado para un query de filtros (sin `?`). Sin filtros devuelve `null`: todo pasa. */
export function predicadoFiltros(qs: string): ((p: PuntoFiltrable) => boolean) | null {
  const sp = new URLSearchParams(qs);
  const conds: ((p: PuntoFiltrable) => boolean)[] = [];
  const efectiva = (p: PuntoFiltrable) => p.fechaEscritura ?? p.fechaInscripcion ?? null;
  const rango = (v: number | null | undefined, min: number | null, max: number | null) =>
    v != null && (min == null || v >= min) && (max == null || v <= max);

  const comuna = sp.get('comuna');
  if (comuna && comuna !== 'todas') conds.push((p) => p.comuna === comuna);

  const anioMin = num(sp, 'anio_min');
  const anioMax = num(sp, 'anio_max');
  if (anioMin != null || anioMax != null) {
    conds.push((p) => {
      const f = efectiva(p);
      return f != null && rango(Number(f.slice(0, 4)), anioMin, anioMax);
    });
  }
  const desde = fecha(sp, 'fecha_desde');
  if (desde) conds.push((p) => { const f = efectiva(p); return f != null && f >= desde; });
  const hasta = fecha(sp, 'fecha_hasta');
  if (hasta) conds.push((p) => { const f = efectiva(p); return f != null && f <= hasta; });

  const pares: [string, string, keyof PuntoFiltrable][] = [
    ['monto_min', 'monto_max', 'monto'],
    ['uf_min', 'uf_max', 'montoUf'],
    ['sup_min', 'sup_max', 'superficie'],
  ];
  for (const [kMin, kMax, campo] of pares) {
    const min = num(sp, kMin);
    const max = num(sp, kMax);
    if (min != null || max != null) conds.push((p) => rango(p[campo] as number | null, min, max));
  }

  const destinos = parseDestinos(sp.get('destinos'));
  if (destinos.length > 0) {
    const set = new Set(destinos);
    conds.push((p) => p.destino != null && set.has(p.destino));
  }

  const predio = texto(sp, 'predio');
  if (predio) conds.push((p) => (p.predio ?? '').toLowerCase().includes(predio));
  const rol = texto(sp, 'rol');
  if (rol) conds.push((p) => (p.rol ?? '').toLowerCase().includes(rol));

  if (conds.length === 0) return null;
  return (p) => conds.every((c) => c(p));
}
