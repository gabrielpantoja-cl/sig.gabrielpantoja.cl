'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { situacionSitio, type FuenteServicio, type SituacionSitio } from '@/lib/estado';
import { fetchTilesManifest, type TilesManifest } from '@/lib/transacciones-manifest';

/**
 * Partes de `/estado` que dependen de `tiles.json`. Se lee en el navegador, como
 * lo hace el mapa: la protección antibots del dominio de datos rechaza al
 * servidor del sitio, y además así se comprueba lo mismo que ve quien visita.
 */
type Mapa = 'pendiente' | TilesManifest | null;

const MapaPublicado = createContext<Mapa>('pendiente');

export function ProveedorMapaPublicado({ children }: { children: ReactNode }) {
  const [mapa, setMapa] = useState<Mapa>('pendiente');
  useEffect(() => {
    const ctrl = new AbortController();
    void fetchTilesManifest(ctrl.signal).then((m) => {
      if (!ctrl.signal.aborted) setMapa(m);
    });
    return () => ctrl.abort();
  }, []);
  return <MapaPublicado value={mapa}>{children}</MapaPublicado>;
}

const GRIS = 'hsl(0 0% 55%)';

/**
 * Arriba va lo que nota quien usa el mapa. No hay rojo: el registro no anota
 * caídas totales ni si un respaldo está dañado, y no se afirma lo que no se sabe.
 */
const SITUACION: Record<SituacionSitio | 'comprobando', { titulo: string; color: string; frase: string }> = {
  comprobando: {
    titulo: 'Comprobando el funcionamiento del sitio…',
    color: GRIS,
    frase: 'Toma unos segundos.',
  },
  normal: {
    titulo: 'El mapa y las estadísticas funcionan con normalidad',
    color: 'hsl(153 28% 35%)',
    frase: 'La base principal está respondiendo.',
  },
  copia: {
    titulo: 'Funcionando con la copia de respaldo',
    color: 'hsl(38 90% 45%)',
    frase: 'El mapa se ve completo, pero las estadísticas pueden estar incompletas: no las cites por ahora.',
  },
  'sin-comprobar': {
    titulo: 'Estado no disponible por ahora',
    color: GRIS,
    frase: 'No se pudo comprobar el funcionamiento del sitio. No significa que esté caído.',
  },
};

export function TitularSitio({ fuente }: { fuente: FuenteServicio }) {
  const mapa = useContext(MapaPublicado);
  // Solo con la base principal falta saber del mapa para decir algo.
  const esperando = fuente === 'principal' && mapa === 'pendiente';
  const sitio = SITUACION[esperando ? 'comprobando' : situacionSitio(fuente, mapa !== null)];
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: sitio.color }} aria-hidden="true" />
        <h2 className="text-base font-medium">{sitio.titulo}</h2>
      </div>
      <p className="mt-2 text-sm opacity-75">{sitio.frase}</p>
    </>
  );
}

const fmtNumero = new Intl.NumberFormat('es-CL');
const fmtFecha = new Intl.DateTimeFormat('es-CL', {
  timeZone: 'America/Santiago',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="rounded-lg border border-border p-3 ">
      <p className="text-[0.7rem] uppercase tracking-wide opacity-55">{etiqueta}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{valor}</p>
    </div>
  );
}

export function CifrasMapa() {
  const mapa = useContext(MapaPublicado);
  const listo = mapa !== 'pendiente' && mapa !== null;
  const vacio = mapa === 'pendiente' ? '…' : '—';
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Cifra etiqueta="Transacciones" valor={listo ? fmtNumero.format(mapa.count) : vacio} />
        <Cifra
          etiqueta="Publicado"
          valor={listo && mapa.generatedAt ? fmtFecha.format(Date.parse(mapa.generatedAt)) : vacio}
        />
      </div>
      <p className="mt-2 text-xs opacity-60">
        {mapa === null
          ? 'No se pudo leer el total publicado por ahora.'
          : 'Es el total de puntos que dibuja el mapa sin filtros.'}
      </p>
    </>
  );
}

/** Aclara por qué la copia tiene menos transacciones que el mapa, si es el caso. */
export function NotaCopiaMenor({ enCopia }: { enCopia: number | null }) {
  const mapa = useContext(MapaPublicado);
  if (mapa === 'pendiente' || mapa === null || enCopia == null || enCopia >= mapa.count) return null;
  return <> Tiene menos transacciones que el mapa: se actualizan por separado y la copia no las incluye todas.</>;
}
