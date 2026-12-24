import { useEffect, useState } from 'react';

const DESCARGAS = 4;

/** Baja los cuadros en orden, de a pocos, cuando `activo` pasa a verdadero. */
export function useImagenes(srcs: readonly string[], activo: boolean): ReadonlyMap<string, HTMLImageElement> {
  const [listas, setListas] = useState<ReadonlyMap<string, HTMLImageElement>>(() => new Map());
  useEffect(() => {
    if (!activo) return;
    let vigente = true;
    let siguiente = 0;
    const bajar = async () => {
      while (vigente && siguiente < srcs.length) {
        const src = srcs[siguiente++];
        const img = new Image();
        img.src = src;
        try {
          await img.decode();
        } catch {
          // cuadro ilegible: se marca igual como listo para no frenar el reloj
        } finally {
          if (vigente) setListas((m) => new Map(m).set(src, img));
        }
      }
    };
    for (let i = 0; i < DESCARGAS; i++) void bajar();
    return () => {
      vigente = false;
    };
  }, [srcs, activo]);
  return listas;
}
