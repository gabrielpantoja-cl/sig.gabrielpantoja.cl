import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  camara, colorVerde, corredorCsv, enLinea, mediana, tramoCortado, tramosComuna, verdeTipico, PUNTOS_KM, type DatosCorredor,
} from '@/lib/corredor';

describe('corredor verde', () => {
  it('la mediana ignora los meses sin dato', () => {
    expect(mediana([null, 10, 30, 20])).toBe(20);
    expect(mediana([10, 20])).toBe(15);
    expect(mediana([null])).toBeNull();
  });

  it('encuentra el tramo cortado más largo; un kilómetro sin dato lo interrumpe', () => {
    expect(tramoCortado([80, 10, 20, 70, 5, 5, 5])).toEqual([4, 7]);
    expect(tramoCortado([5, 5, null, 5])).toEqual([0, 2]);
    expect(tramoCortado([80, 90])).toEqual([0, 0]);
  });

  it('agrupa kilómetros seguidos de una comuna', () => {
    expect(tramosComuna([['A'], ['A', 'B'], ['B']])).toEqual([
      { comuna: 'A', desde: 0, hasta: 2 },
      { comuna: 'B', desde: 2, hasta: 3 },
    ]);
  });

  it('la cámara parte y termina en los extremos del río', () => {
    const eje: [number, number][] = [[0, 0], [10, 5], [20, -5], [30, 0]];
    const c = camara(eje);
    expect(enLinea(c, 0)).toEqual([0, 0]);
    expect(enLinea(c, 1)).toEqual([30, 0]);
    expect(enLinea([[0, 0], [10, 0]], 0.25)).toEqual([2.5, 0]);
  });

  it('el color va de seco a verde y distingue lo que no tiene dato', () => {
    expect(colorVerde(0)).toBe('rgb(92 78 66)');
    expect(colorVerde(100)).toBe('rgb(110 231 150)');
    expect(colorVerde(null)).not.toBe(colorVerde(0));
  });
});

describe('archivo publicado', () => {
  const datos: DatosCorredor = JSON.parse(readFileSync('public/data/mapocho-humedal.json', 'utf8'));
  const total = datos.comunas.length;

  it('trae cada kilómetro en todos los meses y el eje completo', () => {
    expect(datos.meses.every((m) => m.verde.length === total)).toBe(true);
    expect(datos.comunas.every((c) => c.length > 0)).toBe(true);
    expect(datos.eje.length).toBeGreaterThan(total * PUNTOS_KM);
    expect(verdeTipico(datos).every((v) => v !== null)).toBe(true);
  });

  it('el CSV trae una fila por kilómetro y mes', () => {
    expect(corredorCsv(datos).trim().split('\n')).toHaveLength(1 + total * datos.meses.length);
  });
});
