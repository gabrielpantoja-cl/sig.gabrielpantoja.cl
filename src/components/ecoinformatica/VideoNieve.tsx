'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useEnVista } from '@/hooks/useEnVista';
import { useMenosMovimiento } from '@/hooks/useMenosMovimiento';
import { diaDelAnio, estadoVideo, pct, porAnio, trazado, type CuadroNieve, type PuntoNieve } from '@/lib/nieve';

type Modo = 'anio' | 'noviembres';

const SEGUNDOS_ANIO = 26;
const SEGUNDOS_POR_NOVIEMBRE = 1.6;
/** Pausa en el último cuadro antes de pasar al otro recorrido. */
const SEGUNDOS_FINAL = 3.5;
const FUNDIDO_MS = 220;
const DESCARGAS = 4;

const W = 480;
const H = 150;
const BASE = H - 18;
const eje = (dia: number) => (dia / 364) * W;
const alto = (nieve: number) => 6 + (1 - nieve / 100) * (BASE - 6);

const larga = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Baja los cuadros en orden, de a pocos, cuando el video está por entrar. */
function useImagenes(srcs: readonly string[], activo: boolean): ReadonlyMap<string, HTMLImageElement> {
  const [listas, setListas] = useState<ReadonlyMap<string, HTMLImageElement>>(() => new Map());
  useEffect(() => {
    if (!activo) return;
    let vigente = true;
    let siguiente = 0;
    const bajar = async () => {
      while (vigente && siguiente < srcs.length) {
        const src = srcs[siguiente++];
        const img = new Image();
        img.src = src;
        try {
          await img.decode();
        } catch {
          // cuadro ilegible: se marca igual como listo para no frenar el reloj
        } finally {
          if (vigente) setListas((m) => new Map(m).set(src, img));
        }
      }
    };
    for (let i = 0; i < DESCARGAS; i++) void bajar();
    return () => {
      vigente = false;
    };
  }, [srcs, activo]);
  return listas;
}

const OtrosAnios = memo(function OtrosAnios({ trazos }: { trazos: string[] }) {
  return trazos.map((d) => <path key={d} d={d} fill="none" className="stroke-white/25" strokeWidth={1} />);
});

/**
 * Video de paisaje con la pantalla fija: el escenario queda pegado
 * (`position: sticky`) y avanza solo mientras se ve. Solo muestra cuadros
 * medidos, con un fundido corto; los meses nublados se notan en la fecha.
 */
export default function VideoNieve({
  delAnio,
  noviembres,
  serie,
}: {
  delAnio: CuadroNieve[];
  noviembres: CuadroNieve[];
  serie: PuntoNieve[];
}) {
  const seccion = useRef<HTMLElement>(null);
  const escenario = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const cerca = useEnVista(seccion, { margen: '600px 0px' });
  const enVista = useEnVista(escenario, { umbral: 0.6 });
  const menosMovimiento = useMenosMovimiento();

  const [modo, setModo] = useState<Modo>('anio');
  const [avance, setAvance] = useState(0);
  /** `null`: manda la preferencia del sistema; si no, lo que eligió la persona. */
  const [pausaManual, setPausaManual] = useState<boolean | null>(null);
  const pausado = pausaManual ?? menosMovimiento;

  const cuadros = modo === 'anio' ? delAnio : noviembres;
  const fechas = useMemo(() => delAnio.map((c) => c.fecha), [delAnio]);
  const srcs = useMemo(() => [...delAnio, ...noviembres].map((c) => c.src), [delAnio, noviembres]);
  const [pedidas, setPedidas] = useState(false);
  if (cerca && !pedidas) setPedidas(true);
  const imagenes = useImagenes(srcs, pedidas);

  const anio = delAnio[0].anio;
  const video = estadoVideo(fechas, avance);
  const indice = modo === 'anio'
    ? video.indice
    : Math.min(noviembres.length - 1, Math.floor(avance * noviembres.length));
  const cuadro = cuadros[indice];
  const imagen = imagenes.get(cuadro.src);
  const segundos = modo === 'anio' ? SEGUNDOS_ANIO : noviembres.length * SEGUNDOS_POR_NOVIEMBRE;
  const corriendo = enVista && !pausado;
  /** Con el cuadro aún en camino el reloj espera: no se salta ninguna fecha. */
  const esperando = !imagen;

  useEffect(() => {
    if (!corriendo || esperando) return;
    let raf = 0;
    let previo = performance.now();
    const paso = (ahora: number) => {
      const dt = Math.min(0.1, (ahora - previo) / 1000);
      previo = ahora;
      setAvance((a) => Math.min(1, a + dt / segundos));
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [corriendo, esperando, segundos]);

  const terminado = avance >= 1;
  useEffect(() => {
    if (!corriendo || !terminado) return;
    const id = setTimeout(() => {
      setModo((m) => (m === 'anio' ? 'noviembres' : 'anio'));
      setAvance(0);
    }, SEGUNDOS_FINAL * 1000);
    return () => clearTimeout(id);
  }, [corriendo, terminado]);

  useEffect(() => {
    const canvas = lienzo.current;
    const ctx = canvas?.getContext('2d');
    // Un cuadro que no se pudo bajar mide 0: se conserva el anterior.
    if (!canvas || !ctx || !imagen?.naturalWidth) return;
    let raf = 0;
    const inicio = performance.now();
    const base = document.createElement('canvas');
    base.width = canvas.width;
    base.height = canvas.height;
    base.getContext('2d')?.drawImage(canvas, 0, 0);
    const pintar = (ahora: number) => {
      const alfa = menosMovimiento ? 1 : Math.min(1, Math.max(0, (ahora - inicio) / FUNDIDO_MS));
      ctx.globalAlpha = 1;
      ctx.drawImage(base, 0, 0);
      ctx.globalAlpha = alfa;
      ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height);
      if (alfa < 1) raf = requestAnimationFrame(pintar);
    };
    raf = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(raf);
  }, [imagen, menosMovimiento]);

  const { otros, foco } = useMemo(() => {
    const anios = porAnio(serie);
    return {
      otros: [...anios].filter(([a]) => a !== anio).map(([, p]) => trazado(p, eje, alto)),
      foco: trazado(anios.get(anio) ?? [], eje, alto),
    };
  }, [serie, anio]);

  function elegir(m: Modo) {
    setModo(m);
    setAvance(0);
  }

  function alternar() {
    if (pausado && terminado) setAvance(0);
    setPausaManual(!pausado);
  }

  const fecha = larga.format(Date.parse(cuadro.fecha));
  const { width, height } = delAnio[0];

  return (
    <section ref={seccion} className="relative h-[170svh] bg-black text-white" aria-label="Video: la nieve en la cuenca alta del Mapocho">
      <div ref={escenario} className="sticky top-0 grid h-svh overflow-hidden md:grid-cols-[auto_1fr]">
        <canvas
          ref={lienzo}
          width={width}
          height={height}
          role="img"
          aria-label={`Imagen satelital del ${fecha} de ${cuadro.anio}, ${pct(cuadro.nieve)} con nieve o hielo`}
          className="absolute inset-0 h-full w-full object-cover md:static md:h-svh md:w-auto"
          style={{ aspectRatio: `${width} / ${height}` }}
        />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black via-black/45 via-40% to-transparent md:hidden" aria-hidden="true" />

        <div className="relative flex min-w-0 flex-col justify-end gap-4 p-4 pb-6 md:justify-center md:gap-7 md:p-10 lg:p-16">
          <div role="group" aria-label="Recorrido" className="flex w-fit rounded-full bg-black/55 p-1 text-sm md:bg-white/10">
            {([['anio', `El año ${anio}`], ['noviembres', 'Cada noviembre']] as const).map(([m, texto]) => (
              <button
                key={m}
                type="button"
                aria-pressed={modo === m}
                onClick={() => elegir(m)}
                className="rounded-full px-3 py-1.5 transition-colors aria-pressed:bg-white aria-pressed:text-black focus-visible:outline-2 focus-visible:outline-white"
              >
                {texto}
              </button>
            ))}
          </div>

          <div>
            <p className="text-2xl font-medium md:text-4xl">
              {fecha} <span className="tabular-nums opacity-70">{cuadro.anio}</span>
            </p>
            <p className="mt-1 text-6xl font-semibold tracking-tight tabular-nums md:text-8xl">{pct(cuadro.nieve)}</p>
            <p className="mt-1 h-5 text-sm opacity-80">
              {modo === 'anio' && video.hueco ? 'Sin fecha despejada desde entonces' : 'del recuadro con nieve o hielo'}
            </p>
          </div>

          {modo === 'anio' ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-xl overflow-visible" aria-hidden="true">
              <clipPath id="hasta-hoy">
                <rect x={-4} y={-4} width={eje(diaDelAnio(cuadro.fecha)) + 5} height={H} />
              </clipPath>
              <line x1={0} x2={W} y1={BASE} y2={BASE} className="stroke-white/40" />
              <OtrosAnios trazos={otros} />
              <path d={foco} clipPath="url(#hasta-hoy)" fill="none" stroke="var(--chart-foco)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
              <line x1={eje(video.dia)} x2={eje(video.dia)} y1={0} y2={BASE} className="stroke-white/70" />
              <circle cx={eje(diaDelAnio(cuadro.fecha))} cy={alto(cuadro.nieve)} r={6} fill="var(--chart-foco)" stroke="white" strokeWidth={2} />
              {['ene', 'abr', 'jul', 'oct'].map((m, i) => (
                <text key={m} x={eje(i * 91)} y={H - 2} className="fill-white/75 text-[13px]">{m}</text>
              ))}
            </svg>
          ) : (
            <ol className="flex h-28 w-full max-w-xl items-end gap-2 md:h-36">
              {noviembres.map((c, i) => (
                <li key={c.anio} className="flex h-full flex-1 flex-col items-center justify-end gap-1 text-xs tabular-nums">
                  <span
                    className="w-full max-w-6 origin-bottom rounded-t transition-[height] duration-500 ease-out motion-reduce:transition-none"
                    style={{ height: i <= indice ? `${c.nieve * 0.8}%` : '2px', background: i === indice ? 'var(--chart-foco)' : 'rgb(255 255 255 / 0.4)' }}
                    aria-hidden="true"
                  />
                  <span className={i === indice ? 'font-semibold' : 'opacity-70'}>{c.anio}</span>
                </li>
              ))}
            </ol>
          )}

          <div className="flex w-full max-w-xl items-center gap-3">
            <button
              type="button"
              onClick={alternar}
              aria-label={pausado ? 'Reproducir' : 'Pausar'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <svg viewBox="0 0 16 16" width={16} height={16} fill="currentColor" aria-hidden="true">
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
              aria-valuetext={`${fecha} de ${cuadro.anio}`}
              className="h-11 w-full cursor-pointer accent-white"
            />
          </div>
          <p className="text-xs opacity-70">
            Sentinel-2, color real, {cuadros.length} fechas despejadas. Contiene datos Copernicus Sentinel modificados.
          </p>
        </div>
      </div>
    </section>
  );
}
