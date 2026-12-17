import { describe, expect, it } from 'vitest';
import { statusMessage, statusNeedsMapNotice } from '@/lib/layer-status';

describe('statusMessage', () => {
  it('idle has no message', () => {
    expect(statusMessage({ kind: 'idle' }, 'MINVU')).toBeNull();
  });

  it('names the service and operation of a failed export', () => {
    const msg = statusMessage({ kind: 'error', service: 'MINVU · IPT', operation: 'export' }, 'MINVU');
    expect(msg?.tone).toBe('error');
    expect(msg?.text).toContain('MINVU · IPT (operación export)');
    expect(msg?.short).toBe('MINVU no responde');
  });

  it('falls back to the given service name when the status has none (NDVI)', () => {
    const msg = statusMessage({ kind: 'error' }, 'Sentinel-2', 'Earth Search');
    expect(msg?.text).toContain('Earth Search.');
    expect(msg?.text).not.toContain('operación');
  });

  it('rate limit is our own pause, never the agency failing', () => {
    const msg = statusMessage({ kind: 'rate-limited', retryIn: 12 }, 'CIREN');
    expect(msg?.tone).not.toBe('error');
    expect(msg?.text).toContain('12 s');
  });

  it('formats the NDVI scene date as dd-mm-aaaa', () => {
    expect(statusMessage({ kind: 'ready', fecha: '2026-12-01' }, 'Sentinel-2')?.text).toContain('01-12-2026');
    expect(statusMessage({ kind: 'ready', fecha: null }, 'Sentinel-2')?.tone).toBe('info');
  });

  it('zoom-required says which zoom', () => {
    expect(statusMessage({ kind: 'zoom-required', minZoom: 12 }, 'MINVU')?.short).toContain('12');
  });
});

describe('statusNeedsMapNotice', () => {
  it('only for loading, zoom, rate limit and error', () => {
    expect(statusNeedsMapNotice({ kind: 'idle' })).toBe(false);
    expect(statusNeedsMapNotice({ kind: 'ready' })).toBe(false);
    expect(statusNeedsMapNotice({ kind: 'loading' })).toBe(true);
    expect(statusNeedsMapNotice({ kind: 'zoom-required', minZoom: 8 })).toBe(true);
    expect(statusNeedsMapNotice({ kind: 'rate-limited', retryIn: 3 })).toBe(true);
    expect(statusNeedsMapNotice({ kind: 'error' })).toBe(true);
  });
});
