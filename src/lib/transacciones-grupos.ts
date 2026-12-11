import { parseDestinos } from '@/lib/destinos';

/**
 * Agrupamiento de la capa de transacciones (anillos), sin Leaflet: testeable
 * en Node. Contrato de teselas en `docs/teselas-transacciones.md`.
 *
 * - Bajo z12 el `.pmtiles` trae grupos ya contados por el publicador (capa
 *   `grupos`: `n`, `comuna` y los pares `destino:año:conteo`). Con ellos los
 *   filtros de comuna, destino y año son exactos sin consultar la base; los de
 *   monto, superficie, fecha, predio y ROL no, y el mapa lo avisa.
 * - Desde z12 las teselas traen todos los puntos y se agrupan aquí.
 *
 * Posiciones en Web Mercator normalizado (`X`, `Y` en 0..1), así una sola
 * coordenada sirve a cualquier zoom: píxel global = `X · 256 · 2^z`.
 */

/** Desde este zoom las teselas traen cada punto (capa `alta`). */
export const ZOOM_PUNTOS = 12;
/** Desde este zoom no se agrupa: cada transacción es un punto (como el clúster de antes). */
export const ZOOM_SUELTOS = 18;
/**
 * Celda de agrupamiento en píxeles del zoom entero vigente. 128 divide a 256:
 * cada celda cae entera dentro de UNA tesela, así que un grupo está completo
 * apenas llega su tesela y no cambia al arrastrar el mapa. Da la densidad del
 * clúster anterior (`maxClusterRadius: 65`, grupos de ~130 px).
 */
export const CELDA_PX = 128;
/** Dos grupos de celdas vecinas a menos de esto se funden (evita anillos encimados: el mayor mide 56 px). */
export const FUSION_PX = 64;

/* ---------- Teselas: posición y buffer ---------- */

/**
 * Punto de una tesela MVT → Mercator normalizado. Las teselas repiten en su
 * `buffer` los puntos de las vecinas (coordenadas fuera de `[0, extent)`):
 * contarlos inflaría los anillos de borde, así que se descartan (`null`). El
 * mismo punto queda contado una sola vez, en la tesela que lo contiene.
 */
export function posicionEnTesela(
  z: number, x: number, y: number,
  gx: number, gy: number, extent: number,
): { X: number; Y: number } | null {
  if (!(gx >= 0 && gx < extent && gy >= 0 && gy < extent)) return null;
  const n = 2 ** z;
  return { X: (x + gx / extent) / n, Y: (y + gy / extent) / n };
}

/** Une los puntos de varias teselas sin repetir `id` (red de seguridad además del corte por buffer). */
export function unirSinDuplicar<T extends { id: string }>(teselas: Iterable<readonly T[]>): T[] {
  const vistos = new Set<string>();
  const out: T[] = [];
  for (const puntos of teselas) {
    for (const p of puntos) {
      if (vistos.has(p.id)) continue;
      vistos.add(p.id);
      out.push(p);
    }
  }
  return out;
}

/* ---------- Grupos precalculados (z4–11) ---------- */

export interface Par {
  destino: string | null;
  anio: number | null;
  n: number;
}

/** Grupo precalculado por el publicador: una comuna en una celda. */
export interface GrupoPrecalculado {
  comuna: string;
  n: number;
  pares: Par[];
}

/**
 * `"A:2024:12,H:2025:4,:2023:1,W::2"` → pares. Destino o año vacíos son
 * `null` (la transacción no lo tiene). Un trozo mal formado devuelve `null`
 * entero: un conteo a medias sería un conteo falso.
 */
export function parsePares(raw: string): Par[] | null {
  if (raw === '') return [];
  const out: Par[] = [];
  for (const trozo of raw.split(',')) {
    const partes = trozo.split(':');
    if (partes.length !== 3) return null;
    const [d, a, c] = partes;
    if (d !== '' && !/^[A-Z]$/.test(d)) return null;
    if (a !== '' && !/^\d{4}$/.test(a)) return null;
    if (!/^\d+$/.test(c)) return null;
    const n = Number(c);
    if (n <= 0) return null;
    out.push({ destino: d === '' ? null : d, anio: a === '' ? null : Number(a), n });
  }
  return out;
}

/** ¿Las propiedades de una feature traen el esquema precalculado? (`.pmtiles` nuevo) */
export function esGrupoPrecalculado(props: Record<string, unknown>): boolean {
  return typeof props.n === 'number' && Number.isInteger(props.n) && props.n > 0 &&
    typeof props.pares === 'string' && typeof props.comuna === 'string';
}

/** Filtros que los grupos precalculados no pueden aplicar, con el nombre que lee el usuario. */
const INEXACTOS: [string[], string][] = [
  [['monto_min', 'monto_max', 'uf_min', 'uf_max'], 'monto'],
  [['sup_min', 'sup_max'], 'superficie'],
  [['fecha_desde', 'fecha_hasta'], 'fecha'],
  [['predio'], 'predio'],
  [['rol'], 'ROL'],
];

/** Nombres de los filtros activos que bajo z12 no se pueden aplicar exactos. */
export function filtrosInexactos(qs: string): string[] {
  const sp = new URLSearchParams(qs);
  return INEXACTOS
    .filter(([claves]) => claves.some((k) => (sp.get(k) ?? '').trim() !== ''))
    .map(([, nombre]) => nombre);
}

/** «monto», «monto o superficie», «monto, fecha o ROL». */
export function unirNombres(nombres: string[]): string {
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} o ${nombres[nombres.length - 1]}`;
}

/** Aviso discreto bajo z12 cuando hay filtros que solo se aplican desde z12. */
export function avisoFiltrosInexactos(nombres: string[]): string | null {
  if (nombres.length === 0) return null;
  return `Acerca el mapa (zoom ${ZOOM_PUNTOS}+) para aplicar el filtro exacto de ${unirNombres(nombres)}`;
}

/** Aviso con un `.pmtiles` sin grupos (bajo z12 solo hay una muestra). */
export const AVISO_MUESTRA = `Bajo zoom ${ZOOM_PUNTOS} se ve una muestra: acerca el mapa para ver todas las transacciones del filtro`;

function num(sp: URLSearchParams, k: string): number | null {
  const v = sp.get(k);
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Conteo de un grupo precalculado bajo los filtros de comuna, destinos y año
 * (las mismas reglas de `predicadoFiltros`: el año es el de la fecha efectiva;
 * sin destino o sin año no entra en un filtro de ese campo). Los filtros
 * inexactos se ignoran aquí y se avisan aparte. `null` = sin filtros: vale `n`.
 */
export function contadorGrupos(qs: string): ((g: GrupoPrecalculado) => number) | null {
  const sp = new URLSearchParams(qs);
  const comuna = sp.get('comuna');
  const filtraComuna = !!comuna && comuna !== 'todas';
  const destinos = new Set(parseDestinos(sp.get('destinos')));
  const anioMin = num(sp, 'anio_min');
  const anioMax = num(sp, 'anio_max');
  const filtraAnio = anioMin != null || anioMax != null;
  if (!filtraComuna && destinos.size === 0 && !filtraAnio) return null;
  return (g) => {
    if (filtraComuna && g.comuna !== comuna) return 0;
    if (destinos.size === 0 && !filtraAnio) return g.n;
    let n = 0;
    for (const p of g.pares) {
      if (destinos.size > 0 && (p.destino == null || !destinos.has(p.destino))) continue;
      if (filtraAnio && (p.anio == null || (anioMin != null && p.anio < anioMin) || (anioMax != null && p.anio > anioMax))) continue;
      n += p.n;
    }
    return n;
  };
}

/* ---------- Agrupamiento en pantalla ---------- */

export interface Item<R> {
  X: number;
  Y: number;
  /** Transacciones que representa (1 un punto; `n` filtrado un grupo precalculado). */
  peso: number;
  ref: R;
}

export interface Grupo<R> {
  /** Centroide ponderado (Mercator normalizado). */
  X: number;
  Y: number;
  n: number;
  refs: R[];
  minX: number; minY: number; maxX: number; maxY: number;
}

/**
 * Agrupa en una grilla FIJA de `CELDA_PX` del zoom entero `zi` (anclada al
 * mundo, no a la pantalla: el mismo grupo sale igual con cualquier encuadre) y
 * funde los grupos de celdas vecinas cuyos centroides quedan a menos de
 * `FUSION_PX`, del más grande al más chico, en orden determinista.
 */
export function agrupar<R>(items: readonly Item<R>[], zi: number): Grupo<R>[] {
  const escala = 256 * 2 ** zi;
  const celdas = new Map<string, Grupo<R> & { cx: number; cy: number; sx: number; sy: number }>();
  for (const it of items) {
    if (it.peso <= 0) continue;
    const cx = Math.floor((it.X * escala) / CELDA_PX);
    const cy = Math.floor((it.Y * escala) / CELDA_PX);
    const k = `${cx},${cy}`;
    let g = celdas.get(k);
    if (!g) {
      g = { X: 0, Y: 0, n: 0, refs: [], minX: it.X, minY: it.Y, maxX: it.X, maxY: it.Y, cx, cy, sx: 0, sy: 0 };
      celdas.set(k, g);
    }
    g.n += it.peso;
    g.sx += it.X * it.peso;
    g.sy += it.Y * it.peso;
    g.refs.push(it.ref);
    if (it.X < g.minX) g.minX = it.X;
    if (it.Y < g.minY) g.minY = it.Y;
    if (it.X > g.maxX) g.maxX = it.X;
    if (it.Y > g.maxY) g.maxY = it.Y;
  }
  for (const g of celdas.values()) {
    g.X = g.sx / g.n;
    g.Y = g.sy / g.n;
  }

  const orden = [...celdas.values()].sort((a, b) => b.n - a.n || a.cy - b.cy || a.cx - b.cx);
  const fundidos = new Set<string>();
  const umbral = FUSION_PX / escala;
  const out: Grupo<R>[] = [];
  for (const a of orden) {
    const ka = `${a.cx},${a.cy}`;
    if (fundidos.has(ka)) continue;
    fundidos.add(ka);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const kb = `${a.cx + dx},${a.cy + dy}`;
        const b = celdas.get(kb);
        if (!b || fundidos.has(kb)) continue;
        if (Math.hypot(a.X - b.X, a.Y - b.Y) >= umbral) continue;
        fundidos.add(kb);
        const n = a.n + b.n;
        a.X = (a.X * a.n + b.X * b.n) / n;
        a.Y = (a.Y * a.n + b.Y * b.n) / n;
        a.n = n;
        for (const r of b.refs) a.refs.push(r);
        a.minX = Math.min(a.minX, b.minX);
        a.minY = Math.min(a.minY, b.minY);
        a.maxX = Math.max(a.maxX, b.maxX);
        a.maxY = Math.max(a.maxY, b.maxY);
      }
    }
    out.push({ X: a.X, Y: a.Y, n: a.n, refs: a.refs, minX: a.minX, minY: a.minY, maxX: a.maxX, maxY: a.maxY });
  }
  return out;
}

/** Texto del tooltip: «1 transacción», «1.234 transacciones». */
export function textoConteo(n: number): string {
  return n === 1 ? '1 transacción' : `${n.toLocaleString('es-CL')} transacciones`;
}
