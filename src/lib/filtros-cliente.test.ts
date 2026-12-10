import { describe, expect, it } from 'vitest';
import { predicadoFiltros, type PuntoFiltrable } from '@/lib/filtros-cliente';

const base: PuntoFiltrable = {
  comuna: 'Valdivia',
  fechaEscritura: '2023-05-10',
  fechaInscripcion: '2023-06-01',
  monto: 50_000_000,
  montoUf: null,
  superficie: 5000,
  destino: 'A',
  predio: 'Parcela 12 Los Alerces',
  rol: '1234-56',
};

describe('predicadoFiltros', () => {
  it('sin filtros no filtra', () => {
    expect(predicadoFiltros('')).toBeNull();
    expect(predicadoFiltros('comuna=todas')).toBeNull();
  });

  it('año y fechas sobre la fecha efectiva (escritura; si falta, inscripción)', () => {
    expect(predicadoFiltros('anio_min=2023&anio_max=2023')!(base)).toBe(true);
    expect(predicadoFiltros('anio_min=2024')!(base)).toBe(false);
    const soloIns = { ...base, fechaEscritura: null, fechaInscripcion: '2021-02-03' };
    expect(predicadoFiltros('anio_max=2021')!(soloIns)).toBe(true);
    expect(predicadoFiltros('fecha_desde=2023-05-10')!(base)).toBe(true);
    expect(predicadoFiltros('fecha_hasta=2023-05-09')!(base)).toBe(false);
    expect(predicadoFiltros('anio_min=2000')!({ ...base, fechaEscritura: null, fechaInscripcion: null })).toBe(false);
  });

  it('una fila con solo pesos nunca entra en un rango de UF (como NULL en SQL)', () => {
    expect(predicadoFiltros('uf_min=0')!(base)).toBe(false);
    expect(predicadoFiltros('monto_min=40000000&monto_max=60000000')!(base)).toBe(true);
  });

  it('destinos, comuna, superficie y texto «contiene» sin mayúsculas', () => {
    expect(predicadoFiltros('destinos=A,W')!(base)).toBe(true);
    expect(predicadoFiltros('destinos=H')!(base)).toBe(false);
    expect(predicadoFiltros('comuna=Valdivia&sup_min=1000')!(base)).toBe(true);
    expect(predicadoFiltros('predio=alerces&rol=34-5')!(base)).toBe(true);
    expect(predicadoFiltros('rol=999')!(base)).toBe(false);
  });
});
