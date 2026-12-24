import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import CapituloNieve from '@/components/ecoinformatica/CapituloNieve';
import VideoNieve from '@/components/ecoinformatica/VideoNieve';
import { pct, type CuadroNieve, type PuntoNieve } from '@/lib/nieve';

/**
 * /ecoinformatica/mapocho — capítulo 1, la nieve. Página estática: los datos se
 * leen al compilar y no consulta Neon ni Copernicus al abrirse.
 */
const COLUMNA = 'mx-auto max-w-4xl px-4 md:px-6';

export const dynamic = 'force-static';

export const metadata: Metadata = {
  title: 'La nieve del Mapocho, 2019 a 2026 — SIG de suelo | gabrielpantoja.cl',
  description:
    'Cuánta nieve cubre la cuenca alta del Mapocho cada año, medida con imágenes Sentinel-2: comparador de fechas, serie completa y datos descargables.',
};

interface Cuadro {
  fecha: string;
  nieveNdsi: number;
  archivo: string;
  width: number;
  height: number;
}

interface Archivo {
  serie: { fecha: string; nieveNdsi: number; valido: number; satelite: string; escenas: string[] }[];
  cuadros: Cuadro[];
  video: Cuadro[];
}

const aCuadro = (c: Cuadro): CuadroNieve => ({
  anio: Number(c.fecha.slice(0, 4)),
  fecha: c.fecha,
  nieve: c.nieveNdsi,
  src: `/data/${c.archivo}`,
  width: c.width,
  height: c.height,
});

export default async function MapochoPage() {
  const datos = JSON.parse(
    await readFile(join(process.cwd(), 'public', 'data', 'mapocho-nieve.json'), 'utf8'),
  ) as Archivo;
  const serie: PuntoNieve[] = datos.serie.map((p) => ({
    fecha: p.fecha,
    nieve: p.nieveNdsi,
    valido: p.valido,
    satelite: p.satelite,
    escena: p.escenas.join('+'),
  }));
  const cuadros = datos.cuadros.map(aCuadro);
  const ultimo = cuadros[cuadros.length - 1];
  const previos = cuadros.slice(0, -1);
  const mayorPrevio = previos.reduce((m, c) => (c.nieve > m.nieve ? c : m));

  return (
    <main className="w-full flex-1">
      <div className={`${COLUMNA} pt-6 pb-8 md:pt-10`}>
      <header className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-xs text-muted-foreground">Mapocho, de la nieve al valle</p>
          <h1 className="mt-1 text-xl font-semibold text-balance md:text-3xl">
            ¿Cuánta nieve cubría la cuenca alta en {ultimo.anio}?
          </h1>
        </div>
        <Link href="/" className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-accent">
          ← Volver al mapa
        </Link>
      </header>

      <p className="mt-5 max-w-prose text-base">
        {ultimo.nieve > mayorPrevio.nieve ? (
          <>
            A fines de noviembre de {ultimo.anio}, la nieve cubría el <strong>{pct(ultimo.nieve)}</strong> del
            recuadro medido en la cuenca alta: más que en la misma época de cualquiera de los {previos.length} años anteriores. El que más se acerca
            es {mayorPrevio.anio}, con {pct(mayorPrevio.nieve)}.
          </>
        ) : (
          <>
            A fines de noviembre de {ultimo.anio}, la nieve cubría el <strong>{pct(ultimo.nieve)}</strong> del
            recuadro medido en la cuenca alta. El máximo desde {previos[0].anio} fue en {mayorPrevio.anio}, con {pct(mayorPrevio.nieve)}.
          </>
        )}
      </p>
      </div>

      <VideoNieve delAnio={datos.video.map(aCuadro)} noviembres={cuadros} serie={serie} />

      <div className={`${COLUMNA} pt-4 pb-10`}>
      <CapituloNieve serie={serie} cuadros={cuadros} />

      <section className="aparece mt-10 grid gap-6 border-t border-border pt-6 text-sm md:grid-cols-2">
        <div>
          <h2 className="text-base font-medium">Qué no dice este dato</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>No mide cuánta agua hay: es superficie cubierta, no profundidad.</li>
            <li>No separa la nieve del año del hielo de los glaciares.</li>
            <li>No explica por qué un año tuvo más nieve que otro, y {cuadros.length} años no son una tendencia.</li>
          </ul>
        </div>
        <div>
          <h2 className="text-base font-medium">Cómo se calculó</h2>
          <p className="mt-2">
            Con el índice de nieve NDSI (verde e infrarrojo de onda corta, umbral 0,4) sobre {serie.length} fechas de
            Sentinel-2 en que se veía al menos el 80 % del recuadro, a 80 m por píxel. El porcentaje es sobre lo visible,
            sin nubes. Cada fecha indica su escena en el CSV.
          </p>
          <p className="mt-2">
            <a className="underline underline-offset-2" href="https://github.com/gabrielpantoja-cl/sig.gabrielpantoja.cl/blob/main/scripts/build-mapocho.mjs">
              Código para rehacerlo
            </a>
          </p>
        </div>
      </section>
      </div>
    </main>
  );
}
