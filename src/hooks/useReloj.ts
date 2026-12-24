import { useEffect, type Dispatch, type SetStateAction } from 'react';

/** Lleva `avance` de 0 a 1 en `segundos` mientras `corriendo`. */
export function useReloj(
  corriendo: boolean,
  segundos: number,
  setAvance: Dispatch<SetStateAction<number>>,
): void {
  useEffect(() => {
    if (!corriendo) return;
    let raf = 0;
    let previo = performance.now();
    const paso = (ahora: number) => {
      const dt = Math.min(0.1, Math.max(0, ahora - previo) / 1000);
      previo = ahora;
      setAvance((a) => Math.min(1, a + dt / segundos));
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [corriendo, segundos, setAvance]);
}
