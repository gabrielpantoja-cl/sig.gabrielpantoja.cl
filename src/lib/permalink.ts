/**
 * Permalink: la URL de la página describe la vista del SIG, de modo que
 * copiarla y abrirla en otro navegador reconstruye lo mismo — encuadre,
 * capas, mapa base y filtros. Ejemplo:
 *
 *   /?v=-39.85067,-73.23874,15&capas=puntos,humedales&fondo=satelital&comuna=Valdivia&anio_min=2022
 *
 * Funciones puras (sin `window`): `usePermalink` las conecta al navegador.
 *
 * Decisiones:
 * - Los nombres de los filtros son los MISMOS de la API (`comuna`,
 *   `anio_min`, `monto_min`…): un enlace del SIG y una consulta a
 *   `/api/points` hablan el mismo idioma.
 * - Los nombres de capa son los de la analítica (`layer_on`), un catálogo
 *   cerrado: un nombre desconocido se ignora, nunca rompe la página.
 * - Todo valor se valida al leer; lo inválido cae al valor por defecto. La
 *   URL es entrada de usuario (puede venir editada a mano o de un tercero).
 * - Lo que define la vista por defecto NO se escribe: el SIG recién abierto
 *   sigue en `/` sin parámetros.
 * - Quedan fuera, a propósito: opacidades, paneles abiertos y las capas KML
 *   del usuario (son archivos locales que nunca salen
 *   del navegador).
 * - La analítica registra solo la ruta y los `utm_*`, nunca esta query, así
 *   que un ROL o un monto puesto en un filtro no llega a la base.
 */

import { MAP_MAX_ZOOM, type BasemapId } from '@/lib/basemap';
import { parseDestinos, serializeDestinos } from '@/lib/destinos';
import { esHexbinUnidad, type HexbinUnidad } from '@/lib/hexbins';
import { esRelieveModo, type RelieveModo } from '@/lib/relieve';

/** Capas que viajan en el enlace. Mismos nombres que `layer_on`. */
export const PERMALINK_LAYERS = [
  'puntos',
  'conservadores',
  'mapa_calor',
  'areas_protegidas',
  'limite_urbano',
  'comunas',
  'red_vial',
  'red_drenaje',
  'lineas_transmision',
  'red_ferroviaria',
  'suelos',
  'bioclima',
  'catastro_fruticola',
  'vegetacional',
  'humedales',
  'zonificacion_prc',
  'zonificacion_pri',
  'propiedades_rurales',
  'sii_predios',
  'ndvi_visual',
  'relieve',
  'paisajes',
] as const;

export type PermalinkLayer = (typeof PERMALINK_LAYERS)[number];

/** Al abrir el SIG sin parámetros solo están encendidas las transacciones. */
export const DEFAULT_LAYERS: readonly PermalinkLayer[] = ['puntos'];

const BASEMAPS: readonly BasemapId[] = ['osm', 'neutro', 'satelital', 'topografico', 'ninguno'];

export interface PermalinkView {
  lat: number;
  lng: number;
  zoom: number;
}

export interface PermalinkFilters {
  comuna: string;
  anioMin: number | null;
  anioMax: number | null;
  fechaDesde: string;
  fechaHasta: string;
  montoMin: string;
  montoMax: string;
  /** Unidad del rango de monto: `uf_min`/`uf_max` o `monto_min`/`monto_max`. */
  montoUnidad: MontoUnidad;
  supMin: string;
  supMax: string;
  /** Destinos SII del filtro (`destinos=H,W`); no es el `destino` del mapa de calor. */
  destinos: string[];
  predio: string;
  rol: string;
}

/** UF por defecto: es la unidad que trae el 92,7 % de la base. */
export type MontoUnidad = 'uf' | 'clp';

export interface PermalinkState {
  view: PermalinkView | null;
  layers: readonly PermalinkLayer[];
  /** `null` = el enlace no impone fondo; manda la preferencia guardada. */
  basemap: BasemapId | null;
  bioclima: 'temperature' | 'precipitation';
  relieve: RelieveModo;
  destino: string;
  minN: number;
  /** Unidad del mapa de calor (`unidad=clp`); se escribe solo si difiere. */
  unidad: HexbinUnidad;
  filters: PermalinkFilters;
}

export const DEFAULT_FILTERS: PermalinkFilters = {
  comuna: 'todas',
  anioMin: null,
  anioMax: null,
  fechaDesde: '',
  fechaHasta: '',
  montoMin: '',
  montoMax: '',
  montoUnidad: 'uf',
  supMin: '',
  supMax: '',
  destinos: [],
  predio: '',
  rol: '',
};

export interface PermalinkDefaults {
  /** Fondo por defecto del SIG: no se escribe en la URL. */
  basemap: BasemapId;
  bioclima: 'temperature' | 'precipitation';
  relieve: RelieveModo;
  destino: string;
  minN: number;
  unidad: HexbinUnidad;
}

/** Rangos admitidos para el encuadre. Generosos: cubren Chile insular y
 *  antártico sin aceptar basura. */
const LAT_RANGE = [-90, 90] as const;
const LNG_RANGE = [-180, 180] as const;
const ZOOM_RANGE = [3, MAP_MAX_ZOOM] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT_RE = /^\d{1,15}$/;
const DESTINO_RE = /^[A-Z]$/;
const MAX_TEXT = 80;

const BIOCLIMA_URL = { temperature: 'temperatura', precipitation: 'precipitacion' } as const;

function inRange(value: number, [min, max]: readonly [number, number]): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

function text(params: URLSearchParams, key: string): string {
  const value = (params.get(key) ?? '').trim();
  return value.length <= MAX_TEXT ? value : '';
}

function pattern(params: URLSearchParams, key: string, re: RegExp): string {
  const value = (params.get(key) ?? '').trim();
  return re.test(value) ? value : '';
}

function year(params: URLSearchParams, key: string): number | null {
  if (!params.has(key)) return null;
  const value = Number(params.get(key));
  return Number.isInteger(value) && value >= 1900 && value <= 2100 ? value : null;
}

/**
 * Rango de monto y su unidad. Un enlace trae uno u otro par; si trajera los
 * dos (editado a mano), manda la UF, que es la unidad por defecto.
 */
function montoRange(params: URLSearchParams): Pick<PermalinkFilters, 'montoMin' | 'montoMax' | 'montoUnidad'> {
  const ufMin = pattern(params, 'uf_min', AMOUNT_RE);
  const ufMax = pattern(params, 'uf_max', AMOUNT_RE);
  if (ufMin || ufMax) return { montoMin: ufMin, montoMax: ufMax, montoUnidad: 'uf' };
  const clpMin = pattern(params, 'monto_min', AMOUNT_RE);
  const clpMax = pattern(params, 'monto_max', AMOUNT_RE);
  if (clpMin || clpMax) return { montoMin: clpMin, montoMax: clpMax, montoUnidad: 'clp' };
  return { montoMin: '', montoMax: '', montoUnidad: 'uf' };
}

/** Nombres de la API para el rango de monto en cada unidad. */
export function montoParams(unidad: MontoUnidad): readonly [string, string] {
  return unidad === 'uf' ? ['uf_min', 'uf_max'] : ['monto_min', 'monto_max'];
}

export function parseView(raw: string | null): PermalinkView | null {
  if (!raw) return null;
  const parts = raw.split(',').map(Number);
  if (parts.length !== 3) return null;
  const [lat, lng, zoom] = parts;
  if (!inRange(lat, LAT_RANGE) || !inRange(lng, LNG_RANGE) || !inRange(zoom, ZOOM_RANGE)) return null;
  return { lat, lng, zoom: Math.round(zoom) };
}

/**
 * Lee el estado del SIG desde la query de la URL. Nunca lanza: cada campo
 * inválido cae a su valor por defecto por separado.
 */
export function parsePermalink(search: string, defaults: PermalinkDefaults): PermalinkState {
  const params = new URLSearchParams(search);

  // `capas=` vacío es «todo apagado» (una vista válida); una lista con
  // nombres pero ninguno conocido es un enlace roto y cae al valor por defecto.
  const rawLayers = params.get('capas');
  const named = (rawLayers ?? '').split(',').map((name) => name.trim()).filter(Boolean);
  const known = PERMALINK_LAYERS.filter((layer) => named.includes(layer));
  const layers = rawLayers === null || (named.length > 0 && known.length === 0) ? DEFAULT_LAYERS : known;

  const fondo = params.get('fondo') as BasemapId | null;
  const bioclimaUrl = params.get('bioclima');
  const bioclima = bioclimaUrl === BIOCLIMA_URL.temperature
    ? 'temperature'
    : bioclimaUrl === BIOCLIMA_URL.precipitation
      ? 'precipitation'
      : defaults.bioclima;

  const relieveUrl = params.get('relieve');
  const relieve = esRelieveModo(relieveUrl) ? relieveUrl : defaults.relieve;

  const destino = pattern(params, 'destino', DESTINO_RE) || defaults.destino;
  const unidadUrl = params.get('unidad');
  const unidad = esHexbinUnidad(unidadUrl) ? unidadUrl : defaults.unidad;
  const minNRaw = Number(params.get('min_n'));
  const minN = Number.isInteger(minNRaw) && minNRaw >= 1 && minNRaw <= 50 ? minNRaw : defaults.minN;

  const anioMin = year(params, 'anio_min');
  let anioMax = year(params, 'anio_max');
  // Un rango invertido no describe ninguna selección: se descarta el tope.
  if (anioMin != null && anioMax != null && anioMax < anioMin) anioMax = null;

  return {
    view: parseView(params.get('v')),
    layers,
    basemap: fondo && BASEMAPS.includes(fondo) ? fondo : null,
    bioclima,
    relieve,
    destino,
    minN,
    unidad,
    filters: {
      comuna: text(params, 'comuna') || 'todas',
      anioMin,
      anioMax,
      fechaDesde: pattern(params, 'fecha_desde', DATE_RE),
      fechaHasta: pattern(params, 'fecha_hasta', DATE_RE),
      ...montoRange(params),
      supMin: pattern(params, 'sup_min', AMOUNT_RE),
      supMax: pattern(params, 'sup_max', AMOUNT_RE),
      destinos: parseDestinos(params.get('destinos')),
      predio: text(params, 'predio'),
      rol: text(params, 'rol'),
    },
  };
}

/** Decimales del centro según el zoom: ~1 m de resolución a zoom de predio,
 *  sin arrastrar 15 decimales que no significan nada. */
function coordDecimals(zoom: number): number {
  if (zoom >= 15) return 5;
  if (zoom >= 10) return 4;
  return 3;
}

/**
 * Escribe la query de la URL. Omite todo lo que coincide con la vista por
 * defecto, así que el estado inicial produce `''`. El orden de las claves es
 * fijo para que la misma vista dé siempre la misma URL.
 */
export function serializePermalink(state: PermalinkState, defaults: PermalinkDefaults): string {
  const params = new URLSearchParams();

  if (state.view) {
    const d = coordDecimals(state.view.zoom);
    params.set('v', `${state.view.lat.toFixed(d)},${state.view.lng.toFixed(d)},${Math.round(state.view.zoom)}`);
  }

  const layers = PERMALINK_LAYERS.filter((layer) => state.layers.includes(layer));
  const isDefaultLayers =
    layers.length === DEFAULT_LAYERS.length && DEFAULT_LAYERS.every((layer) => layers.includes(layer));
  if (!isDefaultLayers) params.set('capas', layers.join(','));

  if (state.basemap && state.basemap !== defaults.basemap) params.set('fondo', state.basemap);
  if (layers.includes('bioclima') && state.bioclima !== defaults.bioclima) {
    params.set('bioclima', BIOCLIMA_URL[state.bioclima]);
  }
  if (layers.includes('relieve') && state.relieve !== defaults.relieve) params.set('relieve', state.relieve);
  if (layers.includes('mapa_calor')) {
    if (state.destino !== defaults.destino) params.set('destino', state.destino);
    if (state.minN !== defaults.minN) params.set('min_n', String(state.minN));
    if (state.unidad !== defaults.unidad) params.set('unidad', state.unidad);
  }

  const f = state.filters;
  if (f.comuna && f.comuna !== 'todas') params.set('comuna', f.comuna);
  if (f.anioMin != null) params.set('anio_min', String(f.anioMin));
  if (f.anioMax != null) params.set('anio_max', String(f.anioMax));
  if (f.fechaDesde) params.set('fecha_desde', f.fechaDesde);
  if (f.fechaHasta) params.set('fecha_hasta', f.fechaHasta);
  const [montoMinKey, montoMaxKey] = montoParams(f.montoUnidad);
  if (f.montoMin) params.set(montoMinKey, f.montoMin);
  if (f.montoMax) params.set(montoMaxKey, f.montoMax);
  if (f.supMin) params.set('sup_min', f.supMin);
  if (f.supMax) params.set('sup_max', f.supMax);
  if (f.destinos.length > 0) params.set('destinos', serializeDestinos(f.destinos));
  if (f.predio.trim()) params.set('predio', f.predio.trim());
  if (f.rol.trim()) params.set('rol', f.rol.trim());

  // `URLSearchParams` codifica las comas como %2C; se dejan legibles porque
  // la coma no tiene significado especial en una query.
  return params.toString().replace(/%2C/g, ',');
}
