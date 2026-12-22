import { describe, expect, it } from 'vitest';
import { PREFERENCIAS_DEFECTO, sonPorDefecto, validarPreferencias } from './preferencias-mapa';

describe('validarPreferencias', () => {
  it.each([null, undefined, 'x', 4, [], {}])('%o cae a los valores por defecto', (raw) => {
    expect(validarPreferencias(raw)).toEqual(PREFERENCIAS_DEFECTO);
  });

  it('un campo corrupto no arrastra a los demás ni deja pasar claves ajenas', () => {
    const p = validarPreferencias({ simboloKml: 'circulo', etiquetaTamano: 'enorme', etiquetaTodas: 'si', otra: 1 });
    expect(p).toEqual({ ...PREFERENCIAS_DEFECTO, simboloKml: 'circulo' });
    expect(sonPorDefecto(p)).toBe(false);
    expect(sonPorDefecto(validarPreferencias({}))).toBe(true);
  });
});
