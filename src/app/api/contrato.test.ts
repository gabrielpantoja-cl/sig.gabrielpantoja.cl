import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { parse } from 'yaml';

/**
 * Test de contrato de la API pública (niveles A y B de docs/api-contrato.md).
 *
 * Ejecuta los handlers reales con la base simulada y valida cada respuesta
 * contra `docs/openapi.yaml`. Si alguien cambia una clave, un tipo o la forma
 * de un error sin actualizar la especificación (o al revés), CI falla. No toca
 * Neon ni la red.
 */

const query = vi.fn();
vi.mock('@/lib/neon', () => ({
  getSql: () => ({ query }),
  cacheDatos: () => 's-maxage=3600, stale-while-revalidate=86400',
}));
// El contrato de /api/export se sigue probando aunque la descarga esté en pausa.
const descargas = vi.hoisted(() => ({ DESCARGAS_PAUSADAS: false }));
vi.mock('@/lib/descargas', () => descargas);

const spec = parse(readFileSync(new URL('../../../docs/openapi.yaml', import.meta.url), 'utf8'));
const ajv = new Ajv({ allErrors: true, unknownFormats: 'ignore' });
ajv.addSchema(spec, 'spec');

function validar(schema: string, valor: unknown) {
  const ok = ajv.validate({ $ref: `spec#/components/schemas/${schema}` }, valor);
  expect(ajv.errorsText(ajv.errors), `contra ${schema}`).toBe('No errors');
  expect(ok).toBe(true);
}

let n = 0;
const request = (path: string) =>
  new Request(`http://localhost${path}`, { headers: { 'x-forwarded-for': `10.9.${Math.floor(n / 250)}.${n++ % 250}` } });

const pointRow = {
  lat: '-39.8', lng: '-73.2', monto: '50000000', montoUf: '1500.5', anio: 2025, comuna: 'Valdivia',
  predio: 'Fundo X', superficie: '5000', rol: '123-4', destino: 'H', fechaEscritura: '2025-03-01',
  fechaInscripcion: '2025-03-10', fojas: '12', numero: '7', conservador: 'Valdivia',
};

const { GET: points } = await import('./points/route');
const { GET: stats } = await import('./stats/route');
const { GET: statsDestinos } = await import('./stats/destinos/route');
const { GET: facets } = await import('./facets/route');
const { GET: exporta } = await import('./export/route');
const { GET: hexbins } = await import('./hexbins/route');
const { GET: conservadores } = await import('./conservadores/route');
const { GET: dataset } = await import('./dataset/route');
const { GET: version } = await import('./version/route');

describe('contrato de /api/* contra docs/openapi.yaml', () => {
  // Con llaves: un `beforeEach` que devuelve el mock lo ejecuta como limpieza.
  beforeEach(() => {
    query.mockReset();
    // Sin red: /api/dataset busca tiles.json primero y, si falla, consulta la base.
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('sin red en tests'); }));
  });

  it('la especificación cubre exactamente los niveles A y B', () => {
    expect(Object.keys(spec.paths).sort()).toEqual([
      '/api/conservadores', '/api/dataset', '/api/export', '/api/facets', '/api/health',
      '/api/hexbins', '/api/points', '/api/stats', '/api/stats/destinos', '/api/version',
    ]);
  });

  it('/api/points → MapPoint[] y X-Truncated', async () => {
    query.mockResolvedValue([pointRow]);
    const res = await points(request('/api/points'));
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Truncated')).toBe('false');
    const body = await res.json();
    for (const p of body) validar('MapPoint', p);
    expect(Object.keys(body[0]).sort()).toEqual(Object.keys(spec.components.schemas.MapPoint.properties).sort());
  });

  it('/api/points avisa cuando el LIMIT cortó el resultado', async () => {
    query.mockResolvedValue(Array.from({ length: 120001 }, () => pointRow));
    const res = await points(request('/api/points'));
    expect(res.headers.get('X-Truncated')).toBe('true');
    expect((await res.json()).length).toBe(120000);
  });

  it('/api/stats/destinos → StatsDestinos, con los mismos filtros que /api/stats', async () => {
    query.mockResolvedValue([
      { destino: 'H', en_edificio: true, construida: true, n: 7, n_uf: 7, mediana_uf: 3000 },
      { destino: null, en_edificio: false, construida: false, n: 3 },
    ]);
    const body = await (await statsDestinos(request('/api/stats/destinos?comuna=Lota&anio_min=2020'))).json();
    validar('StatsDestinos', body);
    expect(body.grupos).toMatchObject([
      { destino: 'H', en_edificio: true, base_m2: 'construida', n: 7, mediana_uf: 3000 },
      { destino: null, en_edificio: false, base_m2: 'terreno', n: 3, mediana_uf: null },
    ]);
    await stats(request('/api/stats?comuna=Lota&anio_min=2020'));
    const [[texto, a], [general, b]] = query.mock.calls;
    expect(a).toEqual(b);
    expect(texto).toContain(String(general).split('WHERE ').pop()!.trim());
  });

  it('/api/stats → Stats', async () => {
    query.mockResolvedValue([{ count: 10, count_monto: 9, avg: 1.5, mediana: 1, precio_m2: 2 }]);
    const res = await stats(request('/api/stats'));
    validar('Stats', await res.json());
  });

  it('/api/facets → Facets', async () => {
    const fila = { comuna: 'Valdivia', anio: 2025, destino: 'H', n: 3, min_monto: 5, max_monto: 9 };
    query.mockResolvedValue([
      fila,
      { ...fila, anio: 2015, destino: 'A', n: 2, min_monto: 1, max_monto: 4 },
      { ...fila, anio: null, destino: null, n: 1, min_monto: null, max_monto: null },
      // Sin coordenadas: la comuna se ofrece, pero no cuenta en años, destinos ni montos.
      { ...fila, comuna: 'Ñuñoa', anio: 1990, n: 0, min_monto: null, max_monto: null },
      { ...fila, comuna: 'Osorno', n: 4 },
    ]);
    const res = await facets(request('/api/facets'));
    const body = await res.json();
    validar('Facets', body);
    expect(body).toEqual({
      comunas: ['Ñuñoa', 'Osorno', 'Valdivia'],
      minAnio: 2015, maxAnio: 2025, minMonto: 1, maxMonto: 9,
      anios: { Valdivia: { 2015: 2, 2025: 3 }, Osorno: { 2025: 4 } },
      destinos: { Valdivia: { A: 2, H: 3 }, Osorno: { H: 4 } },
    });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('/api/export (geojson y csv) lleva los 15 campos de MapPoint', async () => {
    query.mockResolvedValue([pointRow]);
    const gj = await exporta(request('/api/export?format=geojson'));
    expect(gj.headers.get('X-Truncated')).toBe('false');
    const fc = await gj.json();
    validar('ExportGeoJSON', fc);
    const props = Object.keys(fc.features[0].properties).sort();
    const esperadas = Object.keys(spec.components.schemas.MapPoint.properties)
      .filter((k) => k !== 'lat' && k !== 'lng').sort();
    expect(props).toEqual(esperadas);

    query.mockResolvedValue([pointRow]);
    const csv = await exporta(request('/api/export'));
    expect(csv.headers.get('Content-Type')).toContain('text/csv');
    const cabecera = (await csv.text()).replace('﻿', '').split('\r\n')[0].split(';');
    expect([...cabecera].sort()).toEqual(Object.keys(spec.components.schemas.MapPoint.properties).sort());
    // Atribución y condiciones de uso en cabeceras (ASCII), sin filas extra en el CSV.
    for (const res of [gj, csv]) {
      expect(res.headers.get('Link')).toBe('</terminos>; rel="terms-of-service"');
      expect(res.headers.get('X-Attribution')).toMatch(/^Elaboracion propia a partir de registros publicos [\x20-\x7E]+$/);
    }
    expect(fc.fuente).toMatch(/^Elaboración propia/);
  });

  it.each(['csv', 'geojson'])('/api/export en pausa → 503 sin consultar la base (%s)', async (format) => {
    descargas.DESCARGAS_PAUSADAS = true;
    try {
      const res = await exporta(request(`/api/export?format=${format}&comuna=Valdivia`));
      expect(res.status).toBe(503);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      const body = await res.json();
      validar('Error', body);
      expect(body.error.code).toBe('UNAVAILABLE');
      expect(query).not.toHaveBeenCalled();
    } finally {
      descargas.DESCARGAS_PAUSADAS = false;
    }
  });

  it('/api/hexbins → Hexbins', async () => {
    query.mockResolvedValue([{ n: 5, mediana_ppm2: 10, p25: 8, p75: 12, mediana_monto: null, cx: -73.2, cy: -39.8 }]);
    const res = await hexbins(request('/api/hexbins?bbox=-73.5,-40.2,-72.6,-39.4&unidad=uf'));
    expect(res.status).toBe(200);
    validar('Hexbins', await res.json());
  });

  it('/api/conservadores → Conservador[]', async () => {
    query.mockResolvedValue([{
      id: 'cbr-1', nombre: 'Valdivia', direccion: 'Calle 1', comuna: 'Valdivia', region: 'Los Ríos',
      telefono: '', email: null, sitioWeb: null, jurisdiccion: ['Valdivia'], jurisdiccion_cut: ['14101'],
      lat: -39.8, lng: -73.2,
    }]);
    const res = await conservadores(request('/api/conservadores'));
    for (const c of await res.json()) validar('Conservador', c);
  });

  it('/api/dataset → DatasetVersion (sin tiles.json, desde la vista)', async () => {
    query.mockResolvedValue([{ n: 100, updated: new Date('2026-11-05T02:32:51Z'), created: null }]);
    const res = await dataset(request('/api/dataset'));
    validar('DatasetVersion', await res.json());
  });

  it('/api/dataset toma el token de tiles.json sin consultar la base', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      version: 1, token: '462100.202612111200', count: 462100,
      file: 'transacciones-462100.202612111200.pmtiles', generatedAt: '2026-12-11T12:00:00Z',
    })));
    const res = await dataset(request('/api/dataset'));
    vi.unstubAllGlobals();
    const body = await res.json();
    validar('DatasetVersion', body);
    expect(body.token).toBe('462100.202612111200');
    expect(body.count).toBe(462100);
    expect(query).not.toHaveBeenCalled();
  });

  it('/api/version → versión y build', async () => {
    const res = await version(request('/api/version'));
    const body = await res.json();
    expect(typeof body.version).toBe('string');
    expect(typeof body.build).toBe('string');
    expect(res.headers.get('Cache-Control')).toContain('no-store');
  });

  const rutasError: [string, () => (r: Request) => Promise<Response>][] = [
    ['/api/points', () => points], ['/api/stats', () => stats], ['/api/stats/destinos', () => statsDestinos],
    ['/api/facets', () => facets],
    ['/api/export', () => exporta], ['/api/conservadores', () => conservadores], ['/api/dataset', () => dataset],
    ['/api/hexbins?bbox=-73.5,-40.2,-72.6,-39.4', () => hexbins],
  ];
  it.each(rutasError)('error de %s usa { error: { code, message, service, operation } }', async (path, handler) => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    query.mockImplementation(async () => { throw new Error('boom con datos internos'); });
    const res = await handler()(request(path));
    spy.mockRestore();
    expect(res.status).toBe(500);
    const body = await res.json();
    validar('Error', body);
    expect(body.error.code).toBe('INTERNAL');
    expect(JSON.stringify(body)).not.toContain('boom');
  });

  it('/api/hexbins deja fuera las unidades de edificios', async () => {
    query.mockResolvedValue([]);
    await hexbins(request('/api/hexbins?bbox=-73.5,-40.2,-72.6,-39.4'));
    expect(query.mock.calls[0][0]).toContain("coord_tipo IS DISTINCT FROM 'edificio'");
  });

  it('un parámetro inválido es 400 BAD_REQUEST con la misma forma', async () => {
    const res = await hexbins(request('/api/hexbins?bbox=nada'));
    expect(res.status).toBe(400);
    const body = await res.json();
    validar('Error', body);
    expect(body.error.code).toBe('BAD_REQUEST');
  });
});
