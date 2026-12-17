'use client';

import { useEffect, useState } from 'react';
import { STATUS_TONE_CLASS, type LayerStatusMessage } from '@/lib/layer-status';

/** One active remote layer whose state deserves a line over the map. */
export interface MapLayerNotice {
  /** Stable layer id (React key). */
  id: string;
  /** Short layer name shown before the message («Zonificación PRC»). */
  label: string;
  message: LayerStatusMessage;
  /** Lifecycle kind, part of the key: a new state remounts its line. */
  kind: string;
}

/** Above this many lines the stack collapses into one summary button. */
const MAX_LINES = 3;
/** A fast answer never shows its «consultando…» line. */
const LOADING_DELAY_MS = 400;

function NoticeLine({ notice, onRetry }: { notice: MapLayerNotice; onRetry: () => void }) {
  const delayed = notice.kind === 'loading';
  const [shown, setShown] = useState(!delayed);
  useEffect(() => {
    if (!delayed) return;
    const timer = window.setTimeout(() => setShown(true), LOADING_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [delayed]);
  if (!shown) return null;

  const error = notice.message.tone === 'error';
  return (
    // Opaque backdrop on the outer box, translucent tone on the inner one:
    // two `bg-*` utilities on one element would fight over the cascade.
    <div className="pointer-events-auto max-w-full rounded-full bg-[var(--background)] shadow-lg">
    <div
      role={error ? 'alert' : 'status'}
      title={notice.message.text}
      className={`flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.7rem] leading-tight ${STATUS_TONE_CLASS[notice.message.tone]}`}
    >
      <span aria-hidden="true" className={`font-bold ${delayed ? 'inline-block animate-pulse' : ''}`}>
        {notice.message.icon}
      </span>
      <span className="min-w-0 truncate">
        <strong className="font-semibold">{notice.label}</strong> · {notice.message.short}
      </span>
      {error && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-0.5 shrink-0 rounded-full border border-current px-1.5 font-semibold hover:bg-red-500/15 focus-visible:outline-2"
        >
          Reintentar
        </button>
      )}
    </div>
    </div>
  );
}

/**
 * State of the active remote layers, over the map: one compact line per layer
 * that is loading, needs more zoom, is paused by our rate limit or failed.
 * Before this, those states lived only inside the layer panel, so a failed
 * service looked like an empty map. Texts come from `statusMessage`
 * (`src/lib/layer-status.ts`), the same ones the catalogue row shows.
 *
 * It is plain DOM over the map container, outside every Leaflet pane, so the
 * PNG export (which composes tiles and panes) never captures it.
 */
export function MapLayerStatus({
  notices,
  onRetry,
  onOpenLayers,
}: {
  notices: MapLayerNotice[];
  /** Re-requests every remote layer whose last request failed. */
  onRetry: () => void;
  /** Opens the layer panel, where each row shows its full notice. */
  onOpenLayers: () => void;
}) {
  if (notices.length === 0) return null;

  const content =
    notices.length > MAX_LINES ? (
      <span className="pointer-events-auto rounded-full bg-[var(--background)] shadow-lg">
      <button
        type="button"
        onClick={onOpenLayers}
        className={`rounded-full border px-3 py-1 text-[0.7rem] font-medium focus-visible:outline-2 ${
          STATUS_TONE_CLASS[notices.some((n) => n.message.tone === 'error') ? 'error' : 'info']
        }`}
      >
        {notices.length} capas con avisos
        {notices.some((n) => n.message.tone === 'error')
          ? ` (${notices.filter((n) => n.message.tone === 'error').length} sin respuesta)`
          : ''}{' '}
        · ver en Capas
      </button>
      </span>
    ) : (
      notices.map((notice) => <NoticeLine key={`${notice.id}:${notice.kind}`} notice={notice} onRetry={onRetry} />)
    );

  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute bottom-24 left-1/2 md:bottom-10 z-(--z-map-overlay) flex w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 flex-col items-center gap-1"
    >
      {content}
    </div>
  );
}
