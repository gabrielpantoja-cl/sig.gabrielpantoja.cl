import 'server-only';
import { fetchArcGis, parseJsonBody, proxyErrorResponse } from '@/lib/arcgis-proxy';
import indice from '@/lib/ipt-indice.json';
import { IPT_SERVICE_NAME, type IptAmbito, type IptPoligono, type IptTipo } from '@/lib/ipt';
import { normaDeZona } from '@/lib/ipt-normas';

const BASE = 'https://geoide.minvu.cl/server/rest/services/IPT';
const MAX_JSON_BYTES = 8 * 1024 * 1024;

export interface IptCapa {
  servicio: string;
  id: number;
  nombre: string;
  ambito: string;
  tipo: string;
  /** oeste, sur, este, norte. */
  bbox: number[];
}

/** Subcapas que cruzan un rectángulo. Solo lo que está en el índice se consulta. */
export function capasEn(
  [west, south, east, north]: number[],
  ambito: IptAmbito,
  tipos: readonly IptTipo[],
): IptCapa[] {
  return (indice.capas as IptCapa[]).filter(
    (c) =>
      c.ambito === ambito &&
      (tipos as readonly string[]).includes(c.tipo) &&
      c.bbox[0] <= east && c.bbox[2] >= west && c.bbox[1] <= north && c.bbox[3] >= south,
  );
}

export function porServicio(capas: IptCapa[]): Map<string, IptCapa[]> {
  const grupos = new Map<string, IptCapa[]>();
  for (const capa of capas) grupos.set(capa.servicio, [...(grupos.get(capa.servicio) ?? []), capa]);
  return grupos;
}

export const mapServerUrl = (servicio: string, operacion: string): URL =>
  new URL(`${BASE}/${encodeURIComponent(servicio)}/MapServer/${operacion}`);

export function iptProxyError(req: Request, status: number, code: string, operation: 'export' | 'identify') {
  return proxyErrorResponse(req, status, {
    code,
    message: code === 'INVALID_REQUEST'
      ? 'Los parámetros de la consulta de planificación territorial no son válidos.'
      : 'El servicio oficial del MINVU no está disponible temporalmente.',
    service: IPT_SERVICE_NAME,
    operation,
  });
}

/** JSON de ArcGIS, o null si no respondió bien (incluye `{ error }` con HTTP 200). */
export async function arcGisJson<T>(url: URL): Promise<T | null> {
  const { response, body, timedOut, bodyError } = await fetchArcGis(url, 'application/json', MAX_JSON_BYTES);
  if (!response?.ok || timedOut || bodyError || !body) return null;
  const data = parseJsonBody<T & { error?: unknown }>(body);
  return data && !data.error ? data : null;
}

/** Cada servicio nombra los campos a su manera (y `identify` usa el alias). */
const CAMPOS: Record<string, string> = {
  capa: 'capa',
  comuna: 'comuna', com: 'comuna',
  sector: 'localidad', localidad: 'localidad', loc: 'localidad',
  zona: 'zona',
  'nombre de zona': 'nombre', 'nombre zona': 'nombre', nombre: 'nombre', nom: 'nombre',
  'uso permitido': 'usosPermitidos', 'usos permitidos': 'usosPermitidos', uperm: 'usosPermitidos',
  'uso prohibido': 'usosProhibidos', 'usos prohibidos': 'usosProhibidos', uproh: 'usosProhibidos', uprom: 'usosProhibidos',
  'fecha publicacion en do': 'publicacionDo', 'publicacion do': 'publicacionDo', 'p do': 'publicacionDo',
  sdpm: 'sdpmFuente',
};

const clave = (v: string): string =>
  v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function texto(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value !== 'string') return null;
  const limpio = value.replace(/\s+/g, ' ').trim().slice(0, 600);
  return limpio === '' || limpio.toLowerCase() === 'null' ? null : limpio;
}

/**
 * Atributos de un polígono (de `identify` o de `query`) al contrato del SIG.
 * Un campo que no esté en `CAMPOS` se descarta.
 */
export function canonicalIpt(capa: IptCapa, attributes: unknown): IptPoligono {
  const v: Record<string, string> = {};
  if (attributes && typeof attributes === 'object') {
    for (const [key, value] of Object.entries(attributes as Record<string, unknown>)) {
      const campo = CAMPOS[clave(key)];
      const limpio = campo ? texto(value) : null;
      if (campo && limpio && !v[campo]) v[campo] = limpio;
    }
  }
  const zona = v.zona ?? null;
  return {
    ambito: capa.ambito as IptAmbito,
    tipo: capa.tipo as IptTipo,
    instrumento: v.capa ?? capa.nombre.replace(/_/g, ' '),
    comuna: v.comuna ?? null,
    localidad: v.localidad ?? null,
    zona,
    nombre: v.nombre ?? null,
    usosPermitidos: v.usosPermitidos ?? null,
    usosProhibidos: v.usosProhibidos ?? null,
    publicacionDo: v.publicacionDo ?? null,
    sdpmFuente: v.sdpmFuente ?? null,
    norma: normaDeZona(`${capa.servicio}/${capa.nombre}`, zona),
  };
}
