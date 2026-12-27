import 'server-only';
import { parseTilesManifest, TILES_URL, type TilesManifest } from '@/lib/transacciones-manifest';

const PLAZO_MS = 5_000;

/**
 * `tiles.json` leído desde el servidor (`/api/dataset`; `/estado` lo lee en el navegador). `null` si
 * no llega o no es válido, siempre con el motivo en el registro: una lectura
 * que fallaba callada dejó a `/estado` sin total y nadie supo por qué.
 */
export async function leerManifiestoServidor(revalidate: number): Promise<TilesManifest | null> {
  try {
    const res = await fetch(TILES_URL, { next: { revalidate }, signal: AbortSignal.timeout(PLAZO_MS) });
    if (!res.ok) {
      const h = (k: string) => res.headers.get(k) ?? '-';
      console.error(`[teselas] tiles.json respondió ${res.status} server=${h('server')} cf-mitigated=${h('cf-mitigated')}`);
      return null;
    }
    const m = parseTilesManifest(await res.json());
    if (!m) console.error('[teselas] tiles.json no cumple el contrato');
    return m;
  } catch (error) {
    console.error('[teselas] tiles.json no se pudo leer:', error);
    return null;
  }
}
