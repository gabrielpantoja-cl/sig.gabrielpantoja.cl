'use client';

import { KML_MAX_FILE_MB } from '@/lib/kml';
import type { KmlImportAviso } from '@/hooks/useKmlLayers';

const fmtInt = (v: number): string => v.toLocaleString('es-CL');

/**
 * Lo que se ve sobre el mapa al importar capas propias:
 * - mientras se arrastran archivos: el marco «Suelta aquí tus KML / KMZ»;
 * - mientras se procesan: «Importando…» (un KMZ grande tarda un momento);
 * - al terminar: qué capas entraron y qué archivos se rechazaron.
 * El marco no captura eventos (`pointer-events-none`): el soltar lo recibe
 * `useFileDrop` en la ventana. Los nombres son texto del usuario y van como
 * nodos de texto de React, nunca como HTML.
 */
export function KmlDropOverlay({
  arrastrando,
  importando,
  aviso,
  onDescartar,
}: {
  arrastrando: boolean;
  importando: number;
  aviso: KmlImportAviso | null;
  onDescartar: () => void;
}) {
  return (
    <>
      {arrastrando && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 z-(--z-map-popover) flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-[1px] animate-[panel-in_140ms_ease-out]"
        >
          <div className="rounded-lg border border-border bg-[var(--background)]/95 px-5 py-4 text-center shadow-xl">
            <p className="text-sm font-semibold text-[var(--foreground)]">
              Suelta aquí tus archivos KML / KMZ
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Máx. {KML_MAX_FILE_MB} MB cada uno. Se procesan en tu navegador; no se suben a
              ningún servidor.
            </p>
          </div>
        </div>
      )}

      {importando > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute bottom-32 left-1/2 z-(--z-map-overlay) -translate-x-1/2 whitespace-nowrap rounded-full border border-border bg-[var(--background)]/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur"
        >
          <span aria-hidden="true" className="mr-1 inline-block animate-pulse">◌</span>
          Importando {importando === 1 ? 'archivo' : `${importando} archivos`}…
        </div>
      )}

      {importando === 0 && aviso && (
        <div
          key={aviso.key}
          role={aviso.errores.length ? 'alert' : 'status'}
          aria-live="polite"
          className={`absolute bottom-32 left-1/2 z-(--z-map-overlay) w-[min(28rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border bg-[var(--background)]/95 px-3 py-2 text-xs leading-snug shadow-lg backdrop-blur animate-[panel-in_140ms_ease-out] ${
            aviso.errores.length ? 'border-red-500/35' : 'border-primary/60'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {aviso.importadas.map((c, i) => (
                <p key={i} className="truncate">
                  <span aria-hidden="true" className="mr-1 text-primary">✓</span>
                  <strong>{c.nombre}</strong> · {fmtInt(c.entidades)}{' '}
                  {c.entidades === 1 ? 'entidad' : 'entidades'}
                </p>
              ))}
              {aviso.errores.map((m, i) => (
                <p key={`e${i}`} className="text-red-800 dark:text-red-200">
                  {m}
                </p>
              ))}
            </div>
            <button
              type="button"
              onClick={onDescartar}
              aria-label="Cerrar el aviso de importación"
              className="-mr-1 -mt-1 rounded px-1.5 text-base leading-none opacity-60 hover:opacity-100"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}
