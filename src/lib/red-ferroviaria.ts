/**
 * Red ferroviaria — Biblioteca del Congreso Nacional (SIIT · Mapas
 * vectoriales). Ejes referenciales de Arica a Chiloé; edición 2019 con el
 * estado de actividad de 2016. No representan la faja vía ni el dominio de EFE.
 */

export interface RedFerroviariaProps {
  /** «SI» | «NO» | null: si el tramo estaba activo en 2016 (no su estado actual). */
  Activ_2016: string | null;
  Largo_Km: number | null;
}

export type ActividadGroup = 'activa' | 'inactiva' | 'sinDato';

export const ACTIVIDAD_GROUPS: Record<
  ActividadGroup,
  { label: string; color: string; weight: number; dashArray?: string }
> = {
  activa: { label: 'Activa en 2016', color: '#5b3a1f', weight: 2.6 },
  inactiva: { label: 'Sin actividad en 2016', color: '#a16207', weight: 2, dashArray: '7 5' },
  sinDato: { label: 'Actividad no informada', color: '#78716c', weight: 1.8, dashArray: '2 5' },
};

export function actividadGroup(value: string | null | undefined): ActividadGroup {
  const v = value?.trim().toUpperCase();
  if (v === 'SI') return 'activa';
  if (v === 'NO') return 'inactiva';
  return 'sinDato';
}

export const RED_FERROVIARIA_COLOR = ACTIVIDAD_GROUPS.activa.color;

export const RED_FERROVIARIA_ATTRIBUTION =
  'Fuente: Biblioteca del Congreso Nacional de Chile · SIIT · Mapas vectoriales (edición 2019)';

export const RED_FERROVIARIA_SOURCE_URL = 'https://www.bcn.cl/siit/mapas_vectoriales/index_html';

export const RED_FERROVIARIA_DISCLAIMER =
  'Ejes referenciales: no representan la faja vía, el dominio de EFE ni servidumbres.';
