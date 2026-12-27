import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
let copiaEnVezDeLectura = false;
vi.mock('@/lib/neon', () => ({
  getSql: () => ({ query, copiaEnVezDeLectura }),
  cacheDatos: () => 's-maxage=3600, stale-while-revalidate=86400',
}));

const { GET } = await import('./route');

let n = 0;
const request = (path: string) =>
  new Request(`http://localhost${path}`, { headers: { 'x-forwarded-for': `10.8.${Math.floor(n / 250)}.${n++ % 250}` } });

describe('/api/transaccion', () => {
  beforeEach(() => {
    query.mockReset();
    copiaEnVezDeLectura = false;
  });

  it('rechaza un id inválido sin consultar la base', async () => {
    const res = await GET(request("/api/transaccion?id=s-1;drop"));
    expect(res.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it('una venta del SII se consulta por su entero y trae nota y secundarios', async () => {
    query.mockResolvedValue([{ id: 's-42', nota: 'Corrección de registro: antes el monto era 12.000 UF y ahora es 1.200 UF.',
      secundarios: [{ rol: '22-53', destino: 'A', superficieTerreno: 5000 }] }]);
    const res = await GET(request('/api/transaccion?id=s-42'));
    expect(res.status).toBe(200);
    expect(query.mock.calls[0][1]).toEqual(['s-42']);
    const body = await res.json();
    expect(body.secundarios).toHaveLength(1);
    expect(body.nota).toMatch(/^Corrección de registro/);
  });

  it('una curada solo expone la nota de corrección, nunca sus observaciones', async () => {
    query.mockResolvedValue([{ id: '6c7771a0-230a-4a40-9c82-c404c627c356', nota: null, secundarios: [] }]);
    await GET(request('/api/transaccion?id=6c7771a0-230a-4a40-9c82-c404c627c356'));
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toMatch(/FROM referenciales_notas/);
    expect(sql).not.toMatch(/observaciones|comprador|vendedor/);
  });

  it('no publicada (o retirada) → 404', async () => {
    query.mockResolvedValue([]);
    const res = await GET(request('/api/transaccion?id=s-7'));
    expect(res.status).toBe(404);
  });

  it('si contestó la copia, una venta del SII ausente es 503 sin caché y una curada sigue en 404', async () => {
    copiaEnVezDeLectura = true;
    query.mockResolvedValue([]);
    const sii = await GET(request('/api/transaccion?id=s-7'));
    expect(sii.status).toBe(503);
    expect(sii.headers.get('Cache-Control')).toBe('no-store');
    expect((await sii.json()).error.code).toBe('UNAVAILABLE');
    expect((await GET(request('/api/transaccion?id=6c7771a0-230a-4a40-9c82-c404c627c356'))).status).toBe(404);
  });
});
