/**
 * Normas urbanísticas curadas por instrumento. Un archivo por plan en
 * `ipt-normas/`, transcrito a mano desde la ordenanza, con la página y la
 * fecha de revisión. Se une al MINVU por servicio/capa (no por comuna: una
 * comuna puede tener varios planes con códigos de zona iguales).
 */
import type { IptNorma } from '@/lib/ipt';
import temuco from '@/lib/ipt-normas/09101-temuco.json';

type Zona = Omit<IptNorma, 'documento' | 'url' | 'verificado'>;

export const IPT_ORDENANZAS = [temuco];

/** `ZR-5`, `zr 5` y `ZR5` son la misma zona. */
export const normalizarZona = (zona: string): string => zona.toUpperCase().replace(/[^A-Z0-9]/g, '');

const INDICE = new Map<string, Map<string, IptNorma>>(
  IPT_ORDENANZAS.map((o) => [
    o.capaMinvu,
    new Map(
      Object.entries(o.zonas as Record<string, Zona>).map(([zona, norma]) => [
        normalizarZona(zona),
        { ...norma, documento: o.documento, url: o.url, verificado: o.verificado },
      ]),
    ),
  ]),
);

/** `capa` es `Servicio/Nombre_de_subcapa`, p. ej. `PRC_Araucania/PRC_Temuco`. */
export function normaDeZona(capa: string, zona: string | null): IptNorma | null {
  return zona ? (INDICE.get(capa)?.get(normalizarZona(zona)) ?? null) : null;
}

/** Lotes que caben como máximo por superficie: indicativo, no es una cabida. */
export function lotesTeoricos(superficieM2: number, sdpmM2: number): number {
  return sdpmM2 > 0 ? Math.floor(superficieM2 / sdpmM2) : 0;
}
