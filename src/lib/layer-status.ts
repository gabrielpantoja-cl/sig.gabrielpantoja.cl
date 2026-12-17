/**
 * Textos del estado de una capa remota por viewport, compartidos por el aviso
 * bajo su fila del catálogo (`LayersControl`) y por la pila de avisos sobre el
 * mapa (`MapLayerStatus`). Puro y testeado: los dos lugares no pueden contar
 * cosas distintas de la misma capa.
 */
import type { RemoteRasterStatus } from '@/lib/remote-raster';
import type { NdviVisualEstado } from '@/lib/ndvi-visual';

export type LayerStatusTone = 'info' | 'progress' | 'ok' | 'error';

export interface LayerStatusMessage {
  tone: LayerStatusTone;
  icon: string;
  /** Texto completo, para la fila del catálogo. */
  text: string;
  /** Texto corto, para el aviso sobre el mapa (lleva el nombre de la capa delante). */
  short: string;
}

/** Estado de cualquier capa remota: el genérico o el del NDVI. */
export type AnyRemoteStatus = RemoteRasterStatus | NdviVisualEstado;

/**
 * Mensaje de un estado. `provider` nombra al organismo («MINVU», «CIREN»);
 * `service` es el nombre largo del servicio cuando el estado no lo trae (NDVI).
 * `idle` no tiene mensaje.
 */
export function statusMessage(
  status: AnyRemoteStatus,
  provider: string,
  service: string = provider,
): LayerStatusMessage | null {
  switch (status.kind) {
    case 'idle':
      return null;
    case 'zoom-required':
      return {
        tone: 'info',
        icon: '↗',
        text: `Acerca el mapa hasta zoom ${status.minZoom} o superior para solicitar la cobertura.`,
        short: `acerca a zoom ${status.minZoom} para verla`,
      };
    case 'loading':
      return {
        tone: 'progress',
        icon: '◌',
        text: `Consultando la cobertura oficial de ${provider}…`,
        short: `consultando ${provider}…`,
      };
    case 'ready':
      if ('fecha' in status) {
        if (status.fecha === null) {
          return {
            tone: 'info',
            icon: '○',
            text: 'Sin escenas despejadas en esta vista: el raster queda transparente y se ve el mapa base.',
            short: 'sin escenas despejadas en esta vista',
          };
        }
        const fecha = status.fecha.split('-').reverse().join('-');
        return { tone: 'ok', icon: '✓', text: `Escena del ${fecha} en esta vista.`, short: `escena del ${fecha}` };
      }
      return { tone: 'ok', icon: '✓', text: `${provider} operativo en esta vista.`, short: 'operativo' };
    case 'rate-limited':
      // El límite de consultas del propio SIG: el organismo está bien.
      return {
        tone: 'progress',
        icon: '⏸',
        text: `Pausa breve: demasiadas consultas seguidas. La capa se recarga sola en ${status.retryIn} s.`,
        short: `pausa breve, se recarga en ${status.retryIn} s`,
      };
    case 'error': {
      const name = ('service' in status && status.service) || service;
      const op = 'operation' in status ? ` (operación ${status.operation})` : '';
      return {
        tone: 'error',
        icon: '!',
        text: `Servicio sin respuesta: ${name}${op}. Se reintentará al mover el mapa o al reactivar la capa.`,
        short: `${provider} no responde`,
      };
    }
  }
}

/** True para los estados que merecen un aviso sobre el mapa (no `ready`/`idle`). */
export function statusNeedsMapNotice(status: AnyRemoteStatus): boolean {
  return status.kind === 'loading' || status.kind === 'zoom-required'
    || status.kind === 'rate-limited' || status.kind === 'error';
}

/** Clases de Tailwind de cada tono: una sola tabla para fila y mapa. */
export const STATUS_TONE_CLASS: Record<LayerStatusTone, string> = {
  info: 'border-sky-500/25 bg-sky-500/10 text-sky-800 dark:text-sky-200',
  progress: 'border-amber-500/25 bg-amber-500/10 text-amber-900 dark:text-amber-100',
  ok: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100',
  error: 'border-red-500/30 bg-red-500/10 text-red-800 dark:text-red-200',
};
