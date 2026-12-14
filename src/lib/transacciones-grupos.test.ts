import { describe, expect, it } from 'vitest';
import {
  agrupar,
  AVISO_MUESTRA,
  avisoFiltrosInexactos,
  CELDA_PX,
  contadorGrupos,
  esGrupoPrecalculado,
  filtrosInexactos,
  parsePares,
  posicionEnTesela,
  textoConteo,
  unirSinDuplicar,
  type GrupoPrecalculado,
  type Item,
} from '@/lib/transacciones-grupos';

const EXTENT = 4096;

describe('posicionEnTesela: buffer [0, extent)', () => {
  it('descarta lo que cae en el buffer, también justo en el borde derecho/inferior', () => {
    expect(posicionEnTesela(12, 10, 20, -1, 100, EXTENT)).toBeNull();
    expect(posicionEnTesela(12, 10, 20, 100, -64, EXTENT)).toBeNull();
    expect(posicionEnTesela(12, 10, 20, EXTENT, 100, EXTENT)).toBeNull();
    expect(posicionEnTesela(12, 10, 20, 100, EXTENT + 30, EXTENT)).toBeNull();
    expect(posicionEnTesela(12, 10, 20, 0, 0, EXTENT)).toEqual({ X: 10 / 4096, Y: 20 / 4096 });
  });

  it('un punto repetido en el buffer de dos teselas vecinas se cuenta una sola vez', () => {
    // El punto está a 1/4 de la tesela x=11. La vecina x=10 lo repite en su buffer (gx = extent + extent/4).
    const enSuTesela = posicionEnTesela(12, 11, 20, EXTENT / 4, 500, EXTENT);
    const enLaVecina = posicionEnTesela(12, 10, 20, EXTENT + EXTENT / 4, 500, EXTENT);
    expect(enSuTesela).not.toBeNull();
    expect(enLaVecina).toBeNull();
  });

  it('unirSinDuplicar deja un solo punto por id entre teselas', () => {
    const a = [{ id: 'x' }, { id: 'y' }];
    const b = [{ id: 'y' }, { id: 'z' }];
    expect(unirSinDuplicar([a, b]).map((p) => p.id)).toEqual(['x', 'y', 'z']);
  });
});

describe('parsePares / esquema precalculado', () => {
  it('lee destino:año:conteo, con destino o año vacíos como null', () => {
    expect(parsePares('A:2024:12,H:2025:4,:2023:1,W::2')).toEqual([
      { destino: 'A', anio: 2024, n: 12 },
      { destino: 'H', anio: 2025, n: 4 },
      { destino: null, anio: 2023, n: 1 },
      { destino: 'W', anio: null, n: 2 },
    ]);
    expect(parsePares('')).toEqual([]);
  });

  it('rechaza entero un texto mal formado (un conteo a medias sería falso)', () => {
    expect(parsePares('A:2024:12,H:25:4')).toBeNull();
    expect(parsePares('A:2024')).toBeNull();
    expect(parsePares('a:2024:3')).toBeNull();
    expect(parsePares('A:2024:0')).toBeNull();
  });

  it('distingue el .pmtiles nuevo (n + pares + comuna) de la muestra antigua', () => {
    expect(esGrupoPrecalculado({ n: 3, comuna: 'Valdivia', pares: 'H:2024:3' })).toBe(true);
    expect(esGrupoPrecalculado({ id: 's-1', comuna: 'Valdivia', destino: 'H' })).toBe(false);
    expect(esGrupoPrecalculado({ n: 0, comuna: 'Valdivia', pares: '' })).toBe(false);
  });

  it('paresf (2026-12-14) no cambia la lectura: el grupo se detecta y cuenta igual con pares', () => {
    const props = { n: 3, comuna: 'Valdivia', pares: 'H:2024:3', paresf: 'c:H:2024:2,s:H:2024:1' };
    expect(esGrupoPrecalculado(props)).toBe(true);
    expect(parsePares(props.pares)).toEqual(parsePares('H:2024:3'));
  });
});

describe('contadorGrupos: comuna + destino × año exactos', () => {
  const g: GrupoPrecalculado = {
    comuna: 'Valdivia',
    n: 21,
    pares: parsePares('A:2023:5,A:2024:7,H:2024:4,H:2025:3,:2024:1,W::1') ?? [],
  };

  it('sin filtros no hay contador (vale n)', () => {
    expect(contadorGrupos('')).toBeNull();
    expect(contadorGrupos('comuna=todas')).toBeNull();
  });

  it('comuna sola: n entero o 0', () => {
    expect(contadorGrupos('comuna=Valdivia')!(g)).toBe(21);
    expect(contadorGrupos('comuna=Osorno')!(g)).toBe(0);
  });

  it('cruce destino × año, no marginales', () => {
    expect(contadorGrupos('destinos=A&anio_min=2024&anio_max=2024')!(g)).toBe(7);
    expect(contadorGrupos('destinos=A,H&anio_min=2024')!(g)).toBe(7 + 4 + 3);
    expect(contadorGrupos('destinos=H&anio_max=2024')!(g)).toBe(4);
  });

  it('sin destino o sin año no entra en un filtro de ese campo (como el SQL)', () => {
    expect(contadorGrupos('anio_min=2024&anio_max=2024')!(g)).toBe(7 + 4 + 1);
    expect(contadorGrupos('destinos=W')!(g)).toBe(1);
    expect(contadorGrupos('destinos=W&anio_min=2000')!(g)).toBe(0);
  });

  it('comuna + destino + año juntos', () => {
    expect(contadorGrupos('comuna=Valdivia&destinos=A&anio_min=2023&anio_max=2023')!(g)).toBe(5);
    expect(contadorGrupos('comuna=Osorno&destinos=A')!(g)).toBe(0);
  });
});

describe('aviso de filtros que bajo z12 no son exactos', () => {
  it('monto y superficie, y los demás no representables', () => {
    expect(filtrosInexactos('comuna=Valdivia&destinos=H&anio_min=2024')).toEqual([]);
    expect(filtrosInexactos('uf_min=1000')).toEqual(['monto']);
    expect(filtrosInexactos('monto_max=5&sup_min=200')).toEqual(['monto', 'superficie']);
    expect(filtrosInexactos('fecha_desde=2024-01-01&rol=12')).toEqual(['fecha', 'ROL']);
    expect(filtrosInexactos('monto_min=')).toEqual([]);
  });

  it('el texto nombra los filtros y el zoom', () => {
    expect(avisoFiltrosInexactos([])).toBeNull();
    expect(avisoFiltrosInexactos(['monto', 'superficie'])).toBe(
      'Acerca el mapa (zoom 12+) para aplicar el filtro exacto de monto o superficie',
    );
    expect(avisoFiltrosInexactos(['monto', 'fecha', 'ROL'])).toContain('monto, fecha o ROL');
    expect(AVISO_MUESTRA).toContain('muestra');
  });
});

describe('agrupar', () => {
  const zi = 14;
  const escala = 256 * 2 ** zi;
  /** Item en píxeles globales del zoom zi. */
  const item = (px: number, py: number, peso = 1, ref = `${px},${py}`): Item<string> => ({
    X: px / escala, Y: py / escala, peso, ref,
  });

  it('suma los pesos de una celda y pone el anillo en el centroide ponderado', () => {
    const [g] = agrupar([item(1000, 1000, 1), item(1010, 1000, 3)], zi);
    expect(g.n).toBe(4);
    expect(g.X * escala).toBeCloseTo(1007.5);
    expect(g.refs).toHaveLength(2);
  });

  it('la grilla está anclada al mundo: el resultado no depende de qué otros puntos lejanos haya', () => {
    const base = [item(5 * CELDA_PX + 3, 7 * CELDA_PX + 3), item(5 * CELDA_PX + 9, 7 * CELDA_PX + 20)];
    const solo = agrupar(base, zi);
    const conLejanos = agrupar([...base, item(90_000, 90_000), item(120_000, 4_000)], zi);
    const mismo = conLejanos.find((g) => g.refs.includes(base[0].ref));
    expect(mismo).toMatchObject({ n: solo[0].n, X: solo[0].X, Y: solo[0].Y });
  });

  it('funde vecinos cuyos centroides quedan encimados, y no los separados', () => {
    // Dos celdas contiguas con los puntos pegados al borde común: 4 px de distancia.
    const pegados = agrupar([item(CELDA_PX - 2, 10), item(CELDA_PX + 2, 10)], zi);
    expect(pegados).toHaveLength(1);
    expect(pegados[0].n).toBe(2);
    const lejos = agrupar([item(2, 10), item(CELDA_PX * 2 - 2, 10)], zi);
    expect(lejos).toHaveLength(2);
  });

  it('ignora grupos con peso 0 (filtrados) y conserva los límites para encuadrar', () => {
    const [g, ...resto] = agrupar([item(100, 100, 0), item(110, 120, 2), item(120, 105, 1)], zi);
    expect(resto).toHaveLength(0);
    expect(g.n).toBe(3);
    expect(g.minX * escala).toBeCloseTo(110);
    expect(g.maxY * escala).toBeCloseTo(120);
  });
});

describe('textoConteo', () => {
  it('singular y separador de miles es-CL', () => {
    expect(textoConteo(1)).toBe('1 transacción');
    expect(textoConteo(1234)).toBe('1.234 transacciones');
  });
});
