import type { MapPoint } from '@/lib/types';

/** Contrato de `tiles.json` y utilidades puras de la capa de transacciones (sin Leaflet, testeables en Node). */

export const ZOOM_MAX_TESELAS = 14;
/** `tiles.json` vigente. En desarrollo se puede apuntar a un servidor local con `NEXT_PUBLIC_TILES_URL`. */
export const TILES_URL = process.env.NEXT_PUBLIC_TILES_URL || 'https://datos.gabrielpantoja.cl/sig/tiles.json';
/** Carpeta del `.pmtiles`: la misma de `tiles.json`. */
export const TILES_BASE = TILES_URL.slice(0, TILES_URL.lastIndexOf('/') + 1);

export interface TilesManifest {
  token: string;
  count: number;
  file: string;
  /** Fecha de publicación (ISO). Informativa: si falta o no es válida, el manifiesto igual sirve. */
  generatedAt?: string;
}

const ARCHIVO = /^transacciones-(\d+\.\d+)\.pmtiles$/;

/** Valida la forma de `tiles.json`; `null` si algo no calza (se usa la capa anterior). */
export function parseTilesManifest(raw: unknown): TilesManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (m.version !== 1 || typeof m.token !== 'string' || typeof m.file !== 'string') return null;
  const match = ARCHIVO.exec(m.file);
  if (!match || match[1] !== m.token) return null;
  if (typeof m.count !== 'number' || !Number.isInteger(m.count) || m.count <= 0) return null;
  const fechaOk = typeof m.generatedAt === 'string' && Number.isFinite(Date.parse(m.generatedAt));
  return {
    token: m.token,
    count: m.count,
    file: m.file,
    ...(fechaOk && { generatedAt: m.generatedAt as string }),
  };
}

export async function fetchTilesManifest(signal?: AbortSignal): Promise<TilesManifest | null> {
  try {
    const r = await fetch(TILES_URL, { signal, cache: 'no-cache' });
    return r.ok ? parseTilesManifest(await r.json()) : null;
  } catch {
    return null;
  }
}

/** Tesela de origen para una tesela del mapa: la misma hasta z14, la z14 que la contiene sobre eso. */
export function teselaOrigen(z: number, x: number, y: number) {
  if (z <= ZOOM_MAX_TESELAS) return { z, x, y, escala: 1, ox: 0, oy: 0 };
  const d = z - ZOOM_MAX_TESELAS;
  const escala = 2 ** d;
  const px = Math.floor(x / escala);
  const py = Math.floor(y / escala);
  return { z: ZOOM_MAX_TESELAS, x: px, y: py, escala, ox: x - px * escala, oy: y - py * escala };
}

export type PropsTesela = Record<string, string | number | boolean>;

/** Atributos de la tesela → `MapPoint` (lo que esperan el popup y los filtros). */
export function propsAPunto(p: PropsTesela, lat: number, lng: number): MapPoint {
  const s = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : null);
  const n = (k: string) => (typeof p[k] === 'number' ? (p[k] as number) : null);
  return {
    lat, lng,
    monto: n('monto'), montoUf: n('montoUf'), anio: n('anio'),
    comuna: s('comuna') ?? '', predio: s('predio'), superficie: n('superficie'), rol: s('rol'),
    destino: s('destino'), fechaEscritura: s('fechaEscritura'), fechaInscripcion: s('fechaInscripcion'),
    fojas: s('fojas'), numero: n('numero'), conservador: s('conservador'),
  };
}

/**
 * Origen y calidad de un punto de las teselas (no forman parte de `MapPoint`,
 * cuyo contrato está congelado en `/api/points`). `id`: uuid de una curada o
 * `s-<n>` de una venta del SII.
 */
export interface OrigenPunto {
  id: string | null;
  fuente: 'curada' | 'sii';
  /** Solo SII: 0 precio contrastado con el avalúo fiscal, 4 sin ese contraste. */
  calidad: number | null;
  /** Tiene una corrección publicada (monto, superficie o destino). */
  corregida: boolean;
  /** El punto es el del edificio, no el de la unidad. `false` también si la tesela no lo dice. */
  edificio: boolean;
}

export type PuntoConOrigen = MapPoint & { origen?: OrigenPunto };

export function propsAOrigen(p: PropsTesela): OrigenPunto {
  return {
    id: typeof p.id === 'string' ? p.id : null,
    fuente: p.fuente === 's' ? 'sii' : 'curada',
    calidad: typeof p.calidad === 'number' ? p.calidad : null,
    corregida: p.corregida === true,
    edificio: p.ct === 'e',
  };
}

const CLAVE_SESION = 'sig:teselas';

/**
 * Guarda en la sesión de la pestaña la elección explícita `?teselas=0` (modo
 * clúster anterior) o la borra con `?teselas=1` (vuelve al modo por defecto).
 * Se llama con la query con que se abrió la página, antes de que el permalink
 * la reescriba con `replaceState`: el mapa carga después, en su propio chunk,
 * y para entonces la URL ya no trae el parámetro.
 */
export function recordarTeselas(search: string, almacen?: Pick<Storage, 'setItem' | 'removeItem'>): void {
  const v = new URLSearchParams(search).get('teselas');
  if (v !== '1' && v !== '0') return;
  try {
    const s = almacen ?? window.sessionStorage;
    if (v === '0') s.setItem(CLAVE_SESION, '0');
    else s.removeItem(CLAVE_SESION);
  } catch {
    // sessionStorage bloqueado (modo privado estricto): vale solo la URL.
  }
}

/**
 * Capa de teselas activa: es el modo por defecto desde G4 (universo completo,
 * unas 460 mil transacciones, que como clúster pesarían ~130 MB). Se apaga con
 * `?teselas=0` en la pestaña o con `NEXT_PUBLIC_TRANSACCIONES_TESELAS=0` en el
 * despliegue (interruptor de emergencia). Si `tiles.json` falla, el mapa
 * vuelve solo al clúster.
 */
export function teselasPedidas(): boolean {
  if (process.env.NEXT_PUBLIC_TRANSACCIONES_TESELAS === '0') return false;
  if (typeof window === 'undefined') return false;
  recordarTeselas(window.location.search);
  try {
    return window.sessionStorage.getItem(CLAVE_SESION) !== '0';
  } catch {
    return new URLSearchParams(window.location.search).get('teselas') !== '0';
  }
}
