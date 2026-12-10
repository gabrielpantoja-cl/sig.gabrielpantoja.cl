import type { TilesManifest } from '@/lib/transacciones-manifest';

/**
 * Manifiesto de teselas según lo ve la pantalla de carga: `off` sin la vista
 * previa `?teselas=1`, `pendiente` mientras se lee `tiles.json`, el
 * manifiesto, o `fallo` si no llegó o no es válido.
 */
export type ManifiestoCargador = 'off' | 'pendiente' | 'fallo' | TilesManifest;

/**
 * Total que cuenta la pantalla de carga. Con la vista previa de teselas el
 * mapa dibuja los puntos del `.pmtiles`, así que el total es el de
 * `tiles.json`, no el de `/api/dataset`. Mientras `tiles.json` no responde se
 * devuelve `null` (contador neutro): así el loader nunca pinta el total de
 * `/api/dataset` para luego saltar al de las teselas. Si `tiles.json` falla,
 * el mapa vuelve al cluster y el total vuelve a ser el de `/api/dataset`.
 */
export function totalCargador(manifiesto: ManifiestoCargador, datasetCount: number | null): number | null {
  if (manifiesto === 'off' || manifiesto === 'fallo') return datasetCount;
  if (manifiesto === 'pendiente') return null;
  return manifiesto.count;
}
