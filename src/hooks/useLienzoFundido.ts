import { useEffect } from 'react';
import type { Matriz } from '@/lib/paisajes';

const FUNDIDO_MS = 220;

/**
 * Pinta `imagen` en el lienzo con un fundido corto sobre la anterior. Con
 * `matriz` la imagen entra girada y escalada (UTM → Mercator); sin ella llena
 * el lienzo.
 */
export function useLienzoFundido(
  canvas: HTMLCanvasElement | null,
  imagen: HTMLImageElement | undefined,
  alInstante: boolean,
  matriz?: Matriz,
): void {
  useEffect(() => {
    const ctx = canvas?.getContext('2d');
    // Un cuadro que no se pudo bajar mide 0: se conserva el anterior.
    if (!canvas || !ctx || !imagen?.naturalWidth) return;
    let raf = 0;
    const inicio = performance.now();
    const base = document.createElement('canvas');
    base.width = canvas.width;
    base.height = canvas.height;
    base.getContext('2d')?.drawImage(canvas, 0, 0);
    const pintar = (ahora: number) => {
      const alfa = alInstante ? 1 : Math.min(1, Math.max(0, (ahora - inicio) / FUNDIDO_MS));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1;
      ctx.drawImage(base, 0, 0);
      ctx.globalAlpha = alfa;
      if (matriz) {
        ctx.setTransform(...matriz);
        ctx.drawImage(imagen, 0, 0);
      } else {
        ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height);
      }
      if (alfa < 1) raf = requestAnimationFrame(pintar);
    };
    raf = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(raf);
  }, [canvas, imagen, alInstante, matriz]);
}
