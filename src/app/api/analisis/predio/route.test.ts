import { beforeEach, describe, expect, it, vi } from 'vitest';

const transacciones = vi.fn();
const capas = vi.fn();
vi.mock('@/lib/neon', () => ({
  getSql: () => ({ query: transacciones }),
  getSqlCapas: () => ({ query: capas }),
}));
vi.mock('@/lib/relieve-raster', () => ({ relieveEnPoligono: async () => null }));
vi.mock('@/lib/ipt-predio', () => ({ poligonosIpt: async () => [], resumirZonas: () => ({ zonas: [] }) }));

const { POST } = await import('./route');

const geometry = {
  type: 'Polygon',
  coordinates: [[[-73.2, -39.8], [-73.19, -39.8], [-73.19, -39.81], [-73.2, -39.81], [-73.2, -39.8]]],
};
let ip = 0;
const analizar = async () => {
  const res = await POST(
    new Request('http://localhost/api/analisis/predio', {
      method: 'POST',
      headers: { 'x-forwarded-for': `10.0.9.${++ip}` },
      body: JSON.stringify({ geometry }),
    }),
  );
  return { status: res.status, ficha: await res.json() };
};

describe('POST /api/analisis/predio: dos bases independientes', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    transacciones.mockReset().mockImplementation(async (sql: string) =>
      sql.includes('ST_Perimeter')
        ? [{ vacio: false, m2: 950000, perimetro: 3900, lng: -73.195, lat: -39.805 }]
        : [{ total: 0, stats: [], puntos: [] }],
    );
    capas.mockReset().mockResolvedValue([]);
  });

  it('cada consulta va a su base', async () => {
    expect((await analizar()).status).toBe(200);
    for (const [sql] of capas.mock.calls) expect(sql).toContain('capas.');
    for (const [sql] of transacciones.mock.calls) expect(sql).not.toContain('capas.');
    expect(capas).toHaveBeenCalled();
  });

  it('sin la base de las capas, solo fallan esas secciones', async () => {
    capas.mockRejectedValue(new Error('sin cuota'));
    const { status, ficha } = await analizar();
    expect(status).toBe(200);
    expect(ficha.superficieHa).toBe(95);
    for (const s of ['comunas', 'limiteUrbano', 'areasProtegidas']) expect(ficha[s]).toEqual({ estado: 'error' });
    for (const s of ['comparables', 'zonificacion', 'relieve']) expect(ficha[s].estado).toBe('ok');
    expect(ficha.fuentes).toEqual([]);
  });

  it('una capa sin cargar se distingue de una base caída', async () => {
    capas.mockRejectedValue(Object.assign(new Error('no existe'), { code: '42P01' }));
    expect((await analizar()).ficha.comunas).toEqual({ estado: 'sin-capa' });
  });
});
