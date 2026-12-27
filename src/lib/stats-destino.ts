import { DESTINO_SII_NAMES } from '@/lib/hexbins';
import type { StatsDestino } from '@/lib/types';
import { withDataset } from '@/lib/dataset';

/**
 * Mínimo de ventas para mostrar una mediana. Con 10, su intervalo de confianza
 * del 95 % (estadísticos de orden) va de la 2.ª a la 9.ª venta: ya es ancho.
 * Con menos abarca casi todo el rango y la cifra no dice nada del grupo.
 */
export const MIN_VENTAS_MEDIANA = 10;

/** Destinos que se listan antes de «Ver todos». */
export const DESTINOS_VISIBLES = 5;

export function nombreGrupo(g: Pick<StatsDestino, 'destino' | 'en_edificio'>): string {
  if (g.destino === null) return g.en_edificio ? 'Sin destino, en edificio' : 'Sin destino informado';
  const nombre = DESTINO_SII_NAMES[g.destino] ?? `Destino ${g.destino}`;
  return g.en_edificio ? `${nombre} en edificio` : nombre;
}

/** URL del desglose para los filtros y la versión de datos en pantalla. */
export function urlStatsDestinos(qs: string, token: string | null): string {
  const q = withDataset(qs, token);
  return `/api/stats/destinos${q ? `?${q}` : ''}`;
}

export interface FilaDestino {
  clave: string;
  nombre: string;
  n: number;
  /** `null` = menos de `MIN_VENTAS_MEDIANA` ventas con monto en esa unidad. */
  mediana: number | null;
  /** `null` = pocas ventas con monto y superficie. */
  porM2: number | null;
  baseM2: StatsDestino['base_m2'];
}

export function filasDestino(grupos: readonly StatsDestino[], unidad: 'uf' | 'clp'): FilaDestino[] {
  const uf = unidad === 'uf';
  const conMinimo = (n: number, v: number | null) => (n >= MIN_VENTAS_MEDIANA ? v : null);
  return grupos.map((g) => ({
    clave: `${g.destino ?? '-'}${g.en_edificio ? 'e' : ''}`,
    nombre: nombreGrupo(g),
    n: uf ? g.n_uf : g.n_monto,
    mediana: conMinimo(uf ? g.n_uf : g.n_monto, uf ? g.mediana_uf : g.mediana),
    porM2: conMinimo(uf ? g.n_uf_m2 : g.n_precio_m2, uf ? g.uf_m2_mediana : g.precio_m2_mediana),
    baseM2: g.base_m2,
  }));
}
