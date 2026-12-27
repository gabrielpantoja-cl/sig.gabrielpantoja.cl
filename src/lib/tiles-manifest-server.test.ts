import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { leerManifiestoServidor } from '@/lib/tiles-manifest-server';

const ok = { version: 1, token: '100.20261227', count: 100, file: 'transacciones-100.20261227.pmtiles' };

describe('leerManifiestoServidor', () => {
  const registro = vi.spyOn(console, 'error');
  beforeEach(() => {
    registro.mockReset().mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('entrega el manifiesto válido sin registrar nada', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(ok)));
    expect((await leerManifiestoServidor(30))?.count).toBe(100);
    expect(registro).not.toHaveBeenCalled();
  });

  it('registra el código HTTP cuando lo rechazan', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403, headers: { 'cf-mitigated': 'challenge' } })));
    expect(await leerManifiestoServidor(30)).toBeNull();
    expect(String(registro.mock.calls[0][0])).toMatch(/403.*cf-mitigated=challenge/);
  });

  it('registra la falla de red y el manifiesto inválido', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('red'); }));
    expect(await leerManifiestoServidor(30)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ version: 2 })));
    expect(await leerManifiestoServidor(30)).toBeNull();
    expect(registro).toHaveBeenCalledTimes(2);
  });
});
