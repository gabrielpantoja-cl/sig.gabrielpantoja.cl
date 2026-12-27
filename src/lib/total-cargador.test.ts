import { describe, expect, it } from 'vitest';
import { totalCargador } from '@/lib/total-cargador';

const manifiesto = { token: '422459.20261123', count: 422459, file: 'transacciones-422459.20261123.pmtiles' };

describe('totalCargador', () => {
  it('sin la vista previa usa el total de /api/dataset', () => {
    expect(totalCargador('off', 215402)).toBe(215402);
    expect(totalCargador('off', null)).toBeNull();
  });

  it('con ?teselas=1 queda neutro mientras carga tiles.json, aunque /api/dataset ya respondió', () => {
    expect(totalCargador('pendiente', 215402)).toBeNull();
  });

  it('con ?teselas=1 usa el total de tiles.json', () => {
    expect(totalCargador(manifiesto, 215402)).toBe(422459);
    expect(totalCargador(manifiesto, null)).toBe(422459);
  });

  it('si tiles.json falla no anuncia un total que el mapa no dibuja', () => {
    expect(totalCargador('fallo', 215402)).toBeNull();
  });
});
