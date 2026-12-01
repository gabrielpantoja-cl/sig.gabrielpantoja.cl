/**
 * Formatos de las cifras de la ficha del predio. Los comparten el panel y el
 * anexo PDF: la misma cifra se lee igual y en la misma unidad en los dos.
 */

export const ha = (v: number): string =>
  `${v.toLocaleString('es-CL', { maximumFractionDigits: v < 10 ? 2 : 1 })} ha`;

export const pct = (v: number): string =>
  `${v.toLocaleString('es-CL', { maximumFractionDigits: v < 1 ? 2 : 0 })} %`;

export const clp = (v: number | null): string =>
  v === null ? '—' : `$${Math.round(v).toLocaleString('es-CL')}`;

/**
 * $/m² como lo lee un tasador: en suelo agrícola el número útil es $/ha. La
 * unidad la fija la mediana de la fila, así P25 y P75 se leen en la misma.
 */
export const porHa = (mediana: number | null): boolean => mediana !== null && mediana < 10_000;

export const ppm2 = (v: number | null, enHa: boolean): string =>
  v === null ? '—' : enHa ? `${clp(v * 10_000)}/ha` : `${clp(v)}/m²`;
