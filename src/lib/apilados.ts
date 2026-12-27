import { DESTINO_SII_NAMES } from '@/lib/hexbins';
import type { PuntoConOrigen } from '@/lib/transacciones-manifest';

/**
 * Transacciones apiladas en un mismo punto (un edificio puede tener cientos):
 * filtro, conteos y textos de la lista. Lógica pura; el DOM está en
 * `apilados-popup.ts`.
 */

export const POR_PAGINA = 8;
/** Clave de «sin destino» y «sin fecha» en los filtros. */
export const SIN_DATO = '-';

export interface FiltroApilados {
  /** Código SII, `SIN_DATO` o `null` (todos). */
  destino: string | null;
  /** Año, `SIN_DATO` o `null` (todos). */
  anio: string | null;
}

/** Fecha efectiva: la de escritura y, si falta, la de inscripción (como `/api/*`). */
const fecha = (p: PuntoConOrigen) => p.fechaEscritura ?? p.fechaInscripcion;
const claveDestino = (p: PuntoConOrigen) => p.destino ?? SIN_DATO;
const claveAnio = (p: PuntoConOrigen) => fecha(p)?.slice(0, 4) ?? SIN_DATO;

/** De la más reciente a la más antigua; las sin fecha, al final. */
export function ordenarPorFecha<T extends PuntoConOrigen>(puntos: readonly T[]): T[] {
  return [...puntos].sort((a, b) => (fecha(b) ?? '').localeCompare(fecha(a) ?? ''));
}

export function filtrarApilados<T extends PuntoConOrigen>(puntos: readonly T[], f: FiltroApilados): T[] {
  return puntos.filter(
    (p) =>
      (f.destino === null || claveDestino(p) === f.destino) &&
      (f.anio === null || claveAnio(p) === f.anio),
  );
}

export interface Opcion {
  valor: string;
  texto: string;
  n: number;
}

function contar(puntos: readonly PuntoConOrigen[], clave: (p: PuntoConOrigen) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const p of puntos) m.set(clave(p), (m.get(clave(p)) ?? 0) + 1);
  return [...m];
}

/**
 * Opciones de cada filtro. El conteo de una respeta la otra (elegir 2024 cuenta
 * los destinos de 2024); una opción ya elegida se conserva aunque quede en 0.
 */
export function opcionesApilados(
  puntos: readonly PuntoConOrigen[],
  f: FiltroApilados,
): { destinos: Opcion[]; anios: Opcion[] } {
  const con = (pares: [string, number][], elegida: string | null) =>
    elegida !== null && !pares.some(([v]) => v === elegida) ? [...pares, [elegida, 0] as [string, number]] : pares;
  const destinos = con(contar(filtrarApilados(puntos, { ...f, destino: null }), claveDestino), f.destino);
  const anios = con(contar(filtrarApilados(puntos, { ...f, anio: null }), claveAnio), f.anio);
  return {
    destinos: destinos
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([valor, n]) => ({ valor, n, texto: nombreDestino(valor) })),
    anios: anios
      .sort((a, b) => (a[0] === SIN_DATO ? 1 : b[0] === SIN_DATO ? -1 : b[0].localeCompare(a[0])))
      .map(([valor, n]) => ({ valor, n, texto: valor === SIN_DATO ? 'Sin fecha' : valor })),
  };
}

export function nombreDestino(codigo: string | null): string {
  if (codigo === null || codigo === SIN_DATO) return 'Sin destino';
  return DESTINO_SII_NAMES[codigo] ?? `Destino ${codigo}`;
}

/** «en este edificio» solo si el dato lo dice para todas. */
export function tituloApilados(puntos: readonly PuntoConOrigen[], total: number): string {
  const lugar = puntos.length > 0 && puntos.every((p) => p.origen?.edificio) ? 'este edificio' : 'este punto';
  const n = (v: number) => v.toLocaleString('es-CL');
  return puntos.length === total
    ? `${n(total)} transacciones en ${lugar}`
    : `${n(puntos.length)} de ${n(total)} transacciones`;
}

export function fechaCorta(p: PuntoConOrigen): string {
  const f = fecha(p);
  return f ? `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}` : 's/f';
}

export function montoCorto(p: PuntoConOrigen): string {
  if (p.montoUf != null) return `UF ${Math.round(p.montoUf).toLocaleString('es-CL')}`;
  if (p.monto != null) return `$${Math.round(p.monto).toLocaleString('es-CL')}`;
  return 'sin monto';
}
