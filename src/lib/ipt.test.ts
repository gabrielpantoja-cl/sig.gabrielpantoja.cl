import { describe, expect, it } from 'vitest';
import { lotesTeoricos, normaDeZona, normalizarZona, IPT_ORDENANZAS } from '@/lib/ipt-normas';
import { canonicalIpt, capasEn } from '@/lib/ipt-proxy';
import { componerPng } from '@/lib/ipt-composicion';
import { rectangulo, resumirZonas } from '@/lib/ipt-predio';

const temuco = [-72.6, -38.735, -72.6, -38.735];

describe('índice de IPT', () => {
  it('encuentra el PRC de Temuco y no el de Valdivia en un punto de Temuco', () => {
    const nombres = capasEn(temuco, 'comunal', ['zonificacion']).map((c) => c.nombre);
    expect(nombres).toContain('PRC_Temuco');
    expect(nombres).not.toContain('PRC_Valdivia');
  });

  it('no devuelve nada en medio del Pacífico', () => {
    expect(capasEn([-90, -30, -89, -29], 'comunal', ['zonificacion'])).toEqual([]);
  });
});

describe('normas curadas', () => {
  it('ZHR5 de Temuco: subdivisión predial mínima 200 m²', () => {
    expect(normaDeZona('PRC_Araucania/PRC_Temuco', 'ZHR5')).toMatchObject({ sdpmM2: 200, pagina: 29 });
  });

  it('no se presta a otro plan ni inventa zonas', () => {
    expect(normaDeZona('PRC_Los_Rios/PRC_Valdivia', 'ZHR5')).toBeNull();
    expect(normaDeZona('PRC_Araucania/PRC_Temuco', 'AV')).toBeNull();
    expect(normaDeZona('PRC_Araucania/PRC_Temuco', null)).toBeNull();
  });

  it('normaliza guiones y espacios', () => {
    expect(normalizarZona('zr - 5')).toBe('ZR5');
  });

  it('cubre las 27 zonas de la ordenanza de Temuco con superficies positivas', () => {
    const zonas = Object.values(IPT_ORDENANZAS[0].zonas);
    expect(zonas).toHaveLength(27);
    expect(zonas.every((z) => z.sdpmM2 > 0)).toBe(true);
  });

  it('lotes teóricos redondea hacia abajo', () => {
    expect(lotesTeoricos(999, 200)).toBe(4);
    expect(lotesTeoricos(199, 200)).toBe(0);
  });
});

describe('canonicalIpt', () => {
  const [capa] = capasEn(temuco, 'comunal', ['zonificacion']).filter((c) => c.nombre === 'PRC_Temuco');

  it('lee alias de identify y nombres de campo de query por igual', () => {
    const alias = canonicalIpt(capa, { Zona: 'ZHR5', 'Nombre de zona': 'La Frontera', 'Uso prohibido': 'Null' });
    const campo = canonicalIpt(capa, { ZONA: 'ZHR5', NOM: 'La Frontera', UPROH: ' ' });
    expect(alias).toEqual(campo);
    expect(alias.usosProhibidos).toBeNull();
    expect(alias.norma?.sdpmM2).toBe(200);
  });

  it('descarta campos que no conoce', () => {
    expect(JSON.stringify(canonicalIpt(capa, { Shape: 'Polygon', secreto: 'x' }))).not.toContain('secreto');
  });
});

describe('componerPng', () => {
  it('lo opaco tapa y lo transparente deja ver', () => {
    const base = new Uint8Array([10, 20, 30, 255, 10, 20, 30, 255]);
    componerPng(base, [new Uint8Array([200, 0, 0, 255, 0, 0, 0, 0])]);
    expect([...base]).toEqual([200, 0, 0, 255, 10, 20, 30, 255]);
  });
});

describe('zonificación del predio', () => {
  const [capa] = capasEn(temuco, 'comunal', ['zonificacion']).filter((c) => c.nombre === 'PRC_Temuco');
  const geometria = { type: 'Polygon', coordinates: [[[-72.61, -38.74], [-72.6, -38.74], [-72.6, -38.73], [-72.61, -38.74]]] };
  const poligonos = ['ZHR5', 'ZHR5', 'AV'].map((ZONA) => ({ geometria, zona: canonicalIpt(capa, { ZONA }) }));

  it('el rectángulo envuelve el predio', () => {
    expect(rectangulo(geometria)).toEqual([-72.61, -38.74, -72.6, -38.73]);
  });

  it('suma por zona, calcula lotes y descarta roces', () => {
    const { zonas } = resumirZonas(poligonos, new Map([[0, 300], [1, 150], [2, 0.4]]), 900);
    expect(zonas).toHaveLength(1);
    expect(zonas[0]).toMatchObject({ zona: 'ZHR5', ha: 0.045, pct: 50, lotes: 2 });
  });
});
