import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  guardarFacetasRam,
  guardarPersistente,
  guardarRam,
  leerPersistente,
  leerRam,
  vaciarRamParaTests,
  type CbrEntry,
} from './cbr-cache';
import type { Facets, MapPoint, Stats } from './types';

const punto = (i: number): MapPoint =>
  ({ lat: -39.8 - i / 1000, lng: -73.2, monto: 1000 + i, anio: 2024, comuna: 'Valdivia' }) as unknown as MapPoint;

function entrada(token: string, n = 3, qs = ''): CbrEntry {
  return {
    version: { token, count: n, updated: '2026-12-06T00:00:00.000Z' },
    qs,
    points: Array.from({ length: n }, (_, i) => punto(i)),
    stats: { count: n } as unknown as Stats,
    facets: null,
  };
}

beforeEach(() => {
  vaciarRamParaTests();
  // Base nueva por test.
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => vi.unstubAllGlobals());

describe('nivel 1: RAM', () => {
  it('devuelve la entrada guardada para los mismos filtros', () => {
    const e = entrada('1.1');
    guardarRam(e);
    expect(leerRam('')).toBe(e);
  });

  it('otros filtros no aciertan; guarda una sola entrada', () => {
    guardarRam(entrada('1.1'));
    guardarRam(entrada('1.1', 2, 'comuna=Valdivia'));
    expect(leerRam('')).toBeNull();
    expect(leerRam('comuna=Valdivia')?.points).toHaveLength(2);
  });

  it('las facetas se suman solo a la entrada de su token', () => {
    const f = { comunas: [] } as unknown as Facets;
    guardarRam(entrada('1.1'));
    guardarFacetasRam('2.2', f);
    expect(leerRam('')?.facets).toBeNull();
    guardarFacetasRam('1.1', f);
    expect(leerRam('')?.facets).toBe(f);
  });
});

describe('nivel 2: IndexedDB', () => {
  it('guarda y recupera el conjunto completo (comprimido)', async () => {
    const e = entrada('5.5', 50);
    expect(await guardarPersistente(e)).toBe(true);
    const leida = await leerPersistente('5.5');
    expect(leida?.points).toEqual(e.points);
    expect(leida?.stats).toEqual(e.stats);
    expect(leida?.version?.token).toBe('5.5');
    // Sin token (el sondeo aún no responde): la más reciente.
    expect((await leerPersistente())?.version?.token).toBe('5.5');
  });

  it('usa los bytes descargados tal cual', async () => {
    const e = entrada('6.6', 2);
    const json = new TextEncoder().encode(JSON.stringify(e.points));
    expect(await guardarPersistente(e, json)).toBe(true);
    expect((await leerPersistente('6.6'))?.points).toEqual(e.points);
  });

  it('funciona sin CompressionStream (guarda sin comprimir)', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    expect(await guardarPersistente(entrada('7.7'))).toBe(true);
    expect((await leerPersistente('7.7'))?.points).toHaveLength(3);
  });

  it('un token nuevo invalida y borra el anterior', async () => {
    await guardarPersistente(entrada('1.1'));
    expect(await leerPersistente('2.2')).toBeNull();
    await guardarPersistente(entrada('2.2', 4));
    expect(await leerPersistente('1.1')).toBeNull();
    expect((await leerPersistente())?.version?.token).toBe('2.2');
  });

  it('no guarda conjuntos filtrados, sin versión o incompletos', async () => {
    expect(await guardarPersistente(entrada('1.1', 3, 'comuna=Valdivia'))).toBe(false);
    expect(await guardarPersistente({ ...entrada('1.1'), version: null })).toBe(false);
    expect(await guardarPersistente({ ...entrada('1.1'), points: [punto(0)] })).toBe(false);
    expect(await leerPersistente()).toBeNull();
  });

  it('sin IndexedDB (modo privado) degrada a «no hay caché» sin lanzar', async () => {
    vi.stubGlobal('indexedDB', undefined);
    expect(await guardarPersistente(entrada('1.1'))).toBe(false);
    expect(await leerPersistente()).toBeNull();
  });

  it('si abrir la base lanza (cuota, política) también degrada', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new DOMException('denegado', 'SecurityError');
      },
    });
    expect(await guardarPersistente(entrada('1.1'))).toBe(false);
    expect(await leerPersistente()).toBeNull();
  });
});
