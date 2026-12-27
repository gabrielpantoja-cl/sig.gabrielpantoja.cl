import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchTilesManifest, parseTilesManifest, propsAOrigen, propsAPunto, recordarTeselas, teselaOrigen } from '@/lib/transacciones-manifest';

describe('parseTilesManifest', () => {
  const ok = { version: 1, token: '422459.20261123', count: 422459, file: 'transacciones-422459.20261123.pmtiles' };
  it('acepta el manifiesto del publicador', () => {
    expect(parseTilesManifest(ok)).toEqual({ token: ok.token, count: ok.count, file: ok.file });
  });
  it('lleva la fecha de publicación solo si es válida, sin rechazar el manifiesto', () => {
    const generatedAt = '2026-12-11T13:26:04Z';
    expect(parseTilesManifest({ ...ok, generatedAt })?.generatedAt).toBe(generatedAt);
    for (const mala of ['ayer', 5, null]) {
      const m = parseTilesManifest({ ...ok, generatedAt: mala });
      expect(m?.count).toBe(ok.count);
      expect(m).not.toHaveProperty('generatedAt');
    }
  });
  it('rechaza nombres que no llevan el mismo token o salen de la carpeta', () => {
    expect(parseTilesManifest({ ...ok, file: 'transacciones-1.2.pmtiles' })).toBeNull();
    expect(parseTilesManifest({ ...ok, file: '../otro/transacciones-422459.20261123.pmtiles' })).toBeNull();
    expect(parseTilesManifest({ ...ok, count: 0 })).toBeNull();
    expect(parseTilesManifest({ ...ok, version: 2 })).toBeNull();
  });
});

describe('teselaOrigen (sobre-zoom vectorial)', () => {
  it('hasta z14 es la misma tesela', () => {
    expect(teselaOrigen(14, 5000, 9000)).toEqual({ z: 14, x: 5000, y: 9000, escala: 1, ox: 0, oy: 0 });
  });
  it('sobre z14 lee la z14 que la contiene y el cuadrante que le toca', () => {
    expect(teselaOrigen(16, 20003, 36002)).toEqual({ z: 14, x: 5000, y: 9000, escala: 4, ox: 3, oy: 2 });
  });
});

describe('propsAPunto', () => {
  it('lleva solo los campos de MapPoint y deja null lo que falta', () => {
    const p = propsAPunto({ id: 's-1', fuente: 's', montoUf: 1200.5, comuna: 'Pucón', rol: '12-3' }, -39.2, -71.9);
    expect(p).toMatchObject({ lat: -39.2, lng: -71.9, montoUf: 1200.5, monto: null, comuna: 'Pucón', rol: '12-3', fojas: null });
    expect(p).not.toHaveProperty('id');
  });
});

describe('recordarTeselas', () => {
  const almacen = () => {
    const m = new Map<string, string>();
    return { m, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  };
  it('guarda ?teselas=0 (clúster) y lo borra con ?teselas=1 (vuelve al defecto)', () => {
    const a = almacen();
    recordarTeselas('?v=-39.8,-73.2,12&teselas=0', a);
    expect(a.m.get('sig:teselas')).toBe('0');
    recordarTeselas('?teselas=1', a);
    expect(a.m.has('sig:teselas')).toBe(false);
  });
  it('no toca la sesión sin el parámetro', () => {
    const a = almacen();
    a.m.set('sig:teselas', '0');
    recordarTeselas('?v=-39.8,-73.2,12', a);
    expect(a.m.get('sig:teselas')).toBe('0');
  });
});

describe('propsAOrigen', () => {
  it('lee fuente, calidad, corrección e id de la tesela', () => {
    expect(propsAOrigen({ id: 's-9', fuente: 's', calidad: 4, corregida: true }))
      .toEqual({ id: 's-9', fuente: 'sii', calidad: 4, corregida: true, edificio: false });
    expect(propsAOrigen({ id: 'abc-uuid', fuente: 'c' }))
      .toEqual({ id: 'abc-uuid', fuente: 'curada', calidad: null, corregida: false, edificio: false });
    expect(propsAOrigen({ id: 's-9', fuente: 's', ct: 'e' }).edificio).toBe(true);
  });
});

describe('fetchTilesManifest', () => {
  const ok = { version: 1, token: '100.20261227', count: 100, file: 'transacciones-100.20261227.pmtiles' };
  let guardado: Map<string, string>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    guardado = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => guardado.get(k) ?? null,
        setItem: (k: string, v: string) => void guardado.set(k, v),
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const leer = async () => {
    const p = fetchTilesManifest();
    await vi.advanceTimersByTimeAsync(10_000);
    return p;
  };
  /** `tiles.json` caído; `archivo` es lo que responde el `.pmtiles`. */
  const caido = (archivo: number) =>
    vi.fn(async (url: string) => new Response(null, { status: url.endsWith('.json') ? 503 : archivo }));

  it('reintenta antes de rendirse', async () => {
    const f = vi.fn(async () => Response.json(ok)).mockRejectedValueOnce(new TypeError('red'));
    vi.stubGlobal('fetch', f);
    expect((await leer())?.token).toBe(ok.token);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('sin tiles.json usa el último que sirvió, si su archivo sigue publicado', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(ok)));
    await leer();
    vi.stubGlobal('fetch', caido(206));
    expect((await leer())?.token).toBe(ok.token);
    vi.stubGlobal('fetch', caido(404));
    expect(await leer()).toBeNull();
  });

  it('descarta una copia de más de 7 días, y sin copia devuelve null', async () => {
    vi.stubGlobal('fetch', caido(206));
    expect(await leer()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(ok)));
    await leer();
    vi.setSystemTime(Date.now() + 8 * 24 * 3600 * 1000);
    vi.stubGlobal('fetch', caido(206));
    expect(await leer()).toBeNull();
  });
});
