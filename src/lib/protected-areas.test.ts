import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProtectedAreaProps } from './protected-areas';

const areas = (
  JSON.parse(readFileSync('public/data/areas-protegidas.geojson', 'utf8')) as {
    features: { properties: ProtectedAreaProps }[];
  }
).features.map((f) => f.properties);
const ha = (cod: string) => areas.find((a) => a.cod_rnap === cod)?.ha;

describe('superficie de las áreas protegidas', () => {
  it('convierte a hectáreas los registros que el origen trae en km²', () => {
    expect(areas.find((a) => a.nombre_ap?.includes('Yerba Loca'))?.ha).toBeCloseTo(43_873, -1);
    expect(ha('WDPA-209')).toBeCloseTo(2026.19, 1); // Humedales de Angachilla
  });

  it('no toca los que ya venían en hectáreas', () => {
    expect(ha('WDPA-236')).toBe(75114.63); // Glaciares de Santiago
    expect(ha('WDPA-237')).toBe(17.02); // Cerro de la Cruz
  });
});
