/**
 * Capítulo «El corredor verde»: vegetación activa junto al Mapocho, por
 * kilómetro y mes. Funciones puras; los datos salen de
 * `scripts/build-mapocho-humedal.mjs`.
 */
export type Punto = readonly [x: number, y: number];

export interface MesCorredor {
  fecha: string;
  /** % de la franja con NDVI > 0,4 en cada kilómetro; `null` sin dato. */
  verde: (number | null)[];
  escenas: string[];
}

export interface DatosCorredor {
  /** Comunas ribereñas de cada kilómetro, de aguas arriba a aguas abajo. */
  comunas: string[][];
  meses: MesCorredor[];
  video: {
    fecha: string;
    recuadro: [number, number, number, number];
    pixel: number;
    tesela: number;
    teselas: [columna: number, fila: number][];
  };
  /** Metros a cada lado del cauce. */
  radio: number;
  /** Un punto cada 100 m, en metros UTM 19S. */
  eje: [number, number][];
}

/** Puntos del eje por kilómetro. */
export const PUNTOS_KM = 10;
/** Bajo este % en un mes típico, el corredor se considera cortado. */
export const CORTE = 40;

const redondo = (v: number) => Math.round(v);

export function mediana(valores: readonly (number | null)[]): number | null {
  const v = valores.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : redondo((v[m - 1] + v[m]) / 2);
}

/** Mes típico de cada kilómetro: la mediana de sus meses con dato. */
export const verdeTipico = ({ comunas, meses }: DatosCorredor): (number | null)[] =>
  comunas.map((_, k) => mediana(meses.map((m) => m.verde[k])));

/** Tramo más largo de kilómetros seguidos bajo `corte`: [desde, hasta) en km. */
export function tramoCortado(tipico: readonly (number | null)[], corte = CORTE): [number, number] {
  let mejor: [number, number] = [0, 0];
  let desde = 0;
  for (let k = 0; k <= tipico.length; k++) {
    const v = tipico[k] ?? null;
    if (k < tipico.length && v !== null && v < corte) continue;
    if (k - desde > mejor[1] - mejor[0]) mejor = [desde, k];
    desde = k + 1;
  }
  return mejor;
}

export interface TramoComuna {
  comuna: string;
  desde: number;
  hasta: number;
}

/** Kilómetros seguidos con la misma comuna principal, para rotular el eje. */
export function tramosComuna(comunas: readonly (readonly string[])[]): TramoComuna[] {
  const tramos: TramoComuna[] = [];
  comunas.forEach(([comuna = ''], k) => {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo?.comuna === comuna) ultimo.hasta = k + 1;
    else tramos.push({ comuna, desde: k, hasta: k + 1 });
  });
  return tramos;
}

/** Recorrido de la cámara: el eje suavizado (±`vecinos` puntos), sin sacudidas. */
export function camara(eje: readonly Punto[], vecinos = 8): Punto[] {
  return eje.map((_, i) => {
    const r = Math.min(vecinos, i, eje.length - 1 - i);
    const v = eje.slice(i - r, i + r + 1);
    return [v.reduce((s, p) => s + p[0], 0) / v.length, v.reduce((s, p) => s + p[1], 0) / v.length];
  });
}

/** Posición en una línea para un avance de 0 a 1. */
export function enLinea(linea: readonly Punto[], avance: number): Punto {
  const t = Math.min(1, Math.max(0, avance)) * (linea.length - 1);
  const i = Math.min(linea.length - 2, Math.floor(t));
  const f = t - i;
  const [a, b] = [linea[i], linea[i + 1]];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

const SECO = [92, 78, 66];
const VERDE = [110, 231, 150];

/** Color del borde de la franja sobre la imagen satelital. */
export function colorVerde(v: number | null): string {
  if (v === null) return 'rgb(160 160 160)';
  const t = Math.min(1, Math.max(0, v / 100));
  return `rgb(${SECO.map((c, i) => redondo(c + (VERDE[i] - c) * t)).join(' ')})`;
}

const MES = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' });
export const nombreMes = (fecha: string): string => MES.format(Date.parse(fecha));

export function corredorCsv({ comunas, meses }: DatosCorredor): string {
  const filas = meses.flatMap((m) =>
    m.verde.map((v, k) => [m.fecha, k, k + 1, comunas[k].join(' / '), v ?? '', m.escenas.join(' ')].join(',')));
  return `${['fecha,km_desde,km_hasta,comunas,verde_pct,escenas', ...filas].join('\n')}\n`;
}
