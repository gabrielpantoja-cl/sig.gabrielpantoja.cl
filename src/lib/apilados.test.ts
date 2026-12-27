import { describe, expect, it } from 'vitest';
import {
  filtrarApilados,
  opcionesApilados,
  ordenarPorFecha,
  SIN_DATO,
  tituloApilados,
} from '@/lib/apilados';
import { buildPopup } from '@/lib/map-popups';
import type { PuntoConOrigen } from '@/lib/transacciones-manifest';

/** Edificio inventado: 500 ventas entre departamentos, bodegas y estacionamientos. */
const edificio: PuntoConOrigen[] = Array.from({ length: 500 }, (_, i) => ({
  lat: -39.81, lng: -73.24, monto: null, montoUf: 100 + i, anio: null, comuna: 'Valdivia', predio: null,
  superficie: null, rol: `900-${i}`, destino: ['H', 'H', 'L', 'Z'][i % 4],
  fechaEscritura: i === 7 ? null : `${2015 + (i % 10)}-0${1 + (i % 9)}-15`, fechaInscripcion: null,
  fojas: null, numero: null, conservador: null,
  origen: { id: `s-${i}`, fuente: 'sii', calidad: 4, corregida: false, edificio: true },
}));

describe('transacciones apiladas', () => {
  it('ordena de la más reciente a la más antigua, sin fecha al final', () => {
    const f = ordenarPorFecha(edificio).map((p) => p.fechaEscritura);
    expect(f[0]).toBe('2024-09-15');
    expect(f.at(-1)).toBeNull();
    expect(f.slice(0, -1)).toEqual([...f.slice(0, -1)].sort().reverse());
  });

  it('filtra por destino y año a la vez', () => {
    expect(filtrarApilados(edificio, { destino: null, anio: null })).toHaveLength(500);
    expect(filtrarApilados(edificio, { destino: 'L', anio: null })).toHaveLength(125);
    const r = filtrarApilados(edificio, { destino: 'H', anio: '2020' });
    expect(r.length).toBeGreaterThan(0);
    for (const p of r) {
      expect(p.destino).toBe('H');
      expect(p.fechaEscritura).toMatch(/^2020/);
    }
    expect(filtrarApilados(edificio, { destino: null, anio: SIN_DATO })).toHaveLength(1);
  });

  it('el conteo de cada opción es lo que se verá al elegirla', () => {
    const f = { destino: 'H', anio: null };
    const { destinos, anios } = opcionesApilados(edificio, f);
    expect(destinos.map((d) => [d.texto, d.n])).toEqual([
      ['Habitacional', 250], ['Bodega y Almacenaje', 125], ['Estacionamiento', 125],
    ]);
    for (const a of anios) expect(filtrarApilados(edificio, { ...f, anio: a.valor })).toHaveLength(a.n);
  });

  it('una opción elegida no desaparece aunque quede en cero', () => {
    const { destinos } = opcionesApilados(edificio, { destino: 'Q', anio: '2020' });
    expect(destinos.at(-1)).toMatchObject({ valor: 'Q', n: 0 });
  });

  it('dice «edificio» solo cuando el dato lo dice', () => {
    expect(tituloApilados(edificio, 500)).toBe('500 transacciones en este edificio');
    expect(tituloApilados(edificio.slice(0, 40), 500)).toBe('40 de 500 transacciones');
    const suelto = { ...edificio[0], origen: { ...edificio[0].origen!, edificio: false } };
    expect(tituloApilados([suelto], 1)).toContain('este punto');
    expect(buildPopup(edificio[0])).toContain('Ubicación');
    expect(buildPopup(suelto)).not.toContain('Ubicación');
    expect(buildPopup({ ...suelto, origen: undefined })).not.toContain('Ubicación');
  });
});
