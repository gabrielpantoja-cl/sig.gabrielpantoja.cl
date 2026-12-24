'use client';

import { useEffect, useMemo, useState, type RefObject } from 'react';
import L from 'leaflet';
import { useImagenes } from '@/hooks/useImagenes';
import { useLienzoFundido } from '@/hooks/useLienzoFundido';
import { useMenosMovimiento } from '@/hooks/useMenosMovimiento';
import { useReloj } from '@/hooks/useReloj';
import { estadoVideo, pct, type CuadroNieve, type DatosNieve } from '@/lib/nieve';
import { PAISAJES_ATTRIBUTION, cargarPaisaje, encuadreMercator, fechaLarga, type PaisajeNieve } from '@/lib/paisajes';

const SEGUNDOS = 26;

export interface CuadroEnPantalla {
  paisaje: PaisajeNieve;
  cuadro: CuadroNieve;
}

interface Props {
  paisaje: PaisajeNieve;
  mapRef: RefObject<L.Map | null>;
  overlayRef: RefObject<L.SVGOverlay | null>;
  /** Cuadro en pantalla, para el cajetín del PNG. */
  cuadroRef: RefObject<CuadroEnPantalla | null>;
  reorderOverlays: () => void;
  onCerrar: () => void;
}

/** Reproduce el último año del caso sobre el terreno, con su barra de fechas. */
export default function PaisajeReproductor(props: Props) {
  const { paisaje, onCerrar } = props;
  const [datos, setDatos] = useState<DatosNieve | null>(null);
  const [falla, setFalla] = useState(false);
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

  return (
    <section
      aria-label={`Video sobre el mapa: ${paisaje.lugar}`}
      className="absolute bottom-36 left-1/2 z-(--z-map-action) w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl border border-border bg-[var(--background)]/95 px-3 py-2.5 shadow-lg backdrop-blur md:bottom-10"
    >
      <button
        type="button"
        onClick={onCerrar}
        aria-label="Cerrar el video"
        className="absolute top-1 right-1 flex h-8 w-8 items-center justify-center rounded text-lg leading-none opacity-60 hover:opacity-100"
      >
        ×
      </button>
      {datos ? (
        <Reproductor {...props} cuadros={datos.video} />
      ) : (
        <p role={falla ? 'alert' : 'status'} className="py-3 pr-8 text-sm">
          {falla ? 'No se pudieron cargar las imágenes del video.' : 'Cargando el video…'}
        </p>
      )}
    </section>
  );
}

function Reproductor({
  paisaje, mapRef, overlayRef, cuadroRef, reorderOverlays, cuadros,
}: Props & { cuadros: CuadroNieve[] }) {
  const menosMovimiento = useMenosMovimiento();
  const [avance, setAvance] = useState(0);
  const [pausaManual, setPausaManual] = useState<boolean | null>(null);
  const terminado = avance >= 1;
  const pausado = (pausaManual ?? menosMovimiento) || terminado;

  const srcs = useMemo(() => cuadros.map((c) => c.src), [cuadros]);
  const fechas = useMemo(() => cuadros.map((c) => c.fecha), [cuadros]);
  const imagenes = useImagenes(srcs, true);
  const { indice, hueco } = estadoVideo(fechas, avance);
  const cuadro = cuadros[indice];
  const imagen = imagenes.get(cuadro.src);
  useReloj(!pausado && !!imagen, SEGUNDOS, setAvance);

  const { width: ancho, height: alto } = cuadros[0];
  const encuadre = useMemo(() => encuadreMercator(paisaje, ancho, alto), [paisaje, ancho, alto]);
  const [lienzo] = useState(() => {
    const c = document.createElement('canvas');
    c.width = encuadre.width;
    c.height = encuadre.height;
    return c;
  });
  useLienzoFundido(lienzo, imagen, menosMovimiento, encuadre.matriz);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // SVGOverlay es la única capa de Leaflet que monta un elemento ajeno tal
    // cual; el lienzo hereda así zoom, apilado y export PNG del overlayPane.
    const capa = L.svgOverlay(lienzo as unknown as SVGElement, encuadre.bounds).addTo(map);
    overlayRef.current = capa;
    reorderOverlays();
    return () => {
      capa.remove();
      overlayRef.current = null;
    };
  }, [mapRef, overlayRef, reorderOverlays, lienzo, encuadre]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Abajo va la barra del video, más arriba en celular por los botones del
    // mapa: el recuadro queda entero sobre ella.
    map.flyToBounds(encuadre.bounds, {
      paddingTopLeft: [20, 70],
      paddingBottomRight: [20, map.getSize().x < 768 ? 310 : 190],
      duration: 1.2,
      animate: !menosMovimiento,
    });
  }, [mapRef, encuadre, menosMovimiento]);

  useEffect(() => {
    cuadroRef.current = { paisaje, cuadro };
    return () => {
      cuadroRef.current = null;
    };
  }, [cuadroRef, paisaje, cuadro]);

  return (
    <>
      <p className="pr-8 text-xs text-muted-foreground">{paisaje.lugar}</p>
      <p className="flex flex-wrap items-baseline gap-x-2 pr-8 tabular-nums">
        <span className="text-base font-semibold">{fechaLarga(cuadro.fecha)}</span>
        <span className="text-sm">{hueco ? 'Sin fecha despejada desde entonces' : `${pct(cuadro.nieve)} con nieve o hielo`}</span>
      </p>
      <div className="mt-1 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            if (terminado) setAvance(0);
            setPausaManual(!pausado);
          }}
          aria-label={pausado ? 'Reproducir' : 'Pausar'}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <svg viewBox="0 0 16 16" width={14} height={14} fill="currentColor" aria-hidden="true">
            {pausado ? <path d="M4 2l10 6-10 6z" /> : <path d="M3 2h4v12H3zM9 2h4v12H9z" />}
          </svg>
        </button>
        <input
          type="range"
          min={0}
          max={1000}
          value={Math.round(avance * 1000)}
          onChange={(e) => {
            setPausaManual(true);
            setAvance(Number(e.target.value) / 1000);
          }}
          aria-label="Avance del video"
          aria-valuetext={fechaLarga(cuadro.fecha)}
          className="h-10 w-full cursor-pointer accent-foreground"
        />
      </div>
      <p className="text-[0.65rem] text-muted-foreground">
        Sentinel-2, color real, {cuadros.length} fechas despejadas. {PAISAJES_ATTRIBUTION}.
      </p>
    </>
  );
}
