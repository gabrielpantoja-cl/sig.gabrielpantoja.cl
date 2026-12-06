'use client';

import { useCallback, useEffect, useRef } from 'react';
import { DEFAULT_BASEMAP_ID } from '@/lib/basemap';
import { DESTINO_DEFAULT, HEXBIN_MIN_N_DEFAULT, HEXBIN_UNIDAD_DEFAULT } from '@/lib/hexbins';
import {
  serializePermalink,
  type PermalinkDefaults,
  type PermalinkState,
  type PermalinkView,
} from '@/lib/permalink';
import { RELIEVE_DEFAULT_MODO } from '@/lib/relieve';
import { recordarVista } from '@/lib/vista-sesion';

/** Valores que no se escriben en la URL (ver `serializePermalink`). */
export const PERMALINK_DEFAULTS: PermalinkDefaults = {
  basemap: DEFAULT_BASEMAP_ID,
  bioclima: 'precipitation',
  relieve: RELIEVE_DEFAULT_MODO,
  destino: DESTINO_DEFAULT,
  minN: HEXBIN_MIN_N_DEFAULT,
  unidad: HEXBIN_UNIDAD_DEFAULT,
};

/** Espera tras el último cambio antes de reescribir la URL. */
const WRITE_DELAY_MS = 400;

/**
 * Mantiene la URL al día con la vista del SIG. Usa `history.replaceState`
 * (no `pushState`): mover el mapa no debe llenar el historial, y «Atrás»
 * sigue llevando a la página anterior. La escritura espera a que el usuario
 * se detenga; `flush()` la fuerza, para que «Compartir» nunca copie una URL
 * atrasada. Cada escritura se recuerda en `lib/vista-sesion.ts`, y al
 * desmontar (ir a `/terminos`) se fuerza: volver al mapa repone esta vista.
 *
 * `state` es todo menos el encuadre; el encuadre llega por `onViewChange`
 * desde MapView en cada `moveend`, sin pasar por el estado de React (re-
 * renderizar la página entera en cada paneo no aporta nada).
 */
export function usePermalinkSync(
  state: Omit<PermalinkState, 'view'>,
  initialView: PermalinkView | null,
): { onViewChange: (view: PermalinkView) => void; flush: () => void } {
  const stateRef = useRef(state);
  const viewRef = useRef(initialView);
  const timer = useRef(0);

  /** Recuerda la vista vigente y devuelve su query (sin `?`). */
  const recordar = useCallback(() => {
    const qs = serializePermalink({ ...stateRef.current, view: viewRef.current }, PERMALINK_DEFAULTS);
    recordarVista(qs ? `?${qs}` : '');
    return qs;
  }, []);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const qs = recordar();
    const { pathname, search, hash } = window.location;
    const next = `${pathname}${qs ? `?${qs}` : ''}${hash}`;
    if (next !== `${pathname}${search}${hash}`) window.history.replaceState(null, '', next);
  }, [recordar]);

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, WRITE_DELAY_MS);
  }, [flush]);

  useEffect(() => {
    stateRef.current = state;
    schedule();
  }, [state, schedule]);

  // Al desmontar solo se recuerda, sin tocar la URL: a esa altura la
  // navegación ya puede haber cambiado `location` a la otra página.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      recordar();
    },
    [recordar],
  );

  const onViewChange = useCallback(
    (view: PermalinkView) => {
      viewRef.current = view;
      schedule();
    },
    [schedule],
  );

  return { onViewChange, flush };
}
