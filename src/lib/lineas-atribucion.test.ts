import { describe, expect, it } from 'vitest';
import { lineasAtribucion } from '@/lib/lineas-atribucion';

const medir = (t: string) => t.length;

describe('líneas de atribución del PNG', () => {
  it('una sola línea si cabe; ninguna sin fuentes', () => {
    expect(lineasAtribucion(['OSM', 'DGA'], medir, 40)).toEqual(['OSM · DGA']);
    expect(lineasAtribucion([], medir, 40)).toEqual([]);
  });

  it('corta entre fuentes y no pierde ninguna', () => {
    const fuentes = ['Esri, Maxar, Earthstar', 'DGA · Banco Nacional de Aguas', 'Copernicus Sentinel'];
    const lineas = lineasAtribucion(fuentes, medir, 32);
    expect(lineas).toEqual(fuentes);
    expect(lineas.every((l) => l.length <= 32)).toBe(true);
  });

  it('una fuente más larga que la línea se corta entre palabras', () => {
    const larga = 'Elaboración propia a partir de registros públicos del SII';
    const lineas = lineasAtribucion(['OSM', larga, 'DGA'], medir, 24);
    expect(lineas.every((l) => l.length <= 24)).toBe(true);
    expect(lineas.join(' ').replaceAll(' · ', ' ')).toBe(`OSM ${larga} DGA`);
  });
});
