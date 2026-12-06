import { fetchWithStallRetry } from '@/lib/fetch-stall';
import type { MapPoint } from '@/lib/types';

/**
 * Archivo estático con el conjunto completo de /api/points (sin filtros).
 *
 * Es la fuente PRINCIPAL de la carga sin filtros: la ruta `/api/points` queda
 * como respaldo si el archivo falla. Así la carga que más pesa (~61 MB sin
 * comprimir en nov-2026) no gasta la cuota de transferencia de ninguna base;
 * el almacenamiento que lo sirve no cobra salida de datos.
 *
 * Lo publica `scripts/publicar-puntos.sh` una vez al día, después de restaurar
 * la copia del respaldo, con `db/exportar-puntos.sql`: mismas columnas que
 * /api/points, ni una más. Objetos:
 *   - `points-<token>.json.gz`: inmutable; el nombre lleva la huella del
 *     conjunto (`datasetToken`), así nunca se mezclan versiones.
 *   - `referenciales-<token>.{csv,geojson}.gz`: la descarga completa, igual a
 *     /api/export pero sin su tope de 120.000 filas (opcionales: el manifiesto
 *     solo los nombra si se publicaron).
 *   - `manifest.json`: caché corta; dice cuáles son los vigentes.
 *
 * `NEXT_PUBLIC_PUNTOS_URL` es la URL pública de esa carpeta (no es una
 * credencial). Sin ella el mapa usa /api/points, como antes.
 */

export const PUNTOS_URL: string | null =
  process.env.NEXT_PUBLIC_PUNTOS_URL?.trim().replace(/\/+$/, '') || null;

export interface PointsManifest {
  version: 1;
  token: string;
  count: number;
  file: string;
  /** Tamaño sin comprimir, para la barra de avance. */
  bytes: number;
  generatedAt: string;
  /** Descarga completa en CSV (`referenciales-<token>.csv.gz`), si se publicó. */
  csv?: string;
  /** Descarga completa en GeoJSON (`referenciales-<token>.geojson.gz`), si se publicó. */
  geojson?: string;
}

const ARCHIVO = /^points-(\d+\.\d+)\.json\.gz$/;

/** Nombre de una descarga completa: mismo token que el manifiesto, nada más. */
function descarga(raw: unknown, token: string, ext: 'csv' | 'geojson'): string | undefined {
  return typeof raw === 'string' && raw === `referenciales-${token}.${ext}.gz` ? raw : undefined;
}

/** Valida la forma; `null` si algo no calza (el llamador cae a la API). */
export function parseManifest(raw: unknown): PointsManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (m.version !== 1) return null;
  if (typeof m.token !== 'string' || typeof m.file !== 'string') return null;
  const match = ARCHIVO.exec(m.file);
  // El nombre no puede apuntar fuera de la carpeta y debe llevar el mismo token.
  if (!match || match[1] !== m.token) return null;
  if (typeof m.count !== 'number' || !Number.isInteger(m.count) || m.count <= 0) return null;
  const bytes = typeof m.bytes === 'number' && m.bytes > 0 ? m.bytes : 0;
  const manifest: PointsManifest = {
    version: 1,
    token: m.token,
    count: m.count,
    file: m.file,
    bytes,
    generatedAt: typeof m.generatedAt === 'string' ? m.generatedAt : '',
  };
  // Un nombre de descarga que no calza se ignora, no invalida el mapa.
  const csv = descarga(m.csv, m.token, 'csv');
  const geojson = descarga(m.geojson, m.token, 'geojson');
  if (csv) manifest.csv = csv;
  if (geojson) manifest.geojson = geojson;
  return manifest;
}

/** Descargas completas publicadas, como URL; `null` en el formato que falte. */
export interface FullExport {
  csv: string | null;
  geojson: string | null;
  /** Conteo y fecha del conjunto publicado, para el texto de la interfaz. */
  count: number;
  generatedAt: string;
}

/**
 * Lee el manifiesto y devuelve las descargas completas, o `null` si no hay
 * archivo publicado, el manifiesto falla o no nombra ninguna descarga: quien
 * llama sigue con /api/export (que corta en 120.000 filas).
 */
export async function fetchFullExport(base: string, signal?: AbortSignal): Promise<FullExport | null> {
  try {
    const res = await fetch(`${base}/manifest.json`, { signal });
    if (!res.ok) return null;
    const manifest = parseManifest(await res.json());
    if (!manifest || (!manifest.csv && !manifest.geojson)) return null;
    return {
      csv: manifest.csv ? `${base}/${manifest.csv}` : null,
      geojson: manifest.geojson ? `${base}/${manifest.geojson}` : null,
      count: manifest.count,
      generatedAt: manifest.generatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Descarga el conjunto desde el archivo publicado. Lanza si el manifiesto o el
 * archivo fallan o no calzan: quien llama decide caer a /api/points.
 */
export async function fetchSnapshotPoints(
  base: string,
  signal: AbortSignal,
  onProgress: (frac: number) => void,
): Promise<{ points: MapPoint[]; manifest: PointsManifest; json: Uint8Array }> {
  const rawManifest = await fetchWithStallRetry(`${base}/manifest.json`, {
    signal,
    stallMs: 8_000,
    attempts: 2,
  });
  const manifest = parseManifest(JSON.parse(new TextDecoder().decode(rawManifest)));
  if (!manifest) throw new Error('manifest.json inválido');

  const buf = await fetchWithStallRetry(`${base}/${manifest.file}`, {
    signal,
    onProgress,
    totalBytes: manifest.bytes,
  });
  const points = JSON.parse(new TextDecoder().decode(buf)) as unknown;
  if (!Array.isArray(points) || points.length !== manifest.count) {
    throw new Error('el archivo de puntos no calza con su manifiesto');
  }
  // `json` son los bytes ya descargados: la caché persistente los guarda tal
  // cual, sin volver a serializar (`lib/cbr-cache.ts`).
  return { points: points as MapPoint[], manifest, json: buf };
}
