'use client';

import {
  PREFERENCIAS_DEFECTO,
  PREFERENCIAS_STORAGE_KEY,
  validarPreferencias,
  type PreferenciasMapa,
} from '@/lib/preferencias-mapa';

/**
 * Preferencias del mapa como *external store* para `useSyncExternalStore`. El
 * porqué (hidratación, renders en cascada) está en `basemap-store.ts`. El
 * objeto cacheado se reemplaza solo al cambiar: `getSnapshot` debe devolver la
 * misma referencia entre renders.
 */

let cached: PreferenciasMapa | null = null;
const listeners = new Set<() => void>();

export function getPreferenciasSnapshot(): PreferenciasMapa {
  if (cached !== null) return cached;
  try {
    cached = validarPreferencias(JSON.parse(window.localStorage.getItem(PREFERENCIAS_STORAGE_KEY) ?? 'null'));
  } catch {
    // Almacenamiento bloqueado o JSON corrupto: rigen los valores por defecto.
    cached = { ...PREFERENCIAS_DEFECTO };
  }
  return cached;
}

export const getPreferenciasServerSnapshot = (): PreferenciasMapa => PREFERENCIAS_DEFECTO;

export function subscribePreferencias(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function setPreferencias(cambio: Partial<PreferenciasMapa>): void {
  cached = validarPreferencias({ ...getPreferenciasSnapshot(), ...cambio });
  try {
    window.localStorage.setItem(PREFERENCIAS_STORAGE_KEY, JSON.stringify(cached));
  } catch {
    // Sin poder guardar, la preferencia vale igual durante esta sesión.
  }
  for (const listener of listeners) listener();
}

export const restablecerPreferencias = (): void => setPreferencias(PREFERENCIAS_DEFECTO);
