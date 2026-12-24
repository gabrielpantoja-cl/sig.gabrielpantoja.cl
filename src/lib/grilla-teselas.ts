/** Grilla de teselas del export PNG. Pura: sin Leaflet, para poder probarla. */

export interface RectTesela {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Punto {
  x: number;
  y: number;
}

/**
 * Teselas del nivel `tileZoom` que cubren `vista` (píxeles de mundo en `zoom`)
 * y dónde va cada una en el lienzo. Los bordes se redondean igual en ambos
 * lados: dos teselas vecinas comparten el píxel y no queda una rendija.
 */
export function grillaTeselas(
  vista: { min?: Punto; max?: Punto },
  zoom: number,
  tileZoom: number,
  tileSize: number,
): { min: Punto; max: Punto; rect: (x: number, y: number) => RectTesela } {
  const min = vista.min ?? { x: NaN, y: NaN };
  const max = vista.max ?? { x: NaN, y: NaN };
  const lado = tileSize * 2 ** (zoom - tileZoom);
  const borde = (i: number, origen: number) => Math.floor(i * lado - origen);
  return {
    min: { x: Math.floor(min.x / lado), y: Math.floor(min.y / lado) },
    max: { x: Math.floor(max.x / lado), y: Math.floor(max.y / lado) },
    rect: (x, y) => {
      const x0 = borde(x, min.x);
      const y0 = borde(y, min.y);
      return { x: x0, y: y0, w: borde(x + 1, min.x) - x0, h: borde(y + 1, min.y) - y0 };
    },
  };
}
