import type { TilesManifest } from '@/lib/transacciones-manifest';

/**
 * Manifiesto de teselas según lo ve la pantalla de carga: `off` con el modo
 * clúster (`?teselas=0`), `pendiente` mientras se lee `tiles.json`, el
 * manifiesto, o `fallo` si no llegó o no es válido.
 */
export type ManifiestoCargador = 'off' | 'pendiente' | 'fallo' | TilesManifest;

/**
 * Total que cuenta la pantalla de carga. Con la capa de teselas el
 * mapa dibuja los puntos del `.pmtiles`, así que el total es el de
 * `tiles.json`, no el de `/api/dataset`. Mientras `tiles.json` no responde se
 * devuelve `null` (contador neutro): así el loader nunca pinta el total de
 * `/api/dataset` para luego saltar al de las teselas. Si `tiles.json` falla
 * tampoco hay total: el mapa no dibuja transacciones y la página lo avisa.
 */
export function totalCargador(manifiesto: ManifiestoCargador, datasetCount: number | null): number | null {
  if (manifiesto === 'off') return datasetCount;
  if (manifiesto === 'pendiente' || manifiesto === 'fallo') return null;
  return manifiesto.count;
}

/**
 * Las estadísticas salen de la base y el mapa del `.pmtiles`, que se publican
 * por separado: `true` si a la base le faltan más del 5 % de las ventas que
 * dibuja el mapa. El margen cubre las ventas sin fecha, que `facets.anios` no
 * cuenta. Sin manifiesto o sin facetas no se afirma nada.
 */
export function baseAtrasada(
  manifiesto: ManifiestoCargador,
  anios: Record<string, Record<string, number>> | undefined,
): boolean {
  if (typeof manifiesto !== 'object' || !anios) return false;
  const enBase = Object.values(anios).flatMap((c) => Object.values(c)).reduce((a, b) => a + b, 0);
  return enBase > 0 && enBase < manifiesto.count * 0.95;
}
