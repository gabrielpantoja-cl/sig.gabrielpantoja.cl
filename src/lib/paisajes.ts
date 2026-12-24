/**
 * Capa «Paisajes en el tiempo»: pocos casos, cada uno con su video ya medido.
 * En el mapa hay un marcador por caso; el popup muestra el video corto y desde
 * ahí se reproduce sobre el terreno o se abre la página con los datos.
 *
 * Los cuadros vienen en UTM. Para montarlos sobre el mapa hay que girarlos: el
 * norte de la cuadrícula UTM no es el del mapa (0,7° en el Mapocho, ~100 m en
 * los bordes del recuadro). Funciones puras, sin Leaflet.
 */
import { utmToLonLat } from '@/lib/coordenadas';
import type { DatosCorredor } from '@/lib/corredor';
import { leerNieve, pct, type CuadroNieve, type DatosNieve } from '@/lib/nieve';

interface PaisajeBase {
  id: string;
  titulo: string;
  lugar: string;
  datosUrl: string;
  pagina: string;
  miniatura: string;
  /** [oeste, sur, este, norte] en metros UTM: el `recuadro_utm` del meta. */
  recuadro: readonly [number, number, number, number];
  zona: number;
}

export interface PaisajeNieve extends PaisajeBase {
  tipo: 'nieve';
  /** Qué mide el porcentaje de cada cuadro. */
  medida: string;
}

export interface PaisajeCorredor extends PaisajeBase {
  tipo: 'corredor';
  /** Imagen fija del popup: este caso no tiene cuadros anuales. */
  vista: string;
}

export type Paisaje = PaisajeNieve | PaisajeCorredor;

export const PAISAJES: readonly Paisaje[] = [
  {
    tipo: 'nieve',
    id: 'mapocho-nieve',
    titulo: '¿Cuánta nieve cubría la cuenca alta?',
    lugar: 'Cuenca alta del Mapocho',
    medida: 'del recuadro con nieve o hielo',
    datosUrl: '/data/mapocho-nieve.json',
    pagina: '/ecoinformatica/mapocho',
    miniatura: '/data/mapocho/miniatura.webp',
    recuadro: [376000, 6316960, 390960, 6336960],
    zona: 19,
  },
  {
    tipo: 'corredor',
    id: 'mapocho-humedal',
    titulo: '¿Dónde se corta el corredor verde del Mapocho?',
    lugar: 'Corredor verde del Mapocho',
    datosUrl: '/data/mapocho-humedal.json',
    pagina: '/ecoinformatica/mapocho/humedal',
    miniatura: '/data/mapocho/humedal-miniatura.webp',
    vista: '/data/mapocho/humedal-vista.webp',
    recuadro: [325000, 6282600, 370600, 6308200],
    zona: 19,
  },
];

export const PAISAJES_ATTRIBUTION = 'Contiene datos Copernicus Sentinel modificados';

/** Vista del mapa con la capa encendida y el caso centrado. */
export const paisajeEnMapa = (p: Paisaje): string => {
  const [lon, lat] = centro(p);
  return `/?v=${lat.toFixed(5)},${lon.toFixed(5)},10&capas=puntos,paisajes`;
};

/** [lon, lat] del centro del recuadro. */
export function centro({ recuadro: [w, s, e, n], zona }: Paisaje): [number, number] {
  return utmToLonLat((w + e) / 2, (s + n) / 2, zona);
}

/** Argumentos de `ctx.setTransform`. */
export type Matriz = [a: number, b: number, c: number, d: number, e: number, f: number];

const R = 6378137;
const aMercator = ([lon, lat]: [number, number]): [number, number] => [
  (R * lon * Math.PI) / 180,
  R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
];
const aLatLng = ([x, y]: [number, number]): [number, number] => [
  ((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180) / Math.PI,
  ((x / R) * 180) / Math.PI,
];

export interface EncuadreMercator {
  width: number;
  height: number;
  /** [[sur, oeste], [norte, este]] */
  bounds: [[number, number], [number, number]];
  /** Lleva un píxel del cuadro UTM a su píxel en el lienzo Mercator. */
  matriz: Matriz;
}

/**
 * Lienzo lineal en EPSG:3857 que contiene el cuadro girado. En un recuadro de
 * decenas de km una transformación afín basta: el error es menor que un píxel
 * (ver tests).
 */
export function encuadreMercator(
  { recuadro: [w, s, e, n], zona }: Paisaje,
  ancho: number,
  alto: number,
): EncuadreMercator {
  const [no, ne, so, se] = [[w, n], [e, n], [w, s], [e, s]]
    .map(([x, y]) => aMercator(utmToLonLat(x, y, zona)));
  const xs = [no[0], ne[0], so[0], se[0]];
  const ys = [no[1], ne[1], so[1], se[1]];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Vector de un píxel hacia la derecha y hacia abajo, promedio de ambos lados.
  const dx = [0, 1].map((k) => (ne[k] - no[k] + se[k] - so[k]) / 2 / ancho);
  const dy = [0, 1].map((k) => (so[k] - no[k] + se[k] - ne[k]) / 2 / alto);
  const medio = [0, 1].map((k) => (no[k] + ne[k] + so[k] + se[k]) / 4);
  const origen = [0, 1].map((k) => medio[k] - (dx[k] * ancho) / 2 - (dy[k] * alto) / 2);
  const px = Math.hypot(dx[0], dx[1]);
  const width = Math.ceil((x1 - x0) / px);
  const height = Math.ceil((y1 - y0) / px);
  const ex = width / (x1 - x0);
  const ey = height / (y1 - y0);
  return {
    width,
    height,
    bounds: [aLatLng([x0, y0]), aLatLng([x1, y1])],
    matriz: [
      dx[0] * ex, -dx[1] * ey,
      dy[0] * ex, -dy[1] * ey,
      (origen[0] - x0) * ex, (y1 - origen[1]) * ey,
    ],
  };
}

const larga = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const fechaLarga = (fecha: string): string => larga.format(Date.parse(fecha));

/** Entrada del cajetín del PNG: sin la fecha, la imagen exportada engaña. */
export const paisajeMetadata = (p: PaisajeNieve, c: CuadroNieve) => ({
  title: `Paisajes en el tiempo: ${p.lugar}`,
  details:
    `Imagen Sentinel-2 del ${fechaLarga(c.fecha)}, color real; ${pct(c.nieve)} ${p.medida}\n` +
    PAISAJES_ATTRIBUTION,
  color: '#0f766e',
  shape: 'square' as const,
});

const enCache = new Map<string, Promise<unknown>>();

/** Datos del caso, una sola descarga por sesión; una falla no queda guardada. */
function cargarJson(url: string): Promise<unknown> {
  let datos = enCache.get(url);
  if (!datos) {
    datos = fetch(url).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<unknown>;
    });
    datos.catch(() => enCache.delete(url));
    enCache.set(url, datos);
  }
  return datos;
}

export const cargarPaisaje = (url: string): Promise<DatosNieve> =>
  cargarJson(url).then((json) => leerNieve(json as Parameters<typeof leerNieve>[0]));

export const cargarCorredor = (url: string): Promise<DatosCorredor> =>
  cargarJson(url) as Promise<DatosCorredor>;
