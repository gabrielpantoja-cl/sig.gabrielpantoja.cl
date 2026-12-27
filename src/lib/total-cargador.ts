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
