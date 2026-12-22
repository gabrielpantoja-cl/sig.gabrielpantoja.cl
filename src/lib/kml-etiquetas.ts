/**
 * Etiquetas de los Placemark KML sobre el mapa: qué texto lleva cada pin o
 * polígono, dónde va y cuáles caben sin pisarse. Módulo puro (sin Leaflet ni
 * DOM); el dibujo vive en `src/components/map/useKmlEtiquetas.ts` y el PNG en
 * `drawKmlLabels` de `map-export.ts`.
 *
 * El texto sale del archivo del usuario: es entrada no confiable y se entrega
 * SIN escapar. Quien lo dibuje debe usar un nodo de texto o canvas, nunca HTML.
 */

import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { pointInGeometry } from '@/lib/consulta-punto';
import { kmlPropText, type KmlFeatureProps } from '@/lib/kml';

/** `numero`: solo el número del lote cuando se reconoce. `completo`: el nombre. */
export type TextoEtiqueta = 'numero' | 'completo';

export const ETIQUETA_MAX_CARACTERES = 40;
/** Tope de etiquetas dibujadas a la vez, aunque se pida mostrarlas todas. */
export const ETIQUETAS_MAX = 300;
/** La misma familia en pantalla, en la medición y en el PNG. */
export const ETIQUETA_FUENTE = 'Arial, Helvetica, sans-serif';
export const etiquetaFont = (px: number): string => `bold ${px}px ${ETIQUETA_FUENTE}`;

const limpiar = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Superficie al final del nombre: «(84 m²)», «- 0,5 ha», «523 m2». */
const SUPERFICIE_FINAL = /[\s,(–-]*\d[\d.,]*\s*(?:m2|m²|mts?2|mts?²|h[aá]s?|hect[aá]reas?)\.?\s*\)?\s*$/i;

/** «Lote», «LT.», «Lote N°», «Lote #» al comienzo del nombre. */
const PREFIJO_LOTE = /^(?:lote|lt)(?=[\s.#\d])\.?\s*(?:(?:n[°ºo]?|nro|n[uú]mero)\.?\s*(?=\d)|#\s*)?/i;

/** 53, 5B, 53-B, 53 - B, 53 B, 12-3; o una letra sola: A, B2, A-1. */
const CODIGO = /^(?:\d{1,5}[A-Za-z]?(?:-[A-Za-z0-9]{1,3}|\s?-\s?[A-Z]\d{0,2}|\s[A-Z](?=\s*(?:$|[(,;:])))?|[A-Z](?:-?\d{1,3})?(?=\s*(?:$|[(,;:])))(?![\p{L}\d])/u;

/** Lo que sigue delata más de un lote («4 y 5», «4, 5», «10 al 12») o un decimal. */
const VARIOS = /^\s*(?:y|e|a|al|o|[,/.&+–-])\s*(?:lotes?\s*)?\d/i;

/** Lo que sigue cambia de qué lote o parte se habla: «4 bis», «4 a», «4/A»,
 *  «4 resto», «4 (servidumbre)», «4 hasta 8». */
const CALIFICADO = /^\s*(?:\(?\s*(?:bis|ter|resto|remanente|saldo|parte|parcial|fracci[oó]n|porci[oó]n|servidumbre|acceso|camino|faja|expropia\p{L}*|hasta)(?!\p{L})|\(?\s*[a-z](?!\p{L})|[./_;–-]\s*(?:[a-z]\d{0,2}|\d+)(?![\p{L}\d]))/iu;

/**
 * Número del lote dentro del nombre de un Placemark. Es conservadora: solo
 * acorta un nombre que EMPIEZA por «Lote»/«Lt» y nombra uno solo; «Servidumbre
 * Lote 4» o «Lote 4 y 5» se muestran completos, porque reducirlos a «4» diría
 * otra cosa en un peritaje. Nunca inventa un número.
 */
export function etiquetaCorta(nombre: string): string {
  const completo = limpiar(nombre);
  const sinSuperficie = completo.replace(SUPERFICIE_FINAL, '');
  const prefijo = PREFIJO_LOTE.exec(sinSuperficie)?.[0] ?? '';
  const resto = sinSuperficie.slice(prefijo.length);
  const codigo = CODIGO.exec(resto)?.[0];
  if (!codigo) return completo;
  const cola = resto.slice(codigo.length);
  // Sin la palabra «Lote» solo se acorta si el nombre es el código y nada más
  // («53-B (84 m²)»): «21 de Mayo» no es el lote 21.
  if (!prefijo && cola.trim() !== '') return completo;
  if (VARIOS.test(cola) || CALIFICADO.test(cola)) return completo;
  return codigo.replace(/\s*-\s*/g, '-');
}

/** Recorta por el MEDIO: lo que distingue un lote de otro suele ir al final. */
const recortar = (s: string): string =>
  s.length > ETIQUETA_MAX_CARACTERES ? `${s.slice(0, 22).trimEnd()}…${s.slice(-17).trimStart()}` : s;

/** Identidad del nombre: «53-B», «Lote 53-B» y «Lote 53-B (84 m²)» coinciden. */
const claveNombre = (nombre: string): string =>
  nombre
    .replace(SUPERFICIE_FINAL, '')
    .replace(PREFIJO_LOTE, '')
    .replace(/\s+/g, '')
    .replace(/[.,;:]+$/, '')
    .toLowerCase();

/** Nombre a rotular, o '' si no tiene o si el KML oculta su etiqueta
 *  (`<LabelStyle><scale>0</scale>`, así lo hace Google Earth). */
function nombreRotulable(props: KmlFeatureProps | null | undefined): string {
  if (!props || props['label-scale'] === 0) return '';
  return limpiar(kmlPropText(props.name));
}

export function etiquetaKml(props: KmlFeatureProps | null | undefined, modo: TextoEtiqueta): string {
  const nombre = nombreRotulable(props);
  return recortar(modo === 'numero' ? etiquetaCorta(nombre) : nombre);
}

/** ¿La capa tiene algo que rotular? Decide si se ofrece el botón «Aa». */
export const kmlTieneEtiquetas = (fc: FeatureCollection<Geometry, KmlFeatureProps>): boolean =>
  fc.features.some((f) => nombreRotulable(f.properties) !== '' && rotulable(f.geometry));

const rotulable = (g: Geometry): boolean =>
  g.type === 'GeometryCollection'
    ? g.geometries.some(rotulable)
    : g.type === 'Point' || g.type === 'MultiPoint' || g.type === 'Polygon' || g.type === 'MultiPolygon';

export interface CandidatoEtiqueta {
  lat: number;
  lng: number;
  texto: string;
  tipo: 'punto' | 'poligono';
}

const esPosicion = (p: Position | undefined): p is Position =>
  Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

function puntosDe(g: Geometry): Position[] {
  if (g.type === 'Point') return [g.coordinates].filter(esPosicion);
  if (g.type === 'MultiPoint') return g.coordinates.filter(esPosicion);
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(puntosDe);
  return [];
}

function poligonosDe(g: Geometry): Position[][][] {
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(poligonosDe);
  return [];
}

interface Caja {
  oeste: number;
  sur: number;
  este: number;
  norte: number;
}

function cajaDe(anillo: Position[]): Caja {
  const c = { oeste: Infinity, sur: Infinity, este: -Infinity, norte: -Infinity };
  for (const [x, y] of anillo) {
    c.oeste = Math.min(c.oeste, x);
    c.este = Math.max(c.este, x);
    c.sur = Math.min(c.sur, y);
    c.norte = Math.max(c.norte, y);
  }
  return c;
}

const areaAnillo = (anillo: Position[]): number => {
  let suma = 0;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    suma += (anillo[j][0] - anillo[i][0]) * (anillo[j][1] + anillo[i][1]);
  }
  return Math.abs(suma / 2);
};

/**
 * Punto interior bien alejado de los bordes (aproxima el polo de
 * inaccesibilidad). No el centroide: en un lote en L cae fuera. Los puntos
 * medios de cortes horizontales garantizan partir desde adentro aun en fajas
 * angostas; luego se afina alrededor del mejor.
 */
export function puntoInterior(poligono: Position[][]): Position | null {
  const exterior = poligono[0];
  if (!exterior || exterior.length < 3 || !exterior.every(esPosicion)) return null;
  const { oeste, sur, este, norte } = cajaDe(exterior);
  const ancho = este - oeste;
  const alto = norte - sur;
  if (!(ancho > 0) || !(alto > 0)) return null;
  // Un grado de longitud mide menos que uno de latitud: sin esto, «lejos del
  // borde» saldría estirado de este a oeste.
  const k = Math.cos((((sur + norte) / 2) * Math.PI) / 180);
  const geometria: Geometry = { type: 'Polygon', coordinates: poligono };

  const holgura = (x: number, y: number): number => {
    if (!pointInGeometry(x, y, geometria)) return -1;
    let min = Infinity;
    for (const anillo of poligono) {
      for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
        const ax = (anillo[j][0] - x) * k;
        const ay = anillo[j][1] - y;
        const dx = (anillo[i][0] - anillo[j][0]) * k;
        const dy = anillo[i][1] - anillo[j][1];
        const largo = dx * dx + dy * dy;
        const t = largo > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / largo)) : 0;
        min = Math.min(min, Math.hypot(ax + t * dx, ay + t * dy));
      }
    }
    return min;
  };

  let mejor: Position | null = null;
  let mejorHolgura = -1;
  const probar = (x: number, y: number) => {
    const h = holgura(x, y);
    if (h > mejorHolgura) {
      mejorHolgura = h;
      mejor = [x, y];
    }
  };

  const CORTES = 9;
  for (let c = 1; c <= CORTES; c++) {
    // Desfase mínimo para no cortar justo por un vértice.
    const y = sur + (alto * (c - 0.013)) / (CORTES + 1);
    const cruces: number[] = [];
    for (const anillo of poligono) {
      for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
        const [xi, yi] = anillo[i];
        const [xj, yj] = anillo[j];
        if (yi > y !== yj > y) cruces.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
    }
    cruces.sort((a, b) => a - b);
    let tramo: [number, number] | null = null;
    for (let i = 0; i + 1 < cruces.length; i += 2) {
      if (!tramo || cruces[i + 1] - cruces[i] > tramo[1] - tramo[0]) tramo = [cruces[i], cruces[i + 1]];
    }
    if (tramo) probar((tramo[0] + tramo[1]) / 2, y);
  }
  for (let paso = 8; paso <= 64; paso *= 2) {
    const base: Position | null = mejor;
    if (!base) break;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        if (i || j) probar(base[0] + (i * ancho) / paso, base[1] + (j * alto) / paso);
      }
    }
  }
  return mejor;
}

/**
 * Textos cortos que nombran lotes distintos («Lote 4 Manzana C» y «Lote 4
 * Manzana D» dan «4»): esos van con el nombre completo. Se calcula sobre TODAS
 * las capas a la vista, porque cada manzana puede venir en su propio KML.
 */
export function textosAmbiguos(
  capas: readonly FeatureCollection<Geometry, KmlFeatureProps>[],
  modo: TextoEtiqueta,
): Set<string> {
  const claves = new Map<string, string>();
  const ambiguos = new Set<string>();
  if (modo === 'completo') return ambiguos;
  for (const f of capas.flatMap((c) => c.features)) {
    const texto = etiquetaKml(f.properties, modo);
    if (texto === '') continue;
    const clave = claveNombre(nombreRotulable(f.properties));
    if ((claves.get(texto) ?? clave) !== clave) ambiguos.add(texto);
    claves.set(texto, clave);
  }
  return ambiguos;
}

/** El punto interior no depende de color, nombre ni preferencias. */
const interiores = new WeakMap<Position[][], Position | null>();
function interiorDe(poligono: Position[][]): Position | null {
  let p = interiores.get(poligono);
  if (p === undefined) {
    p = puntoInterior(poligono);
    interiores.set(poligono, p);
  }
  return p;
}

/**
 * Etiquetas posibles de una capa, pines primero. Un polígono con nombre se
 * rotula solo si ningún pin rotulado cae dentro ni repite su texto al lado (el
 * pin suele quedar a centímetros del deslinde): así no se duplica «53-B».
 */
export function candidatosEtiqueta(
  fc: FeatureCollection<Geometry, KmlFeatureProps>,
  modo: TextoEtiqueta,
  ambiguos: ReadonlySet<string> = textosAmbiguos([fc], modo),
): CandidatoEtiqueta[] {
  const rotulados = fc.features
    .map((f: Feature<Geometry, KmlFeatureProps>) => ({
      geometria: f.geometry,
      nombre: nombreRotulable(f.properties),
      texto: etiquetaKml(f.properties, modo),
    }))
    .filter((r) => r.texto !== '');

  const pines: (CandidatoEtiqueta & { clave: string })[] = [];
  const poligonos: { texto: string; clave: string; partes: Position[][][] }[] = [];
  for (const r of rotulados) {
    const texto = ambiguos.has(r.texto) ? recortar(r.nombre) : r.texto;
    const clave = claveNombre(r.nombre);
    const puntos = puntosDe(r.geometria);
    for (const [lng, lat] of puntos) pines.push({ lat, lng, texto, tipo: 'punto', clave });
    // Pin y polígono en el mismo Placemark: el nombre ya va en el pin.
    if (puntos.length === 0) {
      const partes = poligonosDe(r.geometria).filter((p) => (p[0]?.length ?? 0) >= 3);
      if (partes.length > 0) poligonos.push({ texto, clave, partes });
    }
  }

  const deAreas: CandidatoEtiqueta[] = [];
  for (const { texto, clave, partes } of poligonos) {
    const conPin = partes.some((parte) => {
      const c = cajaDe(parte[0]);
      const mx = (c.este - c.oeste) / 2;
      const my = (c.norte - c.sur) / 2;
      const geometria: Geometry = { type: 'Polygon', coordinates: parte };
      return pines.some((p) => {
        if (p.lng < c.oeste - mx || p.lng > c.este + mx || p.lat < c.sur - my || p.lat > c.norte + my) return false;
        return p.clave === clave || pointInGeometry(p.lng, p.lat, geometria);
      });
    });
    if (conPin) continue;
    const mayor = partes.reduce((a, b) => (areaAnillo(b[0]) > areaAnillo(a[0]) ? b : a));
    const ancla = interiorDe(mayor);
    if (ancla) deAreas.push({ lng: ancla[0], lat: ancla[1], texto, tipo: 'poligono' });
  }
  return [...pines.map(({ lat, lng, texto, tipo }) => ({ lat, lng, texto, tipo })), ...deAreas];
}

/** Rectángulo de una etiqueta en píxeles de pantalla (esquina superior izquierda). */
export interface CajaEtiqueta {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/**
 * Índices de las cajas que se dibujan, en orden de prioridad de entrada: cada
 * una entra solo si no pisa a otra ya aceptada. `todas` omite el descarte, pero
 * nunca el tope.
 */
export function etiquetasVisibles(
  cajas: readonly CajaEtiqueta[],
  { todas = false, max = ETIQUETAS_MAX }: { todas?: boolean; max?: number } = {},
): number[] {
  const elegidas: number[] = [];
  for (let i = 0; i < cajas.length && elegidas.length < max; i++) {
    const a = cajas[i];
    const pisa = !todas && elegidas.some((j) => {
      const b = cajas[j];
      return a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
    });
    if (!pisa) elegidas.push(i);
  }
  return elegidas;
}
