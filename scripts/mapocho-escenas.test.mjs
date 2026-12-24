import { describe, expect, it } from 'vitest';
import { agruparPasadas, medirNdsi, medirScl, unirFranjas } from './mapocho-escenas.mjs';

const escena = (id, version) => {
  const f = id.split('_')[2];
  return { id, version, fecha: `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}` };
};

describe('agruparPasadas', () => {
  it('de una imagen reprocesada deja la versión más nueva', () => {
    const [p] = agruparPasadas([
      escena('S2B_19HCD_20191110_0_L2A', '02.13'),
      escena('S2B_19HCD_20191110_1_L2A', '05.00'),
    ]);
    expect(p.version).toBe('05.00');
    expect(p.escenas.map((e) => e.id)).toEqual(['S2B_19HCD_20191110_1_L2A']);
  });

  it('conserva franjas complementarias y ordena por fecha', () => {
    const p = agruparPasadas([
      escena('S2C_18HXB_20261208_0_L2A', '05.13'),
      escena('S2C_18HXB_20261208_1_L2A', '05.13'),
      escena('S2B_18HXB_20261203_0_L2A', '05.13'),
    ]);
    expect(p.map((x) => [x.fecha, x.escenas.length])).toEqual([['2026-12-03', 1], ['2026-12-08', 2]]);
  });
});

describe('medición', () => {
  it('une franjas rellenando solo donde no hay dato', () => {
    expect(unirFranjas([[0, 5, 0], [4, 9, 0]])).toEqual([4, 5, 0]);
  });

  it('SCL: la nieve se mide sobre lo visto, no sobre el recuadro', () => {
    // 2 nieve, 2 suelo, 4 nube
    expect(medirScl([11, 11, 5, 5, 8, 9, 9, 10])).toEqual({ valido: 50, nieveScl: 50 });
    expect(medirScl([9, 9])).toEqual({ valido: 0, nieveScl: null });
  });

  it('NDSI: cuenta nieve, no agua ni suelo, y omite nubes', () => {
    //            nieve suelo agua nube
    const scl = [11, 5, 6, 9];
    const green = [7000, 1000, 600, 8000];
    const nir = [6500, 2000, 200, 8000];
    const swir = [800, 2500, 100, 3000];
    expect(medirNdsi(scl, green, nir, swir)).toBe(33.3);
    expect(medirNdsi([9], [1], [1], [1])).toBeNull();
  });
});
