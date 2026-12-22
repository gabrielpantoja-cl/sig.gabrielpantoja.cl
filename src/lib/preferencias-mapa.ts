/**
 * Preferencias de visualización del mapa: catálogo cerrado de opciones, valores
 * por defecto y validación de lo guardado. Son del dispositivo (`localStorage`,
 * ver `preferencias-store.ts`): no viajan en el permalink ni a la API.
 */

import type { TextoEtiqueta } from '@/lib/kml-etiquetas';

export type TamanoEtiqueta = 'chico' | 'mediano' | 'grande';
/** `pin`: como Google Earth. `ninguno`: solo la etiqueta (un punto sin
 *  etiqueta a la vista conserva el círculo: ningún dato desaparece). */
export type SimboloKml = 'pin' | 'circulo' | 'ninguno';
export type LecturaCoordenadas = 'todas' | 'decimales' | 'sexagesimales' | 'utm';

export interface PreferenciasMapa {
  etiquetaTexto: TextoEtiqueta;
  etiquetaTamano: TamanoEtiqueta;
  /** Dibujar las etiquetas aunque se pisen (con el mismo tope). */
  etiquetaTodas: boolean;
  simboloKml: SimboloKml;
  rotulosSatelite: boolean;
  coordenadas: LecturaCoordenadas;
}

export const PREFERENCIAS_STORAGE_KEY = 'sig-preferencias-mapa';

export const PREFERENCIAS_DEFECTO: Readonly<PreferenciasMapa> = {
  etiquetaTexto: 'numero',
  etiquetaTamano: 'mediano',
  etiquetaTodas: false,
  simboloKml: 'pin',
  rotulosSatelite: true,
  coordenadas: 'todas',
};

export const ETIQUETA_PX: Record<TamanoEtiqueta, number> = { chico: 12, mediano: 15, grande: 19 };

/** Valores admitidos por campo. `satisfies` obliga a cubrir uno nuevo. */
const OPCIONES = {
  etiquetaTexto: ['numero', 'completo'],
  etiquetaTamano: ['chico', 'mediano', 'grande'],
  etiquetaTodas: [true, false],
  simboloKml: ['pin', 'circulo', 'ninguno'],
  rotulosSatelite: [true, false],
  coordenadas: ['todas', 'decimales', 'sexagesimales', 'utm'],
} as const satisfies { [K in keyof PreferenciasMapa]: readonly PreferenciasMapa[K][] };

/** Completa y valida campo a campo: un valor corrupto o de otra versión cae a
 *  su defecto sin arrastrar a los demás. */
export function validarPreferencias(raw: unknown): PreferenciasMapa {
  const r = (raw != null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const leer = <K extends keyof PreferenciasMapa>(k: K): PreferenciasMapa[K] =>
    (OPCIONES[k] as readonly unknown[]).includes(r[k])
      ? (r[k] as PreferenciasMapa[K])
      : PREFERENCIAS_DEFECTO[k];
  return {
    etiquetaTexto: leer('etiquetaTexto'),
    etiquetaTamano: leer('etiquetaTamano'),
    etiquetaTodas: leer('etiquetaTodas'),
    simboloKml: leer('simboloKml'),
    rotulosSatelite: leer('rotulosSatelite'),
    coordenadas: leer('coordenadas'),
  };
}

export const sonPorDefecto = (p: PreferenciasMapa): boolean =>
  (Object.keys(PREFERENCIAS_DEFECTO) as (keyof PreferenciasMapa)[]).every(
    (k) => p[k] === PREFERENCIAS_DEFECTO[k],
  );
