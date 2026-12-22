'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { sonPorDefecto, type PreferenciasMapa as Preferencias } from '@/lib/preferencias-mapa';
import { restablecerPreferencias, setPreferencias } from '@/lib/preferencias-store';

type Opcion<T> = { valor: T; label: string };

/**
 * Preferencias de visualización: engranaje junto al selector de mapa base. Los
 * valores por defecto sirven sin abrirlo; todo cambio se ve al instante en el
 * mapa y queda en este navegador (lib/preferencias-store).
 */
export function PreferenciasMapa({ value }: { value: Preferencias }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const botonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Mismo cierre que el selector de mapa base: clic fuera o Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      botonRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const cambiar = <K extends keyof Preferencias>(clave: K, valor: Preferencias[K]) => {
    if (value[clave] === valor) return;
    track('map_pref', { pref: clave, valor });
    setPreferencias({ [clave]: valor });
  };

  return (
    <div ref={rootRef} className="relative">
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Preferencias del mapa"
          className="absolute bottom-[calc(100%+0.5rem)] left-0 z-10 max-h-[min(30rem,60dvh)] w-64 max-w-[calc(100vw-6rem)] overflow-y-auto rounded-lg border border-border bg-[var(--background)]/95 p-2.5 shadow-xl backdrop-blur animate-[panel-in_140ms_ease-out]"
        >
          <Titulo>Etiquetas de tus KML</Titulo>
          <Segmentos
            label="Texto"
            value={value.etiquetaTexto}
            opciones={[{ valor: 'numero', label: 'N° de lote' }, { valor: 'completo', label: 'Nombre completo' }]}
            onChange={(v) => cambiar('etiquetaTexto', v)}
          />
          <Segmentos
            label="Tamaño"
            value={value.etiquetaTamano}
            opciones={[
              { valor: 'chico', label: 'Chico' },
              { valor: 'mediano', label: 'Mediano' },
              { valor: 'grande', label: 'Grande' },
            ]}
            onChange={(v) => cambiar('etiquetaTamano', v)}
          />
          <Segmentos
            label="Símbolo de los puntos"
            value={value.simboloKml}
            opciones={[
              { valor: 'pin', label: 'Pin' },
              { valor: 'circulo', label: 'Círculo' },
              { valor: 'ninguno', label: 'Ninguno' },
            ]}
            onChange={(v) => cambiar('simboloKml', v)}
          />
          <Casilla
            label="Mostrar todas aunque se solapen"
            checked={value.etiquetaTodas}
            onChange={(v) => cambiar('etiquetaTodas', v)}
          />

          <div className="mt-3 border-t border-border pt-2.5">
            <Titulo>Mapa</Titulo>
            <Casilla
              label="Nombres de lugares en el satélite"
              checked={value.rotulosSatelite}
              onChange={(v) => cambiar('rotulosSatelite', v)}
            />
            {/* La barra de coordenadas sigue al cursor: en táctil no existe. */}
            <label className="mt-2 block text-xs [@media(hover:none)]:hidden">
              <span className="mb-1 block opacity-70">Coordenadas del cursor</span>
              <select
                value={value.coordenadas}
                onChange={(e) => cambiar('coordenadas', e.target.value as Preferencias['coordenadas'])}
                className="w-full rounded-md border border-input bg-[var(--background)] px-2 py-1.5"
              >
                <option value="todas">Todas</option>
                <option value="decimales">Grados decimales</option>
                <option value="sexagesimales">Grados, minutos y segundos</option>
                <option value="utm">UTM</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={restablecerPreferencias}
            disabled={sonPorDefecto(value)}
            className="mt-3 w-full rounded-md border border-input py-1.5 text-xs font-medium hover:border-primary disabled:opacity-40"
          >
            Restablecer
          </button>
        </div>
      )}

      <button
        ref={botonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label="Preferencias del mapa"
        title="Preferencias del mapa"
        className={`flex h-10 w-10 items-center justify-center rounded-lg border bg-[var(--background)] shadow-lg transition-colors ${
          open ? 'border-primary' : 'border-input hover:border-primary'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
      </button>
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-wide opacity-50">{children}</p>
  );
}

function Segmentos<T extends string>({
  label,
  value,
  opciones,
  onChange,
}: {
  label: string;
  value: T;
  opciones: Opcion<T>[];
  onChange: (valor: T) => void;
}) {
  const nombre = useId();
  return (
    <fieldset className="mt-2 text-xs">
      <legend className="mb-1 opacity-70">{label}</legend>
      <div className="flex overflow-hidden rounded-md border border-input">
        {opciones.map((o) => (
          <label
            key={o.valor}
            className={`flex flex-1 cursor-pointer items-center justify-center px-1 py-1.5 text-center leading-tight has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 ${
              o.valor === value ? 'bg-primary font-medium text-primary-foreground' : 'hover:bg-primary/10'
            }`}
          >
            <input
              type="radio"
              name={nombre}
              checked={o.valor === value}
              onChange={() => onChange(o.valor)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Casilla({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (valor: boolean) => void;
}) {
  return (
    <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-primary"
      />
      {label}
    </label>
  );
}
