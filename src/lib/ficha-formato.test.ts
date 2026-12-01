import { describe, expect, it } from 'vitest';
import { clp, ha, pct, porHa, ppm2 } from '@/lib/ficha-formato';

describe('formatos de la ficha', () => {
  it('usa decimales chilenos y más precisión en cifras chicas', () => {
    expect(ha(1.2345)).toBe('1,23 ha');
    expect(ha(95.07)).toBe('95,1 ha');
    expect(pct(0.456)).toBe('0,46 %');
    expect(pct(45.6)).toBe('46 %');
    expect(clp(1234567.8)).toBe('$1.234.568');
    expect(clp(null)).toBe('—');
  });

  it('pasa a $/ha cuando la mediana de la fila es de suelo agrícola', () => {
    expect(porHa(1_070)).toBe(true);
    expect(porHa(449_032)).toBe(false);
    expect(porHa(null)).toBe(false);
    expect(ppm2(1_000, true)).toBe('$10.000.000/ha');
    expect(ppm2(449_032, false)).toBe('$449.032/m²');
    expect(ppm2(null, true)).toBe('—');
  });
});
