import { describe, expect, it } from 'vitest';
import { grillaTeselas } from '@/lib/grilla-teselas';

/** Píxel de mundo de Valdivia en un zoom cualquiera. */
const valdivia = (zoom: number) => {
  const n = 256 * 2 ** zoom;
  const lat = (-39.8142 * Math.PI) / 180;
  return { x: ((-73.2459 + 180) / 360) * n, y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n };
};
const vista = (zoom: number) => {
  const c = valdivia(zoom);
  return { min: { x: c.x - 500, y: c.y - 350 }, max: { x: c.x + 500, y: c.y + 350 } };
};

describe('grilla de teselas del PNG', () => {
  // 14,5 (rueda del ratón), 14 (botones) y 21 sobre un fondo que llega a z19.
  it.each([[14.5, 15], [14.25, 14], [14, 14], [21, 19]])('zoom %s con teselas z%s: pide las del lugar y calzan', (zoom, tileZoom) => {
    const { min, max, rect } = grillaTeselas(vista(zoom), zoom, tileZoom, 256);
    const real = valdivia(tileZoom);
    const [tx, ty] = [Math.floor(real.x / 256), Math.floor(real.y / 256)];
    expect(tx).toBeGreaterThanOrEqual(min.x);
    expect(tx).toBeLessThanOrEqual(max.x);
    expect(ty).toBeGreaterThanOrEqual(min.y);
    expect(ty).toBeLessThanOrEqual(max.y);
    // Valdivia, centro de la vista, cae en el centro del lienzo.
    const r = rect(tx, ty);
    expect(Math.abs(r.x + (real.x / 256 - tx) * r.w - 500)).toBeLessThan(1.5);
    expect(Math.abs(r.y + (real.y / 256 - ty) * r.h - 350)).toBeLessThan(1.5);
    // Sin rendijas y cubriendo todo el lienzo.
    expect(rect(tx + 1, ty).x).toBe(r.x + r.w);
    expect(rect(min.x, min.y).x).toBeLessThanOrEqual(0);
    const fin = rect(max.x, max.y);
    expect(fin.x + fin.w).toBeGreaterThanOrEqual(1000);
    expect(fin.y + fin.h).toBeGreaterThanOrEqual(700);
  });
});
