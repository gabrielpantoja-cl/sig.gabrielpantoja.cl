'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { diaDelAnio, masCercano, pct, tramos, type PuntoNieve } from '@/lib/nieve';

const ALTO = 320;
const M = { arriba: 16, derecha: 14, abajo: 28, izquierda: 40 };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const INICIO_MES = MESES.map((_, i) => diaDelAnio(`2001-${String(i + 1).padStart(2, '0')}-01`));

const corta = (fecha: string) => `${Number(fecha.slice(8))} ${MESES[Number(fecha.slice(5, 7)) - 1]} ${fecha.slice(0, 4)}`;

/** Un año por línea sobre el mismo calendario: el foco y el comparado en
 *  color, los demás en gris como contexto. */
export default function GraficoNieve({
  anios,
  foco,
  comparado,
}: {
  anios: Map<number, PuntoNieve[]>;
  foco: number;
  comparado: number;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(720);
  const [dia, setDia] = useState<number | null>(null);

  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setAncho(Math.max(280, e.contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const x = (d: number) => M.izquierda + (d / 364) * (ancho - M.izquierda - M.derecha);
  const y = (v: number) => M.arriba + (1 - v / 100) * (ALTO - M.arriba - M.abajo);
  const trazo = (puntos: PuntoNieve[]) =>
    tramos(puntos)
      .map((t) => t.map((p, i) => `${i ? 'L' : 'M'}${x(diaDelAnio(p.fecha)).toFixed(1)},${y(p.nieve).toFixed(1)}`).join('') + 'h0')
      .join('');

  const series = useMemo(
    () => [
      { anio: comparado, color: 'var(--chart-comparado)', puntos: anios.get(comparado) ?? [] },
      { anio: foco, color: 'var(--chart-foco)', puntos: anios.get(foco) ?? [] },
    ],
    [anios, foco, comparado],
  );
  const contexto = [...anios].filter(([a]) => a !== foco && a !== comparado);
  /** Días con medición en alguno de los dos años: el cursor salta entre ellos. */
  const dias = useMemo(
    () => [...new Set(series.flatMap((s) => s.puntos.map((p) => diaDelAnio(p.fecha))))].sort((a, b) => a - b),
    [series],
  );
  const lectura = dia === null
    ? null
    : series.map((s) => ({ ...s, punto: masCercano(s.puntos, dia) })).reverse();

  function mover(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const objetivo = ((e.clientX - r.left - M.izquierda) / (ancho - M.izquierda - M.derecha)) * 364;
    setDia(dias.reduce((m, d) => (Math.abs(d - objetivo) < Math.abs(m - objetivo) ? d : m), dias[0]));
  }

  function tecla(e: KeyboardEvent) {
    const paso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Escape') setDia(null);
    if (!paso) return;
    e.preventDefault();
    const i = dia === null ? (paso > 0 ? -1 : dias.length) : dias.indexOf(dia);
    setDia(dias[Math.min(dias.length - 1, Math.max(0, i + paso))]);
  }

  return (
    <div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {[...series].reverse().map((s) => (
          <li key={s.anio} className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded" style={{ background: s.color }} aria-hidden="true" />
            {s.anio}
          </li>
        ))}
        <li className="flex items-center gap-1.5 text-muted-foreground">
          <span className="h-0.5 w-4 rounded bg-(--chart-contexto)" aria-hidden="true" />
          Los demás años
        </li>
      </ul>
      <div ref={caja} className="relative mt-2">
        <svg
          width={ancho}
          height={ALTO}
          viewBox={`0 0 ${ancho} ${ALTO}`}
          role="application"
          aria-roledescription="gráfico"
          aria-label={`Superficie nevada por día del año, ${foco} y ${comparado}. Flechas izquierda y derecha para recorrer las fechas.`}
          tabIndex={0}
          onPointerMove={mover}
          onPointerDown={mover}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setDia(null)}
          onKeyDown={tecla}
          onBlur={() => setDia(null)}
          className="block max-w-full touch-pan-y select-none rounded focus-visible:outline-2 focus-visible:outline-primary"
        >
          {[0, 25, 50, 75, 100].map((v) => (
            <g key={v}>
              <line x1={M.izquierda} x2={ancho - M.derecha} y1={y(v)} y2={y(v)} stroke="var(--border)" />
              <text x={M.izquierda - 6} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {v} %
              </text>
            </g>
          ))}
          {MESES.map((m, i) =>
            ancho < 520 && i % 2 ? null : (
              <text key={m} x={x(INICIO_MES[i] + 15)} y={ALTO - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                {m}
              </text>
            ),
          )}
          {contexto.map(([a, puntos]) => (
            <path key={a} d={trazo(puntos)} fill="none" stroke="var(--chart-contexto)" strokeWidth={1} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {dia !== null && (
            <line x1={x(dia)} x2={x(dia)} y1={M.arriba} y2={ALTO - M.abajo} stroke="var(--muted-foreground)" />
          )}
          {series.map((s) => (
            <path key={s.anio} d={trazo(s.puntos)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {lectura?.map(({ anio, color, punto }) =>
            punto ? (
              <circle key={anio} cx={x(diaDelAnio(punto.fecha))} cy={y(punto.nieve)} r={5} fill={color} stroke="var(--background)" strokeWidth={2} />
            ) : null,
          )}
        </svg>
        {lectura && dia !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-2 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-sm"
            style={x(dia) > ancho / 2 ? { right: ancho - x(dia) + 10 } : { left: x(dia) + 10 }}
          >
            {lectura.map(({ anio, color, punto }) => (
              <p key={anio} className="flex items-center gap-2 whitespace-nowrap">
                <span className="h-0.5 w-3 rounded" style={{ background: color }} aria-hidden="true" />
                <strong className="tabular-nums">{punto ? pct(punto.nieve) : 'Sin fecha clara'}</strong>
                <span className="text-muted-foreground">{punto ? corta(punto.fecha) : anio}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
