'use client';

import { useMemo, useState } from 'react';
import ComparadorNieve from '@/components/ecoinformatica/ComparadorNieve';
import GraficoNieve from '@/components/ecoinformatica/GraficoNieve';
import { nieveCsv, pct, porAnio, type CuadroNieve, type PuntoNieve } from '@/lib/nieve';

export default function CapituloNieve({ serie, cuadros }: { serie: PuntoNieve[]; cuadros: CuadroNieve[] }) {
  const despues = cuadros[cuadros.length - 1];
  const anteriores = cuadros.slice(0, -1);
  const [anio, setAnio] = useState(anteriores[anteriores.length - 1].anio);
  const antes = anteriores.find((c) => c.anio === anio) ?? anteriores[0];
  const anios = useMemo(() => porAnio(serie), [serie]);

  function descargar() {
    const url = URL.createObjectURL(new Blob([nieveCsv(serie)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mapocho-nieve.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <h2 className="mt-8 text-xl font-semibold">Compara dos años</h2>
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">Comparar {despues.anio} con</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {anteriores.map((c) => (
            <label
              key={c.anio}
              className="cursor-pointer rounded-full border border-border px-3 py-1.5 text-sm tabular-nums hover:bg-accent has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input type="radio" name="anio" className="sr-only" checked={c.anio === anio} onChange={() => setAnio(c.anio)} />
              {c.anio}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <ComparadorNieve antes={antes} despues={despues} />
        <div className="flex flex-col justify-center gap-4">
          <p className="text-sm text-muted-foreground">Superficie con nieve o hielo a fines de noviembre</p>
          <div className="flex gap-8">
            {[
              { c: antes, color: 'var(--chart-comparado)' },
              { c: despues, color: 'var(--chart-foco)' },
            ].map(({ c, color }) => (
              <p key={c.anio}>
                <span className="flex items-center gap-2 text-sm">
                  <span className="h-0.5 w-4 rounded" style={{ background: color }} aria-hidden="true" />
                  {c.anio}
                </span>
                <span className="text-4xl font-semibold">{pct(c.nieve)}</span>
              </p>
            ))}
          </div>
          <p className="text-sm">
            Arrastra la cortina para ver el cambio. Es el mismo recuadro de 15 × 20 km sobre Yerba Loca y Los Bronces, en
            la fecha despejada más cercana al 28 de noviembre.
          </p>
        </div>
      </div>

      <section className="aparece mt-10">
        <h2 className="text-base font-medium">El año completo</h2>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">
          Porcentaje del recuadro con nieve o hielo, solo en fechas despejadas. La línea se corta donde pasan más de 45
          días sin ver el suelo.
        </p>
        <GraficoNieve anios={anios} foco={despues.anio} comparado={antes.anio} />
        <div className="mt-3 flex flex-wrap items-start gap-3 text-sm">
          <button type="button" onClick={descargar} className="rounded-md border border-border px-3 py-1.5 hover:bg-accent">
            Descargar datos (CSV)
          </button>
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer py-1.5">Ver como tabla: fines de noviembre</summary>
            <table className="mt-2 w-full max-w-sm text-left tabular-nums">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="py-1 font-normal">Fecha</th>
                  <th scope="col" className="py-1 text-right font-normal">Nieve o hielo</th>
                </tr>
              </thead>
              <tbody>
                {cuadros.map((c) => (
                  <tr key={c.anio} className="border-b border-border">
                    <td className="py-1">{c.fecha.split('-').reverse().join('-')}</td>
                    <td className="py-1 text-right">{pct(c.nieve)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      </section>
    </>
  );
}
