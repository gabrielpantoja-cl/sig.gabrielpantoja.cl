import { describe, expect, it } from 'vitest';
import { CASOS, diferencias } from './comparar-apis.mjs';

describe('comparar-apis', () => {
  it('prueba 10 combinaciones y ningún valor va pegado en el SQL', () => {
    expect(CASOS).toHaveLength(10);
    for (const [, , cond, params] of CASOS) expect(new Set(cond.match(/\$\d/g) ?? []).size).toBe(params.length);
  });
  it('tolera texto y coma flotante, no diferencias reales ni nulos', () => {
    expect(diferencias({ count: 3, mediana_uf: 0.1 + 0.2 }, { count: '3', mediana_uf: 0.3 })).toEqual([]);
    expect(diferencias({ count: 3 }, { count: 4 })).toEqual(['count']);
    expect(diferencias({ mediana: null }, { mediana: 5 })).toEqual(['mediana']);
  });
});
