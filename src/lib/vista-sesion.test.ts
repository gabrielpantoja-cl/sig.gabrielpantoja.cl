import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { olvidarVistaParaTests, recordarVista, vistaRecordada } from './vista-sesion';

function almacen(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

beforeEach(() => olvidarVistaParaTests());
afterEach(() => vi.unstubAllGlobals());

describe('vista-sesion', () => {
  it('sin nada recordado devuelve la vista por defecto', () => {
    vi.stubGlobal('sessionStorage', almacen());
    expect(vistaRecordada()).toBe('');
  });

  it('recuerda en memoria y en sessionStorage', () => {
    const s = almacen();
    vi.stubGlobal('sessionStorage', s);
    recordarVista('?v=-39.8,-73.2,12&capas=puntos');
    expect(vistaRecordada()).toBe('?v=-39.8,-73.2,12&capas=puntos');
    // Otra carga de la página (módulo nuevo): la lee de sessionStorage.
    olvidarVistaParaTests();
    expect(vistaRecordada()).toBe('?v=-39.8,-73.2,12&capas=puntos');
  });

  it('ignora un valor ajeno en sessionStorage', () => {
    const s = almacen();
    s.setItem('sig:vista', 'javascript:alert(1)');
    vi.stubGlobal('sessionStorage', s);
    expect(vistaRecordada()).toBe('');
  });

  it('sin sessionStorage sigue funcionando en memoria', () => {
    vi.stubGlobal('sessionStorage', undefined);
    recordarVista('?v=1,2,3');
    expect(vistaRecordada()).toBe('?v=1,2,3');
    olvidarVistaParaTests();
    expect(vistaRecordada()).toBe('');
  });
});
