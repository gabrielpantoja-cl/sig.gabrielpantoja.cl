import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import { describe, expect, it } from 'vitest';
import { pointInGeometry } from './consulta-punto';
import type { KmlFeatureProps } from './kml';
import {
  candidatosEtiqueta,
  ETIQUETA_MAX_CARACTERES,
  etiquetaCorta,
  etiquetaKml,
  etiquetasVisibles,
  kmlTieneEtiquetas,
  puntoInterior,
  textosAmbiguos,
} from './kml-etiquetas';

const f = (name: unknown, geometry: Geometry, extra: object = {}): Feature<Geometry, KmlFeatureProps> => ({
  type: 'Feature',
  properties: { name, ...extra },
  geometry,
});
const fc = (...features: Feature<Geometry, KmlFeatureProps>[]): FeatureCollection<Geometry, KmlFeatureProps> => ({
  type: 'FeatureCollection',
  features,
});
const punto = (lng: number, lat: number): Geometry => ({ type: 'Point', coordinates: [lng, lat] });
const caja = (x: number, y: number, w = 1, h = 1): Position[][] => [
  [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]],
];
const poligono = (x: number, y: number): Geometry => ({ type: 'Polygon', coordinates: caja(x, y) });
const textos = (c: { texto: string }[]) => c.map((e) => e.texto);

describe('etiquetaCorta', () => {
  it.each([
    ['53-B', '53-B'],
    ['53-B (84 m²)', '53-B'],
    ['Lote 53-B', '53-B'],
    ['Lote 53-B (84 m²)', '53-B'],
    ['LOTE 5-B (1.284,5 m2)', '5-B'],
    ['Lote 4 - 500 m²', '4'],
    ['Lote 53 - B', '53-B'],
    ['Lote 53 B', '53 B'],
    ['Lote N° 4', '4'],
    ['Lote Nº4', '4'],
    ['Lote número 12', '12'],
    ['Lt. 5B', '5B'],
    ['LT5-B', '5-B'],
    ['Lote #7', '7'],
    ['Lote A', 'A'],
    ['Lote A-1 (0,5 ha)', 'A-1'],
    ['Lote 4 Manzana C', '4'],
    ['Lote 4 - Manzana C', '4'],
    ['Lote 4 Rol 123-4', '4'],
    ['Lote 4 Juan Pérez', '4'],
  ])('«%s» → «%s»', (nombre, corto) => {
    expect(etiquetaCorta(nombre)).toBe(corto);
  });

  it.each([
    'Lotes 81-100', 'Lote 4 y 5', 'Lote 4, 5 y 6', 'Lote 10 al 12', 'Lote 4/5',
    'Servidumbre Lote 4', 'Lote a construir', 'LOTE A CONSTRUIR', 'Lote norte', 'Loteo 4',
    'Lote 4 bis', 'Lote 4 a', 'Lote 4/A', 'Lote 4.A', 'Lote 4_A', 'Lote 4 resto', 'Lote 4 A resto',
    'Lote 4 (servidumbre)', 'Lote 4 y B', 'Lote 4; 5', 'Lote 4 hasta 8', 'Lote 53 b', 'Lote 4-A-B',
    'Lote 4 expropiación', '21 de Mayo', 'Lote 53 m2', 'Casa patronal', 'Lote', 'Lote 4.5',
  ])('deja completo «%s»', (nombre) => {
    expect(etiquetaCorta(nombre)).toBe(nombre);
  });
});

describe('etiquetaKml', () => {
  it('respeta el modo y el nombre que viene como objeto HTML', () => {
    const props = { name: { '@type': 'html', value: ' Lote  4 (523 m²) ' } };
    expect(etiquetaKml(props, 'numero')).toBe('4');
    expect(etiquetaKml(props, 'completo')).toBe('Lote 4 (523 m²)');
  });

  it('sin nombre o con label-scale 0 no hay etiqueta', () => {
    expect(etiquetaKml({}, 'numero')).toBe('');
    expect(etiquetaKml(null, 'numero')).toBe('');
    expect(etiquetaKml({ name: '53-B', 'label-scale': 0 }, 'numero')).toBe('');
    expect(etiquetaKml({ name: '53-B', 'label-scale': 1.1 }, 'numero')).toBe('53-B');
  });

  it('recorta nombres largos y no interpreta HTML', () => {
    expect(etiquetaKml({ name: 'x'.repeat(90) }, 'completo')).toHaveLength(ETIQUETA_MAX_CARACTERES);
    expect(etiquetaKml({ name: '<b>4</b>' }, 'numero')).toBe('<b>4</b>');
  });
});

describe('candidatosEtiqueta', () => {
  it('rotula los pines y no repite el polígono que los contiene', () => {
    const c = candidatosEtiqueta(fc(f('Faja 53', poligono(0, 0)), f('53-B', punto(0.5, 0.5))), 'numero');
    expect(c).toEqual([{ lat: 0.5, lng: 0.5, texto: '53-B', tipo: 'punto' }]);
  });

  it('no repite el polígono con el mismo texto y el pin apenas afuera', () => {
    const c = candidatosEtiqueta(fc(f('Lote 53-B (84 m²)', poligono(0, 0)), f('53-B', punto(1.05, 0.5))), 'numero');
    expect(textos(c)).toEqual(['53-B']);
    expect(c[0].tipo).toBe('punto');
  });

  it('rotula el polígono sin pin, después de los pines', () => {
    const c = candidatosEtiqueta(fc(f('Lote 1', poligono(0, 0)), f('Lote 2', punto(9, 9))), 'numero');
    expect(c.map((e) => [e.texto, e.tipo])).toEqual([['2', 'punto'], ['1', 'poligono']]);
  });

  it('un pin con la etiqueta oculta no calla al polígono', () => {
    const c = candidatosEtiqueta(
      fc(f('Lote 1', poligono(0, 0)), f('x', punto(0.5, 0.5), { 'label-scale': 0 })), 'numero');
    expect(textos(c)).toEqual(['1']);
  });

  it('pin y polígono en un mismo Placemark dan una sola etiqueta', () => {
    const g: Geometry = { type: 'GeometryCollection', geometries: [poligono(0, 0), punto(5, 5)] };
    expect(candidatosEtiqueta(fc(f('Lote 3', g)), 'numero')).toEqual([
      { lat: 5, lng: 5, texto: '3', tipo: 'punto' },
    ]);
  });

  it('muestra el nombre completo si dos lotes distintos acortan igual', () => {
    const c = candidatosEtiqueta(
      fc(f('Lote 4 Manzana C', punto(0, 0)), f('Lote 4 Manzana D', punto(1, 1)), f('Lote 5', punto(2, 2))), 'numero');
    expect(textos(c)).toEqual(['Lote 4 Manzana C', 'Lote 4 Manzana D', '5']);
  });

  it('compara los nombres también entre capas', () => {
    const c = fc(f('Lote 4 Manzana C', punto(0, 0)));
    const d = fc(f('Lote 4 Manzana D', punto(1, 1)));
    expect(textos(candidatosEtiqueta(c, 'numero', textosAmbiguos([c, d], 'numero')))).toEqual(['Lote 4 Manzana C']);
    expect([...textosAmbiguos([c, fc(f('Lote 4 Manzana C (9 m²)', punto(1, 1)))], 'numero')]).toEqual([]);
  });

  it('un nombre largo conserva el final, que distingue al lote, y no calla al vecino', () => {
    const largo = (n: number) => `Proyecto Subdivisión Fundo Santa Elena - Lote ${n}`;
    for (const modo of ['numero', 'completo'] as const) {
      const t = textos(candidatosEtiqueta(fc(f(largo(1), punto(1.1, 0.5)), f(largo(2), poligono(0, 0))), modo));
      expect(t).toHaveLength(2);
      expect(t[0]).toMatch(/Lote 1$/);
      expect(t[1]).toMatch(/Lote 2$/);
    }
  });

  it('las líneas no llevan etiqueta', () => {
    const linea = fc(f('Camino', { type: 'LineString', coordinates: [[0, 0], [1, 1]] }));
    expect(candidatosEtiqueta(linea, 'numero')).toEqual([]);
    expect(kmlTieneEtiquetas(linea)).toBe(false);
    expect(kmlTieneEtiquetas(fc(f('4', punto(0, 0))))).toBe(true);
  });
});

describe('puntoInterior', () => {
  const dentro = (coordinates: Position[][]) => {
    const p = puntoInterior(coordinates);
    expect(p).not.toBeNull();
    expect(pointInGeometry(p![0], p![1], { type: 'Polygon', coordinates })).toBe(true);
    return p!;
  };

  it('queda dentro de un lote en L, de una faja diagonal y de uno con hueco', () => {
    dentro([[[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10], [0, 0]]]);
    dentro([[[0, 0], [10, 9.9], [10, 10], [0, 0.1], [0, 0]]]);
    dentro([...caja(0, 0, 10, 10), ...caja(2, 2, 6, 6)]);
  });

  it('en un cuadrado cae cerca del centro', () => {
    const [x, y] = dentro(caja(0, 0));
    expect(Math.abs(x - 0.5)).toBeLessThan(0.08);
    expect(Math.abs(y - 0.5)).toBeLessThan(0.08);
  });

  it('un anillo degenerado no tiene punto', () => {
    expect(puntoInterior([[[0, 0], [1, 1]]])).toBeNull();
    expect(puntoInterior([[[0, 0], [0, 0], [0, 0]]])).toBeNull();
  });
});

describe('etiquetasVisibles', () => {
  const c = (x: number) => ({ x, y: 0, ancho: 10, alto: 10 });
  it('descarta la que pisa a una anterior y conserva las que solo se tocan', () => {
    expect(etiquetasVisibles([c(0), c(5), c(10)])).toEqual([0, 2]);
  });
  it('`todas` omite el descarte pero no el tope', () => {
    expect(etiquetasVisibles([c(0), c(1), c(2)], { todas: true, max: 2 })).toEqual([0, 1]);
  });
});
