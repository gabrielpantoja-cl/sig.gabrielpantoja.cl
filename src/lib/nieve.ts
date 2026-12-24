/**
 * Capítulo «La nieve» del piloto Mapocho: tipos y cálculos puros del gráfico.
 * Los datos salen de `public/data/mapocho-nieve.json` (`data:build:mapocho`).
 */

export interface PuntoNieve {
  /** YYYY-MM-DD */
  fecha: string;
  /** % de lo visto cubierto de nieve o hielo (NDSI). */
  nieve: number;
  /** % del recuadro visto sin nube. */
  valido: number;
  satelite: string;
  escena: string;
}

export interface CuadroNieve {
  anio: number;
  fecha: string;
  nieve: number;
  /** Ruta pública del WebP. */
  src: string;
  width: number;
  height: number;
}

/** Sobre estos días sin fecha clara la línea se corta: no se inventa el tramo. */
export const MAX_DIAS_SIN_DATO = 45;

/** Posición en un año común de 365 días, para superponer años: el 29-feb cae
 *  sobre el 1-mar y el resto de las fechas calza entre años. */
export function diaDelAnio(fecha: string): number {
  const [, m, d] = fecha.split('-').map(Number);
  return Math.round((Date.UTC(2001, m - 1, d) - Date.UTC(2001, 0, 1)) / 86_400_000);
}

export function porAnio(serie: readonly PuntoNieve[]): Map<number, PuntoNieve[]> {
  const anios = new Map<number, PuntoNieve[]>();
  for (const p of serie) {
    const anio = Number(p.fecha.slice(0, 4));
    const lista = anios.get(anio);
    if (lista) lista.push(p);
    else anios.set(anio, [p]);
  }
  return anios;
}

/** Tramos continuos de un año: se corta donde faltan más de `maxDias`. */
export function tramos(puntos: readonly PuntoNieve[], maxDias = MAX_DIAS_SIN_DATO): PuntoNieve[][] {
  const salida: PuntoNieve[][] = [];
  for (const p of puntos) {
    const actual = salida.at(-1);
    const previo = actual?.at(-1);
    if (actual && previo && diaDelAnio(p.fecha) - diaDelAnio(previo.fecha) <= maxDias) actual.push(p);
    else salida.push([p]);
  }
  return salida;
}

/** Fecha medida más cercana a un día del año, o `null` si queda lejos. */
export function masCercano(
  puntos: readonly PuntoNieve[],
  dia: number,
  maxDias = 15,
): PuntoNieve | null {
  let mejor: PuntoNieve | null = null;
  let distancia = maxDias;
  for (const p of puntos) {
    const d = Math.abs(diaDelAnio(p.fecha) - dia);
    if (d <= distancia) {
      mejor = p;
      distancia = d;
    }
  }
  return mejor;
}

/** Porcentaje con espacio duro: el signo no queda solo en otra línea. */
export const pct = (v: number): string =>
  `${v.toLocaleString('es-CL', { maximumFractionDigits: 1 })}\u00A0%`;

/** CSV para Excel en español: BOM, `;` y coma decimal. */
export function nieveCsv(serie: readonly PuntoNieve[]): string {
  const num = (v: number) => String(v).replace('.', ',');
  const filas = serie.map((p) => [p.fecha, num(p.nieve), num(p.valido), p.satelite, p.escena].join(';'));
  return `\uFEFF${['fecha;nieve_pct;recuadro_visto_pct;satelite;escena', ...filas].join('\r\n')}\r\n`;
}
