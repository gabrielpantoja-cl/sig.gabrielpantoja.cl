import type { DatasetVersion } from '@/lib/dataset';
import type { Facets, MapPoint, Stats } from '@/lib/types';

/**
 * Caché de los datos de compraventas en el navegador, en dos niveles, ambos
 * atados al token de `/api/dataset` (la huella de la publicación diaria).
 *
 * 1. **RAM** (este módulo): sobrevive al desmontaje de la página. Ir de `/` a
 *    `/terminos`, `/privacidad` o `/estado` y volver es una navegación de
 *    cliente; con esto el mapa se rehidrata al instante, sin pantalla de carga.
 *    Guarda UNA entrada (la última) para no retener varios conjuntos.
 * 2. **IndexedDB**: solo el conjunto SIN filtros (el pesado, ~215.000 puntos).
 *    Sobrevive a una recarga (F5) y a otra pestaña. Se guarda el JSON tal
 *    cual, comprimido con gzip si el navegador tiene `CompressionStream`, y
 *    al guardar un token se borran los de publicaciones anteriores. Nunca
 *    `localStorage`/`sessionStorage`: la cuota (5–10 MB) no alcanza.
 *
 * Cualquier falla de IndexedDB (navegación privada, cuota llena, base
 * bloqueada) se trata como «no hay caché»: el mapa descarga como siempre.
 * Nada de esto toca la API: es solo una copia local de lo que ya se bajó.
 */

export interface CbrEntry {
  /** Versión con que se cargó; `null` si el sondeo de `/api/dataset` falló. */
  version: DatasetVersion | null;
  /** Query de filtros (sin `?`); `''` es el conjunto completo. */
  qs: string;
  points: MapPoint[];
  stats: Stats | null;
  facets: Facets | null;
}

// ── Nivel 1: RAM ──────────────────────────────────────────────────────────

let ram: CbrEntry | null = null;

/** Entrada en RAM para estos filtros, o `null`. */
export function leerRam(qs: string): CbrEntry | null {
  return ram && ram.qs === qs ? ram : null;
}

export function guardarRam(entry: CbrEntry): void {
  ram = entry;
}

/** Las facetas pueden llegar después que los puntos: se suman a la entrada de su token. */
export function guardarFacetasRam(token: string | null, facets: Facets): void {
  if (ram && (ram.version?.token ?? null) === token) ram.facets = facets;
}

// ── Nivel 2: IndexedDB ────────────────────────────────────────────────────

const DB_NAME = 'sig-compraventas';
const DB_VERSION = 1;
const STORE = 'conjuntos';

/** Registro persistido; la clave es el token. */
interface Registro {
  token: string;
  version: DatasetVersion;
  guardado: number;
  /** JSON de los puntos; gzip si `comprimido`. */
  datos: ArrayBuffer;
  comprimido: boolean;
  stats: Stats | null;
  facets: Facets | null;
}

function abrir(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE, { keyPath: 'token' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function terminar(tx: IDBTransaction): Promise<boolean> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
    tx.onabort = () => resolve(false);
  });
}

async function transformar(datos: ArrayBuffer, stream: GenericTransformStream): Promise<ArrayBuffer> {
  const out = new Blob([datos]).stream().pipeThrough(stream);
  return new Response(out).arrayBuffer();
}

const puedeComprimir = (): boolean =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

async function todos(db: IDBDatabase): Promise<Registro[]> {
  const tx = db.transaction(STORE, 'readonly');
  const req = tx.objectStore(STORE).getAll();
  const ok = await terminar(tx);
  return ok && Array.isArray(req.result) ? (req.result as Registro[]) : [];
}

/**
 * Conjunto completo guardado. Con `token`, solo si coincide (otro token es una
 * publicación vieja: no sirve). Sin `token` (el sondeo aún no responde), el
 * más reciente: quien llama lo muestra y deja que el sondeo diga si quedó
 * atrás. `null` si no hay, no calza o IndexedDB no está disponible.
 */
export async function leerPersistente(token?: string | null): Promise<CbrEntry | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await abrir();
    if (!db) return null;
    const registros = await todos(db);
    const reg = registros
      .filter((r) => token == null || r.token === token)
      .sort((a, b) => b.guardado - a.guardado)[0];
    if (!reg || !(reg.datos instanceof ArrayBuffer)) return null;
    const json = reg.comprimido
      ? await transformar(reg.datos, new DecompressionStream('gzip'))
      : reg.datos;
    const points = JSON.parse(new TextDecoder().decode(json)) as unknown;
    if (!Array.isArray(points) || points.length !== reg.version.count) return null;
    return {
      version: reg.version,
      qs: '',
      points: points as MapPoint[],
      stats: reg.stats ?? null,
      facets: reg.facets ?? null,
    };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/**
 * Guarda el conjunto completo bajo su token y borra los de otros tokens.
 * Solo el conjunto sin filtros y con versión conocida; devuelve si se guardó.
 * `json`, si se tiene, son los bytes ya descargados (evita volver a
 * serializar ~60 MB).
 */
export async function guardarPersistente(entry: CbrEntry, json?: Uint8Array): Promise<boolean> {
  const version = entry.version;
  if (entry.qs !== '' || !version || entry.points.length !== version.count) return false;
  let db: IDBDatabase | null = null;
  try {
    db = await abrir();
    if (!db) return false;
    const bytes = json ?? new TextEncoder().encode(JSON.stringify(entry.points));
    const plano = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const comprimido = puedeComprimir();
    const datos = comprimido ? await transformar(plano, new CompressionStream('gzip')) : plano;
    const registro: Registro = {
      token: version.token,
      version,
      guardado: Date.now(),
      datos,
      comprimido,
      stats: entry.stats,
      facets: entry.facets,
    };
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.clear();
    store.put(registro);
    return await terminar(tx);
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/** Solo para tests: vacía la RAM. */
export function vaciarRamParaTests(): void {
  ram = null;
}
