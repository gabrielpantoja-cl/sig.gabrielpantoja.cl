'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { CuadroNieve } from '@/lib/nieve';

const larga = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fechaLarga = (f: string) => larga.format(Date.parse(f));

/** Dos cuadros con el mismo encuadre y la misma curva de color, y una cortina. */
export default function ComparadorNieve({ antes, despues }: { antes: CuadroNieve; despues: CuadroNieve }) {
  const [corte, setCorte] = useState(50);
  const etiqueta = 'absolute top-2 rounded bg-black/70 px-2 py-1 text-xs font-medium text-white';
  return (
    <figure>
      <div
        className="relative overflow-hidden rounded-lg border border-border focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
        style={{ aspectRatio: `${despues.width} / ${despues.height}` }}
      >
        <Image src={despues.src} alt={`Cuenca alta del Mapocho el ${fechaLarga(despues.fecha)}`} fill unoptimized loading="eager" className="object-cover" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - corte}% 0 0)` }}>
          <Image src={antes.src} alt={`El mismo lugar el ${fechaLarga(antes.fecha)}`} fill unoptimized loading="eager" className="object-cover" />
        </div>
        <span className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow" style={{ left: `${corte}%` }} aria-hidden="true">
          <span className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-sm text-black shadow">
            ↔
          </span>
        </span>
        <span className={`${etiqueta} left-2`}>{fechaLarga(antes.fecha)}</span>
        <span className={`${etiqueta} right-2`}>{fechaLarga(despues.fecha)}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={corte}
          onChange={(e) => setCorte(Number(e.target.value))}
          aria-label={`Cortina entre ${antes.anio} y ${despues.anio}`}
          className="absolute inset-0 h-full w-full cursor-ew-resize touch-pan-y opacity-0"
        />
      </div>
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Sentinel-2, color real a 20 m, norte arriba. Misma curva de color en todos los años. Contiene datos Copernicus
        Sentinel modificados.
      </figcaption>
    </figure>
  );
}
