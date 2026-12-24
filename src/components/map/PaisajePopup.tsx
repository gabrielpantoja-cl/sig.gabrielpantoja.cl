'use client';

import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useImagenes } from '@/hooks/useImagenes';
import { useLienzoFundido } from '@/hooks/useLienzoFundido';
import { useMenosMovimiento } from '@/hooks/useMenosMovimiento';
import { CORTE, tramoCortado, verdeTipico, type DatosCorredor } from '@/lib/corredor';
import { pct, type DatosNieve } from '@/lib/nieve';
import {
  PAISAJES_ATTRIBUTION,
  cargarCorredor,
  cargarPaisaje,
  fechaLarga,
  type Paisaje,
  type PaisajeCorredor,
  type PaisajeNieve,
} from '@/lib/paisajes';

const CUADRO_MS = 1200;
const ULTIMO_MS = 2800;
const SIN_CUADROS: string[] = [];

interface Props {
  paisaje: Paisaje;
  onListo: () => void;
  onReproducir: () => void;
}

/** Contenido del popup de un caso: video corto si es de nieve o resumen con enlace al corredor. */
export default function PaisajePopup({ paisaje, onListo, onReproducir }: Props) {
  useLayoutEffect(() => {
    onListo();
  }, [onListo]);
  return paisaje.tipo === 'corredor' ? (
    <PopupCorredor paisaje={paisaje} />
  ) : (
    <PopupNieve paisaje={paisaje} onReproducir={onReproducir} />
  );
}

function PopupCorredor({ paisaje }: { paisaje: PaisajeCorredor }) {
  const [datos, setDatos] = useState<DatosCorredor | null>(null);
  const [falla, setFalla] = useState(false);

  useEffect(() => {
    let vigente = true;
    cargarCorredor(paisaje.datosUrl).then(
      (d) => vigente && setDatos(d),
      () => vigente && setFalla(true),
    );
    return () => {
      vigente = false;
    };
  }, [paisaje.datosUrl]);

  const tipico = useMemo(() => (datos ? verdeTipico(datos) : null), [datos]);
  const tramo = useMemo(() => (tipico ? tramoCortado(tipico) : null), [tipico]);
  const anio = datos?.meses.at(-1)?.fecha.slice(0, 4);

  return (
    <div className="w-65 text-[0.8rem] leading-snug">
      <div className="pr-3 text-[0.95rem] font-semibold">{paisaje.titulo}</div>
      <div className="opacity-70">{paisaje.lugar}</div>
      <div className="relative mt-2 overflow-hidden rounded bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element -- banner estático 512×288: next/image no aporta nada aquí */}
        <img
          src={paisaje.vista}
          alt={`Imagen satelital del corredor verde del río Mapocho${datos ? ` el ${fechaLarga(datos.video.fecha)}` : ''}`}
          className="aspect-video w-full object-cover"
        />
      </div>
      <p className="mt-1.5 min-h-9 text-xs opacity-70">
        {tramo && anio
          ? `Entre los kilómetros ${tramo[0]} y ${tramo[1]}, ${tramo[1] - tramo[0]} km seguidos con menos del ${CORTE} % de vegetación activa junto al río en un mes típico de ${anio}.`
          : falla
            ? 'No se pudo cargar el resumen; los datos siguen en la página.'
            : 'Cargando el resumen del corredor…'}
      </p>
      <div className="mt-2 flex gap-2 text-xs font-medium">
        <Link
          href={paisaje.pagina}
          className="flex-1 rounded-md bg-neutral-900 px-2 py-2 text-center text-white! hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
        >
          Explorar los datos
        </Link>
      </div>
      <div className="mt-2 text-[0.65rem] opacity-60">Sentinel-2, color real. {PAISAJES_ATTRIBUTION}.</div>
    </div>
  );
}

/** Contenido del popup de un caso de nieve: el mismo mes de cada año, en bucle. */
function PopupNieve({
  paisaje,
  onReproducir,
}: {
  paisaje: PaisajeNieve;
  onReproducir: () => void;
}) {
  const [datos, setDatos] = useState<DatosNieve | null>(null);
  const [falla, setFalla] = useState(false);
  /** Pasos desde la portada, que es el cuadro más reciente. */
  const [paso, setPaso] = useState(0);
  const menosMovimiento = useMenosMovimiento();
  const [pausaManual, setPausaManual] = useState<boolean | null>(null);
  const pausado = pausaManual ?? menosMovimiento;
  const [lienzo, setLienzo] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let vigente = true;
    cargarPaisaje(paisaje.datosUrl).then(
      (d) => vigente && setDatos(d),
      () => vigente && setFalla(true),
    );
    return () => {
      vigente = false;
    };
  }, [paisaje]);

  const cuadros = datos?.cuadros;
  // La portada es el cuadro más reciente: baja primero.
  const srcs = useMemo(
    () => (cuadros ? [cuadros[cuadros.length - 1], ...cuadros.slice(0, -1)].map((c) => c.src) : SIN_CUADROS),
    [cuadros],
  );
  const imagenes = useImagenes(srcs, srcs.length > 0);
  const indice = cuadros ? (cuadros.length - 1 + paso) % cuadros.length : 0;
  const cuadro = cuadros?.[indice];
  const imagen = cuadro && imagenes.get(cuadro.src);
  const esUltimo = !!cuadros && indice === cuadros.length - 1;
  useLienzoFundido(lienzo, imagen, menosMovimiento);

  useEffect(() => {
    if (pausado || !imagen) return;
    const id = setTimeout(() => setPaso((p) => p + 1), esUltimo ? ULTIMO_MS : CUADRO_MS);
    return () => clearTimeout(id);
  }, [pausado, imagen, esUltimo, paso]);

  return (
    <div className="w-65 text-[0.8rem] leading-snug">
      <div className="pr-3 text-[0.95rem] font-semibold">{paisaje.titulo}</div>
      <div className="opacity-70">{paisaje.lugar}</div>
      <div className="relative mt-2 h-50 overflow-hidden rounded bg-black text-white">
        <canvas
          ref={setLienzo}
          width={374}
          height={500}
          role="img"
          aria-label={cuadro ? `Imagen satelital del ${fechaLarga(cuadro.fecha)}, ${pct(cuadro.nieve)} ${paisaje.medida}` : 'Cargando video'}
          className="h-full w-full object-cover"
        />
        {cuadro && (
          <>
            <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/80 to-transparent to-55%" aria-hidden="true" />
            <div className="pointer-events-none absolute bottom-2 left-2.5">
              <div className="text-2xl leading-none font-semibold tabular-nums">{cuadro.anio}</div>
              <div className="mt-1 text-xs tabular-nums">{pct(cuadro.nieve)} con nieve o hielo</div>
            </div>
            <button
              type="button"
              onClick={() => setPausaManual(!pausado)}
              aria-label={pausado ? 'Reproducir' : 'Pausar'}
              className="absolute right-2 bottom-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <svg viewBox="0 0 16 16" width={12} height={12} fill="currentColor" aria-hidden="true">
                {pausado ? <path d="M4 2l10 6-10 6z" /> : <path d="M3 2h4v12H3zM9 2h4v12H9z" />}
              </svg>
            </button>
          </>
        )}
        {falla && (
          <div role="alert" className="absolute inset-0 flex items-center justify-center p-4 text-center">
            No se pudieron cargar las imágenes. Cierra y vuelve a abrir para reintentar.
          </div>
        )}
      </div>
      <div className="mt-1.5 h-4 text-xs opacity-70">
        {datos && `Última imagen clara: ${fechaLarga(datos.serie[datos.serie.length - 1].fecha)}`}
      </div>
      <div className="mt-2 flex gap-2 text-xs font-medium">
        <button
          type="button"
          onClick={onReproducir}
          className="flex-1 rounded-md bg-neutral-900 px-2 py-2 text-white hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
        >
          Ver en el mapa
        </button>
        <Link
          href={paisaje.pagina}
          className="flex-1 rounded-md border border-neutral-300 px-2 py-2 text-center text-neutral-900! hover:bg-neutral-100"
        >
          Explorar los datos
        </Link>
      </div>
      <div className="mt-2 text-[0.65rem] opacity-60">Sentinel-2, color real. {PAISAJES_ATTRIBUTION}.</div>
    </div>
  );
}
