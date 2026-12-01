import { describe, expect, it } from 'vitest';
import {
  AVISO_DATUM,
  CON_ERROR,
  SIN_CAPA,
  extensionAnexo,
  fichaAAnexo,
  nombreAnexo,
} from '@/lib/ficha-anexo';
import { RELIEVE_ATTRIBUTION, RELIEVE_DESCARGO_LICENCIA } from '@/lib/relieve';
import { fichaDePrueba, poligonoDePrueba } from '../../test/ficha-fixture';

const opciones = { origen: 'Polígono dibujado', version: '9.9.9', generado: new Date(2026, 11, 1, 9, 5) };
const fila = (resumen: [string, string][], campo: string) => resumen.find(([c]) => c === campo)?.[1];

describe('fichaAAnexo', () => {
  it('encabeza con origen, fecha local y versión', () => {
    const a = fichaAAnexo(fichaDePrueba(), opciones);
    expect(a.encabezado).toEqual([
      'Origen del polígono: Polígono dibujado',
      'Generado el 01-12-2026 09:05 con sig.gabrielpantoja.cl v9.9.9',
    ]);
    expect(a.pie).toContain('v9.9.9');
  });

  it('dice qué secciones no se pudieron consultar en vez de omitirlas', () => {
    const ficha = fichaDePrueba({
      comunas: { estado: 'sin-capa' },
      limiteUrbano: { estado: 'error' },
      areasProtegidas: { estado: 'error' },
      relieve: { estado: 'error' },
      comparables: { estado: 'error' },
    });
    const a = fichaAAnexo(ficha, opciones);
    expect(fila(a.resumen, 'Comuna')).toBe(SIN_CAPA);
    expect(fila(a.resumen, 'Límite urbano (PRC)')).toBe(CON_ERROR);
    expect(fila(a.resumen, 'Áreas protegidas (RNAP)')).toBe(CON_ERROR);
    expect(fila(a.resumen, 'Relieve')).toBe(CON_ERROR);
    expect(fila(a.resumen, 'Transacciones cercanas')).toBe(CON_ERROR);
    expect(a.pendientes).toMatchObject({ filas: [], nota: CON_ERROR });
    expect(a.porDestino).toMatchObject({ filas: [], nota: CON_ERROR });
    expect(a.detalle).toMatchObject({ filas: [], nota: CON_ERROR });
  });

  it('soporta un radio sin transacciones', () => {
    const ficha = fichaDePrueba({
      comparables: { estado: 'ok', datos: { radioM: 1000, porDestino: [], puntos: [], total: 0 } },
    });
    const a = fichaAAnexo(ficha, opciones);
    expect(fila(a.resumen, 'Transacciones cercanas')).toContain('Sin inscripciones');
    expect(a.detalle.filas).toEqual([]);
  });

  it('ordena el detalle por distancia y cuadra columnas con filas', () => {
    const a = fichaAAnexo(fichaDePrueba(), opciones);
    expect(a.detalle.filas.map((f) => f[1])).toEqual(['en el predio', '850 m']);
    for (const t of [a.pendientes, a.porDestino, a.detalle]) {
      expect(t.filas.length).toBeGreaterThan(0);
      for (const f of t.filas) expect(f).toHaveLength(t.columnas.length);
    }
    expect(a.detalle.filas[1][2]).toBe('05-03-2024');
    expect(a.porDestino.filas[0][2]).toBe('$10.700.000/ha');
  });

  it('declara el filtro de superficie similar', () => {
    const con = fichaAAnexo(fichaDePrueba(), { ...opciones, superficieSimilarHa: 10 });
    expect(fila(con.resumen, 'Transacciones cercanas')).toContain('5 ha a 20 ha');
    const sin = fichaAAnexo(fichaDePrueba(), opciones);
    expect(fila(sin.resumen, 'Transacciones cercanas')).toContain('Sin filtro de superficie');
  });

  it('siempre trae la licencia de Copernicus y el datum solo si vino por UTM', () => {
    const a = fichaAAnexo(fichaDePrueba({ relieve: { estado: 'error' } }), opciones);
    expect(a.fuentes.join(' ')).toContain(RELIEVE_ATTRIBUTION);
    expect(a.avisos).toContain(RELIEVE_DESCARGO_LICENCIA);
    expect(a.avisos).not.toContain(AVISO_DATUM);
    expect(fichaAAnexo(fichaDePrueba(), { ...opciones, desdeUtm: true }).avisos).toContain(AVISO_DATUM);
  });

  it('solo copia las columnas permitidas: ningún campo extra de la respuesta se cuela', () => {
    const ficha = fichaDePrueba();
    if (ficha.comparables.estado !== 'ok') throw new Error('fixture');
    Object.assign(ficha.comparables.datos.puntos[0], {
      comprador: 'SECRETO-1',
      vendedor: 'SECRETO-2',
      rut: 'SECRETO-3',
      observaciones: 'SECRETO-4',
    });
    expect(JSON.stringify(fichaAAnexo(ficha, opciones))).not.toContain('SECRETO');
  });
});

describe('nombreAnexo y extensionAnexo', () => {
  it('nombra el archivo solo con la fecha', () => {
    expect(nombreAnexo(new Date(2026, 11, 1))).toBe('anexo-predio-2026-12-01.pdf');
  });

  it('abarca el polígono y sus comparables', () => {
    expect(extensionAnexo(poligonoDePrueba, fichaDePrueba())).toEqual([
      [-39.83, -73.25],
      [-39.81, -73.23],
    ]);
  });
});
