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

interface CuadroJson {
  fecha: string;
  nieveNdsi: number;
  archivo: string;
  width: number;
  height: number;
}

/** `public/data/mapocho-nieve.json` tal como lo escribe el script. */
export interface ArchivoNieve {
  serie: { fecha: string; nieveNdsi: number; valido: number; satelite: string; escenas: string[] }[];
  cuadros: CuadroJson[];
  video: CuadroJson[];
}

export interface DatosNieve {
  serie: PuntoNieve[];
  /** Un cuadro por año, a fines de noviembre. */
  cuadros: CuadroNieve[];
  /** Todas las fechas despejadas del último año. */
  video: CuadroNieve[];
}

const aCuadro = (c: CuadroJson): CuadroNieve => ({
  anio: Number(c.fecha.slice(0, 4)),
  fecha: c.fecha,
  nieve: c.nieveNdsi,
  src: `/data/${c.archivo}`,
  width: c.width,
  height: c.height,
});

export const leerNieve = (datos: ArchivoNieve): DatosNieve => ({
  serie: datos.serie.map((p) => ({
    fecha: p.fecha,
    nieve: p.nieveNdsi,
    valido: p.valido,
    satelite: p.satelite,
    escena: p.escenas.join('+'),
  })),
  cuadros: datos.cuadros.map(aCuadro),
  video: datos.video.map(aCuadro),
});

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

/** Atributo `d` de un año: un trazo por tramo, sin unir los huecos. */
export function trazado(
  puntos: readonly PuntoNieve[],
  x: (dia: number) => number,
  y: (nieve: number) => number,
): string {
  return tramos(puntos)
    .map((t) => t.map((p, i) => `${i ? 'L' : 'M'}${x(diaDelAnio(p.fecha)).toFixed(1)},${y(p.nieve).toFixed(1)}`).join('') + 'h0')
    .join('');
}

/** Días con la misma imagen a partir de los cuales el video avisa del hueco. */
export const DIAS_AVISO_HUECO = 15;

export interface EstadoVideo {
  /** Cuadro en pantalla: siempre el último medido, nunca uno intermedio. */
  indice: number;
  /** Día del año en que va el reloj del video. */
  dia: number;
  /** El reloj lleva más de `DIAS_AVISO_HUECO` días sin una fecha clara. */
  hueco: boolean;
}

/**
 * Dónde va el video del año en `avance` (0 a 1). El reloj corre parejo por el
 * calendario: un mes nublado dura lo mismo que uno despejado y se ve el hueco.
 */
export function estadoVideo(fechas: readonly string[], avance: number): EstadoVideo {
  const dias = fechas.map(diaDelAnio);
  const primero = dias[0];
  const dia = primero + Math.min(1, Math.max(0, avance)) * (dias[dias.length - 1] - primero);
  let indice = 0;
  while (indice < dias.length - 1 && dias[indice + 1] <= dia + 1e-6) indice++;
  return { indice, dia, hueco: dia - dias[indice] > DIAS_AVISO_HUECO };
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
