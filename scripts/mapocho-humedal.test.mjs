import { describe, expect, it } from 'vitest';
import {
  anillosKml, centrarEje, ejeMasCorto, fechaPorMes, kmPorPixel, puntosCada, verdePorKm,
} from './mapocho-humedal.mjs';

describe('eje del río', () => {
  it('toma el camino más corto e ignora el brazo paralelo', () => {
    const directo = [[0, 0], [500, 0], [1000, 0]];
    const brazo = [[0, 0], [500, 400], [1000, 0]];
    expect(ejeMasCorto([brazo, directo], [0, 0], [1000, 0])).toEqual(directo);
  });

  it('avisa si el río está partido', () => {
    expect(() => ejeMasCorto([[[0, 0], [10, 0]], [[500, 0], [600, 0]]], [0, 0], [600, 0], 5)).toThrow(/continuo/);
  });

  it('reparte puntos a distancia pareja', () => {
    expect(puntosCada([[0, 0], [30, 0], [30, 30]], 20).map((q) => q.p)).toEqual([[0, 0], [20, 0], [30, 10], [30, 30]]);
  });

  it('lleva el eje al centro del cauce, a cualquiera de los dos lados', () => {
    const puntos = puntosCada([[0, 0], [2000, 0]], 20);
    const cauce = (y) => [[[-100, y - 25], [2100, y - 25], [2100, y + 25], [-100, y + 25], [-100, y - 25]]];
    for (const y of [60, -60]) {
      for (const [, py] of centrarEje(puntos, cauce(y))) expect(py).toBeCloseTo(y);
    }
  });
});

describe('verde por kilómetro', () => {
  const puntos = puntosCada([[0, 50], [2000, 50]], 20);
  const km = kmPorPixel(puntos, [0, 0, 2000, 100], 20, 60);

  it('asigna cada píxel a su kilómetro', () => {
    expect(km[0]).toBe(0);
    expect(km[99]).toBe(1);
  });

  it('no cuenta nubes ni píxeles sin dato', () => {
    const n = km.length;
    const scl = new Array(n).fill(4);
    const red = new Array(n).fill(500);
    const nir = new Array(n).fill(3000);
    for (let i = 0; i < n; i++) if (km[i] === 1) scl[i] = 9;
    expect(verdePorKm(km, 2, scl, red, nir)).toEqual([{ visto: 100, verde: 100 }, { visto: 0, verde: null }]);
  });

  it('elige por mes la fecha más despejada y, a igualdad, la más central', () => {
    const f = [['2026-01-02', 100], ['2026-01-17', 100], ['2026-02-15', 60], ['2026-02-28', 95]]
      .map(([fecha, visto]) => ({ fecha, visto }));
    expect(fechaPorMes(f, 80).map((x) => x.fecha)).toEqual(['2026-01-17', '2026-02-28']);
  });
});

it('lee los anillos exteriores e interiores de un KML', () => {
  const kml = `<Polygon><outerBoundaryIs><LinearRing><coordinates>-70,-33,0 -71,-33,0</coordinates></LinearRing></outerBoundaryIs>
    <innerBoundaryIs><LinearRing><coordinates>-70.5,-33.5</coordinates></LinearRing></innerBoundaryIs></Polygon>`;
  expect(anillosKml(kml)).toEqual([[[-70, -33], [-71, -33]], [[-70.5, -33.5]]]);
});
