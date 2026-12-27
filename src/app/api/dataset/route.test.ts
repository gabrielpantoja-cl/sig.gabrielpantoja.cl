import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FUENTE_TRANSACCIONES } from '@/lib/fuente-datos';

const query = vi.fn();
vi.mock('@/lib/neon', () => ({ getSql: () => ({ query }) }));

const { GET, OPTIONS } = await import('./route');

const request = () => new Request('http://localhost/api/dataset', {
  headers: { 'x-forwarded-for': `10.0.1.${Math.floor(Math.random() * 250)}` },
});

describe('GET /api/dataset', () => {
  beforeEach(() => {
    // Sin tiles.json (sin red): la ruta cae a la consulta de la vista, que es lo que se prueba aquí.
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('sin red en tests'); }));
    query.mockReset();
  });

  it('counts only the rows the map can draw', async () => {
    query.mockResolvedValue([{ n: 0, huella: '0' }]);
    await GET(request());
    const sqlText = String(query.mock.calls[0][0]);
    expect(sqlText).toContain('FROM referenciales_todas');
    // El rol de lectura no ve la tabla `referenciales`: solo la vista, sin fechas de escritura.
    expect(sqlText).not.toMatch(/FROM referenciales\b|updatedAt|createdAt/);
    expect(sqlText).toContain('WHERE lat IS NOT NULL AND lng IS NOT NULL');
  });

  it('derives a token from the count and the fingerprint of the amounts', async () => {
    query.mockResolvedValue([{ n: 130512, huella: '48213' }]);
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      token: '130512.48213',
      count: 130512,
      updated: null,
      fuente: FUENTE_TRANSACCIONES,
    });
  });

  it('changes the token when a row is added or corrected, and only then', async () => {
    const token = async (fila: object) => {
      query.mockResolvedValue([fila]);
      return (await (await GET(request())).json()).token;
    };
    const primero = await token({ n: 100, huella: '7' });
    expect(await token({ n: 100, huella: '7' })).toBe(primero);
    expect(await token({ n: 101, huella: '7' })).not.toBe(primero);
    expect(await token({ n: 100, huella: '8' })).not.toBe(primero);
  });

  it('caps the staleness at 30 s of CDN cache', async () => {
    query.mockResolvedValue([{ n: 1, huella: '5' }]);
    const res = await GET(request());
    expect(res.headers.get('Cache-Control')).toBe('s-maxage=30');
  });

  it('answers a generic 500 when the database fails', async () => {
    query.mockImplementation(async () => { throw new Error('boom'); });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await GET(request());
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: 'INTERNAL', message: 'Failed to fetch dataset version', service: 'sig.gabrielpantoja.cl', operation: 'dataset' },
    });
  });

  it('answers the CORS preflight', async () => {
    const res = await OPTIONS(request());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('GET');
  });
});
