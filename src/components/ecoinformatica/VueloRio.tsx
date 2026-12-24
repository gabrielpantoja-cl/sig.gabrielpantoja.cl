'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import ControlVideo from '@/components/ecoinformatica/ControlVideo';
import { useEnVista } from '@/hooks/useEnVista';
import { useImagenes } from '@/hooks/useImagenes';
import { useMenosMovimiento } from '@/hooks/useMenosMovimiento';
import { useReloj } from '@/hooks/useReloj';
import { camara, colorVerde, enLinea, PUNTOS_KM, type DatosCorredor, type Punto } from '@/lib/corredor';

const SEGUNDOS = 50;
/** Pausa al llegar al final antes de volver a la cordillera. */
const SEGUNDOS_FINAL = 3.5;
/** Terreno visible: nunca más de esto, que es lo que cubren las teselas. */
const VISTA_ANCHO_M = 8600;
const VISTA_ALTO_M = 4000;
/** El río pasa por el 40 % superior: abajo van las cifras. */
const FOCO_Y = 0.4;
const BORDE_PX = 4;

const larga = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const Perfil = memo(function Perfil({ verde }: { verde: (number | null)[] }) {
  return verde.map((v, k) => (
    <span key={k} className="flex-1 rounded-t-[1px]" style={{ height: `${Math.max(3, v ?? 0)}%`, background: colorVerde(v) }} />
  ));
});

/**
 * Vuelo siguiendo el río sobre una sola imagen real. Fuera de la franja medida
 * la imagen se oscurece; el borde toma el color del verde de cada kilómetro.
 */
export default function VueloRio({ datos, verde }: { datos: DatosCorredor; verde: (number | null)[] }) {
  const { eje, radio, comunas, video } = datos;
  const [oesteRecuadro, surRecuadro, esteRecuadro, norteRecuadro] = video.recuadro;
  const seccion = useRef<HTMLElement>(null);
  const escenario = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const cerca = useEnVista(seccion, { margen: '600px 0px' });
  const enVista = useEnVista(escenario, { umbral: 0.6 });
  const menosMovimiento = useMenosMovimiento();
  const [avance, setAvance] = useState(0);
  const [tamano, setTamano] = useState<[number, number]>([0, 0]);
  /** `null`: manda la preferencia del sistema; si no, lo que eligió la persona. */
  const [pausaManual, setPausaManual] = useState<boolean | null>(null);
  const pausado = pausaManual ?? menosMovimiento;

  const total = comunas.length;
  /** El último tramo no completa un kilómetro: no se mide ni se recorre. */
  const rio = useMemo(() => eje.slice(0, total * PUNTOS_KM + 1), [eje, total]);
  const ruta = useMemo(() => camara(rio), [rio]);
  const teselas = useMemo(() => ordenarTeselas(datos, ruta), [datos, ruta]);
  const srcs = useMemo(() => teselas.map((t) => t.src), [teselas]);
  const [pedidas, setPedidas] = useState(false);
  if (cerca && !pedidas) setPedidas(true);
  const imagenes = useImagenes(srcs, pedidas);

  const centro = enLinea(ruta, avance);
  const bajoCamara = teselas.find((t) => contiene(t, centro));
  const lista = !bajoCamara || imagenes.has(bajoCamara.src);
  const corriendo = enVista && !pausado;
  useReloj(corriendo && lista, SEGUNDOS, setAvance);

  const terminado = avance >= 1;
  useEffect(() => {
    if (!corriendo || !terminado) return;
    const id = setTimeout(() => setAvance(0), SEGUNDOS_FINAL * 1000);
    return () => clearTimeout(id);
  }, [corriendo, terminado]);

  useEffect(() => {
    const el = lienzo.current;
    if (!el) return;
    const obs = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      setTamano([Math.round(el.clientWidth * dpr), Math.round(el.clientHeight * dpr)]);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const velo = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = lienzo.current;
    const [w, h] = tamano;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || w === 0 || h === 0) return;
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }
    velo.current ??= document.createElement('canvas');
    if (velo.current.width !== w || velo.current.height !== h) {
      velo.current.width = w;
      velo.current.height = h;
    }
    const [cxRuta, cyRuta] = enLinea(ruta, avance);
    const s = Math.max(w / VISTA_ANCHO_M, h / VISTA_ALTO_M);
    // En los extremos el centro de la vista queda dentro del recuadro: si no,
    // el primer cuadro (o el de prefers-reduced-motion) sale medio negro.
    const anchoVista = w / s;
    const altoVista = h / s;
    const cx = Math.min(esteRecuadro - anchoVista / 2, Math.max(oesteRecuadro + anchoVista / 2, cxRuta));
    const cy = Math.min(norteRecuadro - altoVista * FOCO_Y, Math.max(surRecuadro + altoVista * (1 - FOCO_Y), cyRuta));
    const x = (m: number) => w / 2 + (m - cx) * s;
    const y = (m: number) => h * FOCO_Y - (m - cy) * s;

    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, w, h);
    for (const t of teselas) {
      const img = imagenes.get(t.src);
      if (!img?.naturalWidth) continue;
      const ancho = img.naturalWidth * t.pixel * s;
      const alto = img.naturalHeight * t.pixel * s;
      const [px, py] = [x(t.oeste), y(t.norte)];
      // Un píxel de más tapa la juntura entre teselas.
      if (px < w && py < h && px + ancho > 0 && py + alto > 0) ctx.drawImage(img, px, py, ancho + 1, alto + 1);
    }

    const v = velo.current.getContext('2d');
    if (!v) return;
    v.globalCompositeOperation = 'source-over';
    v.clearRect(0, 0, w, h);
    v.fillStyle = 'rgb(0 0 0 / 0.55)';
    v.fillRect(0, 0, w, h);
    v.lineJoin = 'round';
    const trazar = (desde: number, hasta: number) => {
      v.beginPath();
      for (let i = desde; i <= hasta; i++) v.lineTo(x(rio[i][0]), y(rio[i][1]));
      v.stroke();
    };
    const franja = radio * 2 * s;
    v.lineWidth = franja + BORDE_PX * 2 * Math.min(2, window.devicePixelRatio || 1);
    for (let k = 0; k < total; k++) {
      v.strokeStyle = colorVerde(verde[k]);
      trazar(k * PUNTOS_KM, (k + 1) * PUNTOS_KM);
    }
    v.globalCompositeOperation = 'destination-out';
    v.lineWidth = franja;
    v.strokeStyle = 'black';
    trazar(0, rio.length - 1);
    ctx.drawImage(velo.current, 0, 0);
  }, [avance, tamano, imagenes, teselas, ruta, rio, radio, verde, total, oesteRecuadro, surRecuadro, esteRecuadro, norteRecuadro]);

  const km = Math.min(total - 1, Math.floor(avance * total));
  const lugar = comunas[km].join(' / ');
  const valor = verde[km];

  function alternar() {
    if (pausado && terminado) setAvance(0);
    setPausaManual(!pausado);
  }

  return (
    <section ref={seccion} className="relative h-[170svh] bg-black text-white" aria-label="Video: el corredor verde del Mapocho, desde la cordillera hasta Padre Hurtado">
      <div ref={escenario} className="sticky top-0 h-svh overflow-hidden">
        <canvas
          ref={lienzo}
          role="img"
          aria-label={`Imagen satelital del río en el kilómetro ${km}, ${lugar}`}
          className="absolute inset-0 h-full w-full"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black via-black/60 to-transparent" aria-hidden="true" />

        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-4 pb-6 md:p-10">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
            <div>
              <p className="text-lg font-medium md:text-2xl">
                <span className="tabular-nums">Kilómetro {km}</span> <span className="opacity-75">{lugar}</span>
              </p>
              <p className="text-6xl font-semibold tracking-tight tabular-nums md:text-8xl">
                {valor === null ? 'Sin dato' : `${valor} %`}
              </p>
              <p className="mt-1 text-sm opacity-85">de la franja con vegetación activa</p>
            </div>
            <ControlVideo
              pausado={pausado}
              avance={avance}
              texto={`Kilómetro ${km}, ${lugar}`}
              onAlternar={alternar}
              onMover={(a) => {
                setPausaManual(true);
                setAvance(a);
              }}
            />
          </div>
          <div className="relative h-16 md:h-24" aria-hidden="true">
            <div className="flex h-full items-end gap-px border-b border-white/40">
              <Perfil verde={verde} />
            </div>
            <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${avance * 100}%` }} />
          </div>
          <div className="flex justify-between text-xs opacity-75">
            <span>Cordillera</span>
            <span>Padre Hurtado</span>
          </div>
          <p className="text-xs opacity-75">
            Sentinel-2, {larga.format(Date.parse(video.fecha))}, color real. Fuera de la franja la imagen está oscurecida.
            Contiene datos Copernicus Sentinel modificados.
          </p>
        </div>
      </div>
    </section>
  );
}

interface Tesela {
  src: string;
  oeste: number;
  norte: number;
  lado: number;
  pixel: number;
}

const contiene = (t: Tesela, [x, y]: Punto) =>
  x >= t.oeste && x < t.oeste + t.lado && y <= t.norte && y > t.norte - t.lado;

/** Teselas en el orden en que la cámara llega a ellas, para bajarlas así. */
function ordenarTeselas({ video }: DatosCorredor, ruta: readonly Punto[]): Tesela[] {
  const [oeste, , , norte] = video.recuadro;
  const lado = video.tesela * video.pixel;
  return video.teselas
    .map(([c, f]) => {
      const t = {
        src: `/data/mapocho/rio/${c}-${f}.webp`,
        oeste: oeste + c * lado,
        norte: norte - f * lado,
        lado,
        pixel: video.pixel,
      };
      const [mx, my] = [t.oeste + lado / 2, t.norte - lado / 2];
      const llega = ruta.findIndex(([x, y]) =>
        Math.abs(x - mx) < (lado + VISTA_ANCHO_M) / 2 && Math.abs(y - my) < (lado + VISTA_ALTO_M) / 2);
      return { t, llega: llega < 0 ? ruta.length : llega };
    })
    .sort((a, b) => a.llega - b.llega)
    .map(({ t }) => t);
}
