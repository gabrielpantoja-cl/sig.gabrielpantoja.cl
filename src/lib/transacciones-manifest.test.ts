import { describe, expect, it } from 'vitest';
import { parseTilesManifest, propsAPunto, teselaOrigen } from '@/lib/transacciones-manifest';

describe('parseTilesManifest', () => {
  const ok = { version: 1, token: '422459.20261123', count: 422459, file: 'transacciones-422459.20261123.pmtiles' };
  it('acepta el manifiesto del publicador', () => {
    expect(parseTilesManifest(ok)).toEqual({ token: ok.token, count: ok.count, file: ok.file });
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
