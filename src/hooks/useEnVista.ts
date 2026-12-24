import { useEffect, useState, type RefObject } from 'react';

/** `true` mientras el elemento cumple el umbral de visibilidad. */
export function useEnVista(ref: RefObject<Element | null>, opciones: { umbral?: number; margen?: string } = {}): boolean {
  const { umbral = 0, margen = '0px' } = opciones;
  const [enVista, setEnVista] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => setEnVista(e.isIntersecting), { threshold: umbral, rootMargin: margen });
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref, umbral, margen]);
  return enVista;
}
