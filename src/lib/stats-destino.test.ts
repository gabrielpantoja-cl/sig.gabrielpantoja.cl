import { describe, expect, it } from 'vitest';
import { filasDestino, MIN_VENTAS_MEDIANA, nombreGrupo } from '@/lib/stats-destino';
import type { StatsDestino } from '@/lib/types';

const grupo = (g: Partial<StatsDestino>): StatsDestino => ({
  destino: 'H', en_edificio: false, base_m2: 'terreno', n: 100, n_uf: 100, mediana_uf: 2500, n_monto: 40,
  mediana: 9e7, n_uf_m2: 80, uf_m2_mediana: 12, n_precio_m2: 5, precio_m2_mediana: 4e5, ...g,
});

describe('desglose por destino', () => {
  it('separa casas y departamentos, que comparten código', () => {
    expect(nombreGrupo({ destino: 'H', en_edificio: false })).toBe('Habitacional');
    expect(nombreGrupo({ destino: 'H', en_edificio: true })).toBe('Habitacional en edificio');
    expect(nombreGrupo({ destino: null, en_edificio: false })).toBe('Sin destino informado');
    const claves = filasDestino([grupo({}), grupo({ en_edificio: true })], 'uf').map((f) => f.clave);
    expect(new Set(claves).size).toBe(2);
  });

  it('cada unidad usa sus propias ventas y su propio mínimo', () => {
    const [uf] = filasDestino([grupo({})], 'uf');
    expect(uf).toMatchObject({ n: 100, mediana: 2500, porM2: 12 });
    const [clp] = filasDestino([grupo({})], 'clp');
    expect(clp).toMatchObject({ n: 40, mediana: 9e7, porM2: null });
  });

  it('bajo el mínimo no da la mediana, pero sí el número de ventas', () => {
    const [f] = filasDestino([grupo({ n_uf: MIN_VENTAS_MEDIANA - 1 })], 'uf');
    expect(f).toMatchObject({ n: 9, mediana: null });
    expect(filasDestino([grupo({ n_uf: MIN_VENTAS_MEDIANA })], 'uf')[0].mediana).toBe(2500);
  });
});
