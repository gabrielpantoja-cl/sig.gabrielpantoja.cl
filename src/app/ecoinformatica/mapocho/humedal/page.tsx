import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import Capitulos from '@/components/ecoinformatica/Capitulos';
import MatrizCorredor from '@/components/ecoinformatica/MatrizCorredor';
import VueloRio from '@/components/ecoinformatica/VueloRio';
import { CORTE, tramoCortado, verdeTipico, type DatosCorredor } from '@/lib/corredor';
import { PAISAJES, paisajeEnMapa } from '@/lib/paisajes';

/**
 * /ecoinformatica/mapocho/humedal — el corredor verde del río. Página estática:
 * los datos se leen al compilar y no consulta Neon ni Copernicus al abrirse.
 */
const COLUMNA = 'mx-auto max-w-4xl px-4 md:px-6';
const RESOLUCION = 'https://biodiversidadrm.mma.gob.cl/wp-content/uploads/2026/01/RexEx9638_RioMapocho13.pdf';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'El corredor verde del Mapocho, 2026 — SIG de suelo | gabrielpantoja.cl',
  description:
    'Dónde es continuo y dónde se corta el verde junto al río Mapocho, kilómetro a kilómetro y mes a mes, medido con imágenes Sentinel-2.',
};

export default async function CorredorPage() {
  const datos: DatosCorredor = JSON.parse(
    await readFile(join(process.cwd(), 'public', 'data', 'mapocho-humedal.json'), 'utf8'),
  );
  const tipico = verdeTipico(datos);
  const [desde, hasta] = tramoCortado(tipico);
  const ultimo = datos.meses[datos.meses.length - 1];
  const anio = ultimo.fecha.slice(0, 4);
  const paisaje = PAISAJES.find((p) => p.id === 'mapocho-humedal');

  return (
    <main className="w-full flex-1">
      <div className={`${COLUMNA} pt-6 pb-8 md:pt-10`}>
        <Capitulos actual="/ecoinformatica/mapocho/humedal" />
        <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="text-xs text-muted-foreground">Mapocho, de la nieve al valle</p>
            <h1 className="mt-1 text-xl font-semibold text-balance md:text-3xl">
              ¿Dónde se corta el corredor verde del Mapocho?
            </h1>
          </div>
          <Link href="/" className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-accent">
            ← Volver al mapa
          </Link>
        </header>
        <p className="mt-5 max-w-prose text-base">
          Al cruzar la ciudad. Entre los kilómetros {desde} y {hasta}, de {datos.comunas[desde][0]} a{' '}
          {datos.comunas[hasta - 1][0]}, son <strong>{hasta - desde} kilómetros seguidos</strong> en que menos del {CORTE} %
          de la franja junto al río tiene vegetación activa en un mes típico de {anio}.
        </p>
        <p className="mt-3 max-w-prose text-sm text-muted-foreground">
          Desde enero de 2026 el Mapocho es humedal urbano protegido entre Lo Barnechea y Padre Hurtado: unas 647 hectáreas en
          13 comunas, según la{' '}
          <a className="underline underline-offset-2" href={RESOLUCION}>resolución del Ministerio del Medio Ambiente</a>.
        </p>
        {paisaje && (
          /* `<a>` y no `Link`: el mapa repone la última vista si se navega sin recargar. */
          <a
            href={paisajeEnMapa(paisaje)}
            className="mt-4 inline-block rounded-full border border-border px-4 py-2 text-sm hover:bg-accent"
          >
            Ver en el mapa
          </a>
        )}
      </div>

      <VueloRio datos={datos} verde={ultimo.verde} />

      <div className={`${COLUMNA} pt-10 pb-10`}>
        <section className="aparece">
          <h2 className="text-xl font-semibold">El año, kilómetro a kilómetro</h2>
          <p className="mt-1 mb-2 max-w-prose text-sm text-muted-foreground">
            Cada columna es un kilómetro del río, desde la cordillera hacia el poniente. Cada fila es la fecha más despejada
            de ese mes. En diciembre todavía no hay una.
          </p>
          <MatrizCorredor datos={datos} tipico={tipico} />
        </section>

        <section className="aparece mt-10 grid gap-6 border-t border-border pt-6 text-sm md:grid-cols-2">
          <div>
            <h2 className="text-base font-medium">Qué no dice este dato</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>No distingue vegetación nativa: un parque, un cultivo o maleza cuentan igual.</li>
              <li>No mide la salud del humedal, sus especies ni la calidad del agua.</li>
              <li>No es el límite legal: es una franja pareja de {datos.radio} m a cada lado del cauce.</li>
              <li>Un año no es una tendencia, y el cambio entre meses incluye las estaciones.</li>
            </ul>
          </div>
          <div>
            <h2 className="text-base font-medium">Cómo se calculó</h2>
            <p className="mt-2">
              Con el índice de vegetación NDVI de Sentinel-2, a 20 m por píxel: cuenta como verde lo que pasa de 0,4. El
              porcentaje es sobre lo visible, sin nubes. El mes típico es la mediana de los {datos.meses.length} meses con
              fecha despejada.
            </p>
            <p className="mt-2">
              El kilómetro 0 es el inicio del humedal declarado, en la cordillera. El eje del río es el de la DGA, centrado
              en el cauce con el trazado que propusieron los municipios en 2022.
            </p>
            <p className="mt-2">
              <a className="underline underline-offset-2" href="https://github.com/gabrielpantoja-cl/sig.gabrielpantoja.cl/blob/main/scripts/build-mapocho-humedal.mjs">
                Código para rehacerlo
              </a>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
