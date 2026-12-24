import { describe, expect, it } from 'vitest';
import { elegirEscenas, grillaDe } from './ndvi-raster';
import type { StacItem } from './sentinel-stac';

/** Ids, horas, nube y % sin dato reales del catálogo (2019-11 y 2026-11/12). */
function escena(id: string, hora: string, nube: number, sinDato = 0, version = '05.13'): StacItem {
  const [, , f] = id.split('_');
  return {
    id,
    assets: {},
    properties: {
      datetime: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}T${hora}Z`,
      'eo:cloud_cover': nube,
      's2:nodata_pixel_percentage': sinDato,
      's2:processing_baseline': version,
    },
  };
}

const ids = (lista: StacItem[]) =>
  elegirEscenas(lista).map((e) => (e.relleno ? `relleno:${e.item.id}` : e.item.id));

describe('grillaDe', () => {
  it('reconoce todos los satélites de la constelación', () => {
    for (const sat of ['S2A', 'S2B', 'S2C', 'S2D']) {
      expect(grillaDe(`${sat}_18HXB_20261218_0_L2A`)).toBe('18HXB');
    }
  });

  it('deja el id tal cual si no lo entiende', () => {
    expect(grillaDe('otro-id')).toBe('otro-id');
  });
});

describe('elegirEscenas', () => {
  it('elige la pasada despejada más reciente, venga de S2B o S2C', () => {
    expect(ids([
      escena('S2C_18HXB_20261218_0_L2A', '14:53:54', 42),
      escena('S2B_18HXB_20261203_0_L2A', '14:53:57', 0),
      escena('S2C_18HXB_20261128_0_L2A', '14:53:54', 2),
    ])).toEqual(['S2B_18HXB_20261203_0_L2A']);
  });

  it('prefiere la cuadrícula completa a una más reciente cortada por la órbita', () => {
    expect(ids([
      escena('S2C_19HCD_20261215_0_L2A', '14:42:05', 0, 80),
      escena('S2C_19HCD_20261128_0_L2A', '14:52:02', 1),
    ])).toEqual(['S2C_19HCD_20261128_0_L2A']);
  });

  it('sin cuadrícula completa despejada, rellena con la órbita vecina', () => {
    expect(ids([
      escena('S2C_19HCD_20261215_0_L2A', '14:42:05', 0, 80),
      escena('S2C_19HCD_20261205_0_L2A', '14:42:06', 3, 80),
      escena('S2B_19HCD_20261203_0_L2A', '14:52:02', 32),
    ])).toEqual(['S2C_19HCD_20261215_0_L2A', 'relleno:S2B_19HCD_20261203_0_L2A']);
  });

  it('no rellena con una pasada nublada', () => {
    expect(ids([
      escena('S2C_19HCD_20261215_0_L2A', '14:42:05', 0, 80),
      escena('S2B_19HCD_20261213_0_L2A', '14:52:02', 72),
    ])).toEqual(['S2C_19HCD_20261215_0_L2A']);
  });

  it('conserva las dos franjas complementarias de una misma pasada', () => {
    expect(ids([
      escena('S2B_18HXB_20261113_0_L2A', '14:54:02', 0, 90.5),
      escena('S2B_18HXB_20261113_1_L2A', '14:53:54', 4, 0.4),
    ]).sort()).toEqual(['S2B_18HXB_20261113_0_L2A', 'S2B_18HXB_20261113_1_L2A']);
  });

  it('de una imagen reprocesada usa solo la versión más nueva', () => {
    expect(ids([
      escena('S2B_19HCD_20191110_0_L2A', '14:52:03', 4, 0, '02.13'),
      escena('S2B_19HCD_20191110_1_L2A', '14:52:03', 0, 0, '05.00'),
    ])).toEqual(['S2B_19HCD_20191110_1_L2A']);
  });

  it('con todo nublado elige la de menos nube y tolera una lista vacía', () => {
    expect(ids([
      escena('S2B_18HXB_20261223_0_L2A', '14:53:56', 76),
      escena('S2C_18HXB_20261208_1_L2A', '14:53:52', 61),
    ])).toEqual(['S2C_18HXB_20261208_1_L2A']);
    expect(elegirEscenas([])).toEqual([]);
  });
});
