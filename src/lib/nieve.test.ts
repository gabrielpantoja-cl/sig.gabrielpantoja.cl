import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { diaDelAnio, estadoVideo, masCercano, nieveCsv, porAnio, tramos, type PuntoNieve } from './nieve';

const p = (fecha: string, nieve = 10): PuntoNieve => ({
  fecha, nieve, valido: 99.5, satelite: 'S2B', escena: 'S2B_19HCD_x',
});

describe('nieve', () => {
  it('superpone la misma fecha de años bisiestos y comunes', () => {
    expect(diaDelAnio('2024-11-28')).toBe(diaDelAnio('2025-11-28'));
    expect(diaDelAnio('2026-01-01')).toBe(0);
    expect(diaDelAnio('2026-12-31')).toBe(364);
  });

  it('corta la línea donde falta más de un mes y medio', () => {
    const t = tramos([p('2026-01-01'), p('2026-01-20'), p('2026-05-01'), p('2026-05-06')]);
    expect(t.map((x) => x.length)).toEqual([2, 2]);
  });

  it('busca la fecha más cercana y no fuerza una lejana', () => {
    const puntos = [p('2025-06-01'), p('2025-06-20')];
    expect(masCercano(puntos, diaDelAnio('2026-06-18'))?.fecha).toBe('2025-06-20');
    expect(masCercano(puntos, diaDelAnio('2026-11-28'))).toBeNull();
  });

  it('agrupa por año y exporta con coma decimal', () => {
    expect([...porAnio([p('2025-12-31'), p('2026-01-01')]).keys()]).toEqual([2025, 2026]);
    expect(nieveCsv([p('2026-11-28', 75.2)])).toContain('2026-11-28;75,2;99,5;S2B;');
  });
});

describe('estadoVideo', () => {
  const fechas = ['2026-01-01', '2026-01-11', '2026-02-20'];

  it('muestra siempre el último cuadro medido', () => {
    expect(estadoVideo(fechas, 0)).toEqual({ indice: 0, dia: 0, hueco: false });
    expect(estadoVideo(fechas, 0.19).indice).toBe(0);
    expect(estadoVideo(fechas, 0.2).indice).toBe(1);
    expect(estadoVideo(fechas, 1).indice).toBe(2);
    expect(estadoVideo(fechas, 7).indice).toBe(2);
  });

  it('avisa cuando el reloj avanza sin fechas claras', () => {
    expect(estadoVideo(fechas, 0.4).hueco).toBe(false);
    expect(estadoVideo(fechas, 0.8)).toMatchObject({ indice: 1, hueco: true });
  });
});

describe('datos publicados', () => {
  const datos = JSON.parse(readFileSync('public/data/mapocho-nieve.json', 'utf8')) as {
    serie: { fecha: string; nieveNdsi: number; valido: number }[];
    cuadros: { fecha: string; nieveNdsi: number; archivo: string }[];
    video: { fecha: string; nieveNdsi: number; archivo: string }[];
  };

  it('cada cuadro existe y repite la cifra de la serie', () => {
    for (const c of [...datos.cuadros, ...datos.video]) {
      expect(existsSync(`public/data/${c.archivo}`)).toBe(true);
      expect(datos.serie.some((s) => s.fecha === c.fecha && s.nieveNdsi === c.nieveNdsi)).toBe(true);
    }
  });

  it('la serie está en rango y ordenada', () => {
    for (const s of datos.serie) {
      expect(s.nieveNdsi).toBeGreaterThanOrEqual(0);
      expect(s.nieveNdsi).toBeLessThanOrEqual(100);
      expect(s.valido).toBeGreaterThanOrEqual(80);
    }
    const fechas = datos.serie.map((s) => s.fecha);
    expect([...fechas].sort()).toEqual(fechas);
  });
});
