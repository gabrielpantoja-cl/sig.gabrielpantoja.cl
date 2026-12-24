'use client';

import { useEffect, useRef, useState } from 'react';

const BLOQUES = Array.from({ length: 28 }, (_, i) => i);

/**
 * Pantalla de carga (la barra de bloques es su firma retro) controlada por progreso REAL (0–100), no por un
 * temporizador. El padre reporta el avance (descarga del dataset + render de
 * marcadores) y este componente solo suaviza el movimiento de la barra con un
 * acercamiento exponencial. Mientras `done` sea false la barra nunca pasa de
 * 99%, así el 100% coincide exactamente con el mapa ya pintado en pantalla:
 * sin quedarse pegada a mitad de camino ni dejar segundos en blanco al final.
 */
export function RetroLoader({
  progress,
  done,
  total = null,
  skipped = false,
  onSkip,
  onGone,
}: {
  progress: number;
  done: boolean;
  /**
   * Total de transacciones del conjunto (de `/api/dataset`). Si se conoce, el
   * contador corre de 1 hasta el total, atado al mismo avance que la barra:
   * llega al total justo cuando la barra llega al 100%.
   */
  total?: number | null;
  /** El usuario eligió explorar mientras carga: el loader se desvanece ya. */
  skipped?: boolean;
  onSkip?: () => void;
  /** El loader terminó de desvanecerse: la página vuelve a ser interactiva. */
  onGone?: () => void;
}) {
  const [shown, setShown] = useState(0);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);
  const shownRef = useRef(0);
  const targetRef = useRef(0);

  useEffect(() => {
    targetRef.current = done ? 100 : Math.min(progress, 99);
  }, [progress, done]);

  // Suavizado: la barra persigue el objetivo real, rápido cuando está lejos y
  // fino cuando está cerca, sin retroceder jamás.
  useEffect(() => {
    let raf = requestAnimationFrame(function tick() {
      const cur = shownRef.current;
      const target = targetRef.current;
      if (cur < target) {
        const next = Math.min(target, cur + Math.max(0.4, (target - cur) * 0.14));
        shownRef.current = next;
        setShown(next);
      }
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onGoneRef.current = onGone;
  }, [onGone]);

  // Cierre: cuando el padre marca done, espera a que la barra alcance el 100%
  // visual y recién entonces hace el fade-out (el mapa ya está detrás).
  useEffect(() => {
    if (!done || skipped) return;
    const id = setInterval(() => {
      if (shownRef.current < 99.5) return;
      clearInterval(id);
      shownRef.current = 100;
      setShown(100);
      setTimeout(() => setFading(true), 180);
      setTimeout(() => {
        setGone(true);
        onGoneRef.current?.();
      }, 650);
    }, 50);
    return () => clearInterval(id);
  }, [done, skipped]);

  // «Explorar mientras carga»: se desvanece sin esperar a la barra; la carga
  // sigue en segundo plano y la página avisa cuando termina.
  useEffect(() => {
    if (!skipped) return;
    const fade = setTimeout(() => setFading(true), 0);
    const end = setTimeout(() => {
      setGone(true);
      onGoneRef.current?.();
    }, 380);
    return () => {
      clearTimeout(fade);
      clearTimeout(end);
    };
  }, [skipped]);

  if (gone) return null;

  const percent = Math.floor(shown);
  const hasTotal = total != null && total > 0;
  const counted = hasTotal ? Math.max(1, Math.round((total * shown) / 100)) : 0;

  // Cubre TODA la pantalla (cabecera incluida): una viñeta que desenfoca y
  // oscurece los bordes y deja nítido el centro, donde está la barra. La página
  // de atrás queda `inert` mientras tanto (lo decide page.tsx), así que nada
  // invita a escribir o tocar antes de tiempo.
  return (
    <div
      className="sig-loader fixed inset-0 z-(--z-loader) flex items-center justify-center p-4"
      style={{
        opacity: fading ? 0 : 1,
        transition: fading ? 'opacity 0.45s ease-out' : undefined,
      }}
    >
      <div className="sig-loader-blur" aria-hidden="true" />
      <div className="sig-loader-dim" aria-hidden="true" />
      <section
        aria-labelledby="sig-loader-titulo"
        className="relative w-full max-w-sm overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-2xl"
      >
        <div className="p-6">
          <p className="font-mono text-xs tracking-[0.18em] text-primary uppercase">SIG de suelo</p>
          <h2 id="sig-loader-titulo" role="status" className="mt-1.5 text-base font-medium">
            Cargando compraventas de suelo
          </h2>

          {/* Cifras tabulares y alto fijo: el recuadro no cambia de tamaño al
              conocerse el total ni al sumar un dígito. */}
          <div className="mt-5 flex h-10 items-end justify-between gap-3 font-mono tabular-nums" aria-hidden="true">
            <span className="text-4xl leading-none font-semibold tracking-tight">
              {hasTotal ? counted.toLocaleString('es-CL') : ''}
            </span>
            <span className="text-sm leading-none text-muted-foreground">{percent} %</span>
          </div>

          <div
            role="progressbar"
            aria-labelledby="sig-loader-titulo"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="mt-3 flex h-3 gap-[3px]"
          >
            {BLOQUES.map((i) => (
              <span
                key={i}
                className={`flex-1 rounded-[1px] transition-colors duration-200 ${
                  shown >= ((i + 1) / BLOQUES.length) * 100 - 0.01 ? 'bg-primary' : 'bg-foreground/12'
                }`}
              />
            ))}
          </div>

          <p className="mt-3 text-xs text-balance text-muted-foreground">
            Registros públicos del SII y de los Conservadores de Bienes Raíces
          </p>
        </div>

        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            disabled={fading}
            className="flex min-h-12 w-full items-center justify-center gap-2 border-t border-border bg-secondary px-6 py-3 text-sm font-medium text-secondary-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          >
            Explorar el mapa mientras carga
            <span aria-hidden="true">→</span>
          </button>
        )}
      </section>
    </div>
  );
}
