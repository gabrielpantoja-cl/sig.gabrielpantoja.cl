import type { Metadata } from 'next';
import Link from 'next/link';
import { FUENTE_TRANSACCIONES, METODO_TRANSACCIONES } from '@/lib/fuente-datos';

/**
 * /terminos — aviso legal y condiciones de uso del sitio, la API y las
 * descargas. Complementa /privacidad (que trata los datos personales) y usa el
 * mismo correo y el mismo formato de fecha de vigencia.
 *
 * Página estática: no consulta ninguna base. Si cambian las condiciones,
 * actualizar esta página y su FECHA.
 */

export const metadata: Metadata = {
  title: 'Aviso legal y términos de uso — SIG de suelo | gabrielpantoja.cl',
  description:
    'Finalidad, alcance y límites de los datos del SIG de suelo, cómo pedir la corrección o el retiro de un registro y condiciones de uso de la API y las descargas.',
};

const FECHA = '24 de diciembre de 2026';
const CORREO = 'peritajes@gabrielpantoja.cl';

const link =
  'underline underline-offset-2 decoration-black/30 hover:decoration-current dark:decoration-white/30';

export default function TerminosPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 md:px-6 md:py-10">
      <header className="flex items-center justify-between gap-4 border-b border-border pb-4 ">
        <div>
          <p className="text-[0.65rem] uppercase tracking-[0.18em] opacity-60 md:text-xs">
            SIG de suelo · gabrielpantoja.cl
          </p>
          <h1 className="mt-1 text-xl font-semibold md:text-2xl">Aviso legal y términos de uso</h1>
        </div>
        <Link
          href="/"
          className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary  "
        >
          ← Volver al mapa
        </Link>
      </header>

      <p className="mt-4 text-xs opacity-60">Vigente desde el {FECHA}</p>

      <Seccion titulo="1. Quién publica el sitio y para qué">
        <p>
          El SIG de suelo (sig.gabrielpantoja.cl) es un proyecto personal de investigación de{' '}
          <strong>Gabriel Pantoja Rivera</strong>. Su finalidad es estudiar el valor y el contexto
          del suelo en Chile y, en particular, cómo los datos del mercado de suelo pueden contribuir
          a la conservación de la naturaleza y a su planificación.
        </p>
        <p>
          Al usar el sitio, la API o las descargas aceptas estas condiciones. El tratamiento de
          datos personales se rige por la{' '}
          <Link href="/privacidad" className={link}>
            política de privacidad
          </Link>
          .
        </p>
      </Seccion>

      <Seccion titulo="2. Origen de los datos">
        <p>
          Compraventas: {FUENTE_TRANSACCIONES}. {METODO_TRANSACCIONES}
        </p>
        <p>
          Las demás capas del mapa provienen de servicios oficiales y abiertos; cada una indica su
          fuente y su licencia en la leyenda.
        </p>
      </Seccion>

      <Seccion titulo="3. Los datos son referenciales">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            La información del sitio es referencial. <strong>No es una tasación</strong>, ni un
            certificado, ni información oficial de ningún organismo.
          </li>
          <li>
            Ante cualquier diferencia manda la fuente oficial: el Servicio de Impuestos Internos,
            el Conservador de Bienes Raíces que corresponda o la municipalidad (por ejemplo, el
            certificado de informaciones previas para las normas urbanísticas).
          </li>
          <li>
            El mapa de calor y las estadísticas son señales de mercado calculadas sobre los datos
            disponibles, no valores de un inmueble determinado.
          </li>
        </ul>
      </Seccion>

      <Seccion titulo="4. Sin garantía">
        <p>
          Los datos se publican tal como están, sin garantía de que sean exactos, completos ni
          vigentes. Pueden contener errores de origen, de transcripción o de ubicación, y pueden ir
          con atraso respecto de las fuentes. El sitio, la API y las descargas pueden cambiar,
          interrumpirse o dejar de existir sin aviso.
        </p>
        <p>
          Quien usa los datos lo hace bajo su propia responsabilidad. El autor no responde por
          decisiones tomadas a partir de ellos, en la medida en que la ley lo permita.
        </p>
      </Seccion>

      <Seccion titulo="5. Datos personales">
        <p>
          El sitio <strong>nunca publica nombres ni RUT</strong> de compradores o vendedores, ni
          observaciones de las inscripciones. Aun así, una compraventa con su ubicación, ROL y precio
          puede vincularse con una persona si se cruza con otras fuentes; por eso se trata como dato
          personal, conforme a la Ley 19.628 en el texto que fija la Ley 21.719. El detalle está en
          la{' '}
          <Link href="/privacidad" className={link}>
            política de privacidad
          </Link>
          .
        </p>
      </Seccion>

      <Seccion titulo="6. Corrección o retiro de un registro">
        <p>
          Si un registro tiene un error o te concierne y quieres que se corrija o se retire, escribe
          a{' '}
          <a href={`mailto:${CORREO}`} className={link}>
            {CORREO}
          </a>{' '}
          indicando cómo ubicarlo: idealmente el ROL, la comuna y el año de la compraventa, y qué
          corrección pides. Podemos pedirte un antecedente que acredite que el inmueble o el dato
          te concierne.
        </p>
        <p>
          Respondemos dentro de los plazos establecidos por la legislación chilena vigente (y,
          para observaciones meramente referenciales o catastrales no sujetas a plazo legal, en un
          máximo de 30 días corridos). Una vez aplicado el cambio, el registro corregido
          o retirado se actualiza en el mapa, la API y las descargas en un plazo de hasta dos días,
          por los archivos diarios y las copias en caché. Las copias que terceros hayan descargado
          antes quedan fuera de nuestro alcance.
        </p>
      </Seccion>

      <Seccion titulo="7. Licencia de los datos">
        <p>
          El conjunto de transacciones (el mapa, la API y los archivos de descarga) es una
          compilación de Gabriel Pantoja Rivera publicada como datos de consulta pública bajo la
          licencia{' '}
          <a
            href="https://creativecommons.org/licenses/by-nc/4.0/deed.es"
            target="_blank"
            rel="noopener noreferrer"
            className={link}
          >
            Creative Commons Atribución-NoComercial 4.0 Internacional (CC BY-NC 4.0)
          </a>
          , con las condiciones de la sección 8.
        </p>
        <p>
          El código fuente del sitio es abierto bajo licencia MIT. Esa licencia cubre el código, no
          los datos; las capas oficiales mantienen la licencia de su fuente.
        </p>
      </Seccion>

      <Seccion titulo="8. Uso de la API y de las descargas">
        <p>
          La API está descrita en su{' '}
          <a href="/openapi.yaml" className={link}>
            especificación OpenAPI
          </a>
          . Puedes consultarla y reutilizar las descargas con estas condiciones:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Atribución obligatoria.</strong> Cita la fuente así: «{FUENTE_TRANSACCIONES}»,
            con un enlace a sig.gabrielpantoja.cl.
          </li>
          <li>
            <strong>Prohibido reidentificar personas.</strong> No cruces los datos con otras
            fuentes para identificar a compradores o vendedores, ni los uses para perfilarlos o
            contactarlos.
          </li>
          <li>
            <strong>Uso razonable de la API.</strong> Respeta el límite de consultas (60 por minuto
            por dirección IP) y no intentes eludirlo. La descarga del conjunto está en pausa
            mientras se revisa su anonimización: no la reemplaces con consultas repetidas.
          </li>
          <li>
            <strong>Sin uso comercial.</strong> Se prohíbe el uso comercial de los datos, su
            reventa, su redistribución masiva y su integración en productos o servicios
            comerciales, salvo autorización escrita expresa del autor (solicitudes a{' '}
            <a href={`mailto:${CORREO}`} className={link}>
              {CORREO}
            </a>
            ).
          </li>
        </ul>
      </Seccion>

      <Seccion titulo="9. Cambios a estos términos">
        <p>
          Si cambian estas condiciones, actualizaremos esta página y su fecha de vigencia. La
          versión vigente es la del {FECHA}.
        </p>
      </Seccion>
    </main>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 border-t border-border pt-6 text-sm ">
      <h2 className="text-base font-medium">{titulo}</h2>
      <div className="mt-3 space-y-3 opacity-85">{children}</div>
    </section>
  );
}

// Texto pendiente de revision legal
