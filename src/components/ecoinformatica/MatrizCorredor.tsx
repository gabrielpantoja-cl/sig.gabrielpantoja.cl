'use client';

import { memo, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { corredorCsv, nombreMes, tramosComuna, type DatosCorredor, type MesCorredor } from '@/lib/corredor';

const corta = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const color = (v: number) => `color-mix(in oklab, var(--chart-verde) ${v}%, var(--chart-verde-cero))`;
const FILA = 24;

/** Mapa de calor kilómetro × mes: cada fila es un mes, cada columna un km. */
export default function MatrizCorredor({ datos, tipico }: { datos: DatosCorredor; tipico: (number | null)[] }) {
  const { comunas, meses } = datos;
  const total = comunas.length;
  const tramos = useMemo(() => tramosComuna(comunas), [comunas]);
  const pctKm = (k: number) => `${(k / total) * 100}%`;
  const [celda, setCelda] = useState<[km: number, mes: number] | null>(null);

  function apuntar(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.floor(((e.clientX - r.left) / r.width) * total);
    const m = Math.floor(((e.clientY - r.top) / r.height) * meses.length);
    setCelda([Math.min(total - 1, Math.max(0, k)), Math.min(meses.length - 1, Math.max(0, m))]);
  }

  function tecla(e: KeyboardEvent) {
    if (e.key === 'Escape') setCelda(null);
    const paso = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!paso) return;
    e.preventDefault();
    setCelda((c) => c === null ? [0, 0] : [
      Math.min(total - 1, Math.max(0, c[0] + paso[0])),
      Math.min(meses.length - 1, Math.max(0, c[1] + paso[1])),
    ]);
  }

  function descargar() {
    const url = URL.createObjectURL(new Blob([corredorCsv(datos)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mapocho-corredor-verde.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const valor = celda && meses[celda[1]].verde[celda[0]];

  return (
    <div>
      <p role="status" className="flex min-h-10 items-center text-sm">
        {celda ? (
          <span>
            <strong className="tabular-nums">{valor === null ? 'Sin dato' : `${valor} %`}</strong> en el kilómetro{' '}
            {celda[0]}, {comunas[celda[0]].join(' / ')}, el {corta.format(Date.parse(meses[celda[1]].fecha))}
          </span>
        ) : (
          <span className="text-muted-foreground">Pasa por el gráfico para leer cada kilómetro.</span>
        )}
      </p>

      <div className="grid grid-cols-[2.25rem_1fr] text-xs text-muted-foreground">
        <span />
        <div className="relative h-0 md:h-5" aria-hidden="true">
          {tramos.filter((t) => t.hasta - t.desde >= 6).map((t) => (
            <span
              key={t.desde}
              title={t.comuna}
              className="absolute bottom-1 hidden truncate border-l border-border pl-1 leading-none md:block"
              style={{ left: pctKm(t.desde), width: pctKm(t.hasta - t.desde) }}
            >
              {t.comuna}
            </span>
          ))}
        </div>

        <div aria-hidden="true">
          {meses.map((m) => (
            <span key={m.fecha} className="flex items-center" style={{ height: FILA }}>
              {nombreMes(m.fecha).slice(0, 3)}
            </span>
          ))}
        </div>
        <svg
          viewBox={`0 0 ${total} ${meses.length}`}
          preserveAspectRatio="none"
          height={meses.length * FILA}
          role="application"
          aria-roledescription="mapa de calor"
          aria-label="Vegetación activa por kilómetro del río y mes. Flechas para recorrer kilómetros y meses."
          tabIndex={0}
          onPointerMove={apuntar}
          onPointerDown={apuntar}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setCelda(null)}
          onKeyDown={tecla}
          onBlur={() => setCelda(null)}
          className="block w-full touch-pan-y select-none rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Celdas meses={meses} />
          {celda && (
            <rect
              x={celda[0]}
              y={celda[1]}
              width={1}
              height={1}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <span />
        <div className="relative mt-1 h-4 tabular-nums" aria-hidden="true">
          {Array.from({ length: Math.floor(total / 10) + 1 }, (_, i) => i * 10).map((k) => (
            <span key={k} className="absolute" style={{ left: pctKm(k) }}>
              {k === 0 ? 'km 0' : k}
            </span>
          ))}
        </div>
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground md:hidden">
        {tramos.map((t) => (
          <li key={t.desde} className="whitespace-nowrap">
            {t.comuna} <span className="tabular-nums">{t.desde === t.hasta - 1 ? `km ${t.desde}` : `km ${t.desde}–${t.hasta}`}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <span className="shrink-0 whitespace-nowrap">0 %</span>
        <span
          className="h-2.5 w-32 shrink-0 rounded-sm"
          style={{ background: 'linear-gradient(to right in oklab, var(--chart-verde-cero), var(--chart-verde))' }}
          aria-hidden="true"
        />
        100 % de la franja con vegetación activa
      </div>

      <div className="mt-4 flex flex-wrap items-start gap-3 text-sm">
        <button type="button" onClick={descargar} className="rounded-md border border-border px-3 py-1.5 hover:bg-accent">
          Descargar datos (CSV)
        </button>
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer py-1.5">Ver como tabla: mes típico y mes más verde</summary>
          <div className="mt-2 max-h-96 max-w-lg overflow-y-auto">
            <table className="w-full text-left tabular-nums">
              <thead className="sticky top-0 bg-background">
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="py-1 font-normal">Kilómetro</th>
                  <th scope="col" className="py-1 font-normal">Comunas</th>
                  <th scope="col" className="py-1 text-right font-normal">Típico</th>
                  <th scope="col" className="py-1 text-right font-normal">Más verde</th>
                </tr>
              </thead>
              <tbody>
                {comunas.map((c, k) => (
                  <tr key={k} className="border-b border-border">
                    <td className="py-1">{k} a {k + 1}</td>
                    <td className="py-1">{c.join(' / ')}</td>
                    <td className="py-1 text-right">{tipico[k] === null ? 'Sin dato' : `${tipico[k]} %`}</td>
                    <td className="py-1 text-right">{Math.max(...meses.map((m) => m.verde[k] ?? 0))} %</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
  );
}

/** Aparte y memorizadas: mover el cursor no vuelve a pintar casi 800 celdas. */
const Celdas = memo(function Celdas({ meses }: { meses: MesCorredor[] }) {
  return meses.map((m, f) =>
    m.verde.map((v, k) => (
      <rect
        key={`${m.fecha}-${k}`}
        x={k}
        y={f}
        // Un poco más ancha que su columna: tapa la línea clara entre celdas.
        width={1.04}
        height={0.92}
        style={{ fill: v === null ? 'transparent' : color(v) }}
      />
    )));
});
