'use client';

import { useEffect, useRef, useState } from 'react';
import { arrastraArchivos } from '@/lib/kml';

/**
 * Arrastrar y soltar archivos del equipo en CUALQUIER parte de la página.
 *
 * Los listeners van en `window`, no en el contenedor del mapa:
 * - Leaflet y los paneles flotantes reciben los eventos antes que un div
 *   padre, y algunos detienen su propagación.
 * - Si el archivo cae fuera de la zona prevista, el navegador lo ABRE y el
 *   usuario pierde el SIG (filtros, medición, ficha). Con `preventDefault`
 *   en toda la ventana eso no pasa nunca.
 *
 * `dragenter`/`dragleave` se disparan al cruzar cada elemento hijo, así que
 * se lleva un contador de profundidad en vez de un booleano. Solo reacciona
 * a archivos (`dataTransfer.types` incluye «Files»): arrastrar un texto o
 * una imagen de la propia página no abre el aviso.
 *
 * Devuelve si hay archivos sobre la página, para pintar el aviso «Suelta…».
 */
export function useFileDrop(onFiles: (files: File[]) => void, enabled = true): boolean {
  const [arrastrando, setArrastrando] = useState(false);
  const depth = useRef(0);
  // El callback cambia en cada render de la página; un ref evita volver a
  // registrar los listeners cada vez.
  const onFilesRef = useRef(onFiles);
  useEffect(() => {
    onFilesRef.current = onFiles;
  }, [onFiles]);

  useEffect(() => {
    if (!enabled) return;
    const esArchivo = (e: DragEvent) => arrastraArchivos(e.dataTransfer?.types);

    const onEnter = (e: DragEvent) => {
      if (!esArchivo(e)) return;
      e.preventDefault();
      depth.current += 1;
      setArrastrando(true);
    };
    const onOver = (e: DragEvent) => {
      if (!esArchivo(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!esArchivo(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setArrastrando(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!esArchivo(e)) return;
      e.preventDefault();
      depth.current = 0;
      setArrastrando(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) onFilesRef.current(files);
    };
    // `dragend` no llega para archivos externos: si el usuario cambia de
    // ventana a medio arrastre, el `blur` apaga el aviso.
    const reset = () => {
      depth.current = 0;
      setArrastrando(false);
    };

    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('blur', reset);
      reset();
    };
  }, [enabled]);

  return arrastrando;
}
